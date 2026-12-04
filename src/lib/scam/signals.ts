// Red flags we look for in the text of a job posting.
//
// Each rule needs a phrase that shows what the poster is asking for, not a single
// word. "Pay" or "fee" alone means nothing; "you must pay a $50 registration fee"
// does. Every hit keeps the sentence it came from so the result can be checked.

export type Severity = 'critical' | 'high' | 'medium' | 'low';

/** Points each severity adds to the 0-100 risk score. */
export const SEVERITY_POINTS: Record<Severity, number> = {
  critical: 60,
  high: 30,
  medium: 15,
  low: 5,
};

export interface Signal {
  id: string;
  severity: Severity;
  points: number;
  title: string;
  why: string;
  /** The words in the posting (or the source) that triggered this. */
  evidence: string;
  /** Where it came from: the posting text, or web research. */
  from: 'posting' | 'research';
  sourceUrl?: string;
}

export interface Category {
  id: string;
  severity: Severity;
  title: string;
  why: string;
}

interface Rule extends Category {
  patterns: RegExp[];
  /** If this matches the same sentence, the hit is ignored. */
  unless?: RegExp;
}

// The employer is paying, or the fee belongs to the employer's customers.
const EMPLOYER_PAYS =
  /\b(?:we|company|employer)(?:'ll| will| also| fully| can)?\s+(?:pay|pays|cover|covers|reimburse|reimburses|provide|provides)\b|\b(?:reimburse[sd]?|paid by (?:us|the company)|company[- ]paid|at no cost)\b/i;
const CUSTOMER_MONEY =
  /\b(?:tenants?|customers?|clients?|patients?|students?|residents?|guests?|members?|vendors?|donors?|students?|parents)\b/i;

const ID_OR_BANK =
  '(?:ssn|social security|bank(?:ing)? (?:account|details|login|info\\w*)|online banking|credit card|debit card|routing number)';
const CHAT_APP = "(?:telegram|whats\\s?app|google hangouts?|hangouts|wechat|signal app|t\\.me\\/|wa\\.me\\/)";

const RULES: Rule[] = [
  // ── Critical: the poster wants money, account access or laundering ──
  {
    id: 'pay-to-work',
    severity: 'critical',
    title: 'Asks you to pay before you can work',
    why: 'Real employers do not charge applicants for registration, training, equipment or background checks.',
    patterns: [
      /\b(?:pay|send|submit|transfer|remit)\b[^.!?\n]{0,60}\b(?:registration|application|processing|training|onboarding|enrollment|certification|starter kit|start-?up|background check|equipment|refundable|one-time|activation|security)\b[^.!?\n]{0,20}\b(?:fees?|deposits?|charges?|costs?|payments?)\b/i,
      /\b(?:registration|application|processing|training|onboarding|enrollment|starter kit|start-?up|background check|equipment|activation|security)\s+(?:fees?|deposits?|charges?)\b[^.!?\n]{0,60}(?:\$|€|£|\brequired\b|\bmust\b|\brefund|\bbefore\b|\bsecures?\b)/i,
      /(?:\$|€|£)\s?\d[\d,.]*\s+(?:refundable\s+)?(?:registration|application|processing|training|onboarding|enrollment|starter kit|start-?up|background check|equipment|activation|security|refundable)\s*(?:fee|deposit|charge|kit)?\b/i,
      /\b(?:small|one-time|upfront|refundable)\s+(?:fee|deposit|investment|payment)\b[^.!?\n]{0,60}\b(?:required|start|secure|begin|position|training|you)\b/i,
      /\b(?:you(?:'ll| will| must| need to| are required to)|applicants? must|candidates? must)\s+(?:first\s+)?(?:pay|purchase|buy)\b[^.!?\n]{0,60}\b(?:fee|kit|training|software|laptop|equipment|course|package|license|uniform|badge)\b/i,
      /\b(?:has|have|need|needs|required|must)\s+(?:to\s+)?(?:buy|purchase|pay for)\b[^.!?\n]{0,40}\b(?:uniform|badge|kit|materials|training|equipment)\b[^.!?\n]{0,40}(?:\$|€|£)/i,
      /\b(?:payments?|pay)\b[^.!?\n]{0,20}\b(?:by|via|through)\s+(?:cash ?app|zelle|venmo|western union|moneygram)\s+only\b/i,
    ],
    unless: new RegExp(`${EMPLOYER_PAYS.source}|${CUSTOMER_MONEY.source}`, 'i'),
  },
  {
    id: 'check-or-transfer',
    severity: 'critical',
    title: 'Moves money through you',
    why: 'Depositing a check or passing payments through your own account is how fake check and money mule scams work. You are left owing the bank.',
    patterns: [
      /\b(?:(?:we|i)(?:'ll| will)?|company will|employer will)\s+(?:send|mail|email|issue)\s+(?:you\s+)?(?:a|the)\s+(?:certified |cashier'?s |company )?(?:check|cheque)\b(?![^.!?\n]{0,30}\b(?:every|each|bi-?weekly|weekly|payday)\b)/i,
      /\bdeposit\b[^.!?\n]{0,40}\b(?:check|cheque)\b[^.!?\n]{0,80}\b(?:your|personal|mobile|keep|remaining|vendor)\b/i,
      /\b(?:using|use|into|through|via)\s+your\s+(?:own\s+|personal\s+)?(?:bank|checking|paypal|zelle|cash ?app|venmo)\s*(?:account)?\b[^.!?\n]{0,80}\b(?:receive|transfer|forward|process|payments?|funds|client|clients)\b/i,
      /\b(?:receive|accept|process|collect)\b[^.!?\n]{0,50}\b(?:payments?|funds|transfers?)\b[^.!?\n]{0,60}\b(?:in|into|to|through|via)\s+your\s+(?:own\s+|personal\s+)?(?:bank|checking|account|paypal|zelle|cash ?app|venmo)\b/i,
      /\b(?:accept|receiv|collect)(?:e|ing)?\b[^.!?\n]{0,30}\b(?:transfers|payments|funds)\b[^.!?\n]{0,80}\b(?:convert\w*|bitcoin|on their behalf|forward\w*)\b/i,
      /\bdeposit it\b[^.!?\n]{0,80}\b(?:keep|your (?:bank|account|pay)|mobile)\b/i,
      /\bkeep\b[^.!?\n]{0,25}(?:%|\bpercent\b|\$\s?\d)[^.!?\n]{0,50}\b(?:forward|send|wire|transfer)\b/i,
    ],
    unless: /\bdirect deposit\b/i,
  },
  {
    id: 'gift-cards-or-crypto',
    severity: 'critical',
    title: 'Wants gift cards or crypto',
    why: 'Gift cards and crypto cannot be traced or refunded. No real job needs you to buy them with your own money.',
    patterns: [
      /\b(?:buy|purchase|get)\b[^.!?\n]{0,40}\bgift cards?\b[^.!?\n]{0,80}\b(?:codes?|scratch|photos?|pictures?|send|text|email|reimburse)/i,
      /\b(?:send|pay|payment|paid)\b[^.!?\n]{0,40}\b(?:with|by|via|using|in)\b[^.!?\n]{0,15}\bgift cards?\b/i,
      /\b(?:top[- ]?up|recharge|fund|deposit)\b[^.!?\n]{0,50}\b(?:usdt|bitcoin|btc|crypto\w*|wallet|work account|task account|account balance)\b/i,
      /\b(?:buy|purchase|send)\b[^.!?\n]{0,30}\b(?:usdt|bitcoin|btc|crypto\w*)\b[^.!?\n]{0,60}\b(?:your|yourself|machine|atm|wallet)\b/i,
    ],
    unless: /\b(?:customers?|exchange platform|sales associate|employee recognition)\b/i,
  },
  {
    id: 'bank-or-id-upfront',
    severity: 'critical',
    title: 'Wants bank details or your Social Security number to apply',
    why: 'Employers need these for payroll after you are hired, never to apply or be interviewed.',
    patterns: [
      new RegExp(`\\b(?:send|provide|submit|reply with|email|text|include|share|confirm|forward|give|enter)\\b[^.!?\\n]{0,90}\\b${ID_OR_BANK}`, 'i'),
      new RegExp(`\\b${ID_OR_BANK}\\b[^.!?\\n]{0,40}\\b(?:is |are )?(?:needed|required)\\b[^.!?\\n]{0,40}\\b(?:apply|application|interview|proceed|start|position)`, 'i'),
    ],
    unless: /\b(?:after (?:an? |your |the )?(?:offer|hire|hiring|start)|upon hire|once hired|new hires?|w-?4|i-?9|customers?|clients?|patients?|members?)\b/i,
  },
  {
    id: 'reshipping',
    severity: 'critical',
    title: 'Reshipping packages from your home',
    why: 'These jobs move goods bought with stolen cards. The person at the address is the one who gets investigated.',
    patterns: [
      /\b(?:receive|inspect|accept|repackage|collect)\b[^.!?\n]{0,60}\b(?:packages?|parcels?|shipments?)\b[^.!?\n]{0,60}\b(?:at|from|to)\s+(?:your\s+)?(?:own\s+)?(?:home|house|residence|home address)\b/i,
      /\b(?:packages?|parcels?)\b[^.!?\n]{0,20}\b(?:arrive|delivered|sent|come)\b[^.!?\n]{0,20}\b(?:at|to)\s+your\s+(?:own\s+)?(?:home|house|apartment|door|address)\b/i,
      /\bre-?ship(?:ping|per)?\b[^.!?\n]{0,60}\b(?:home|packages?|parcels?)\b/i,
    ],
    unless: /\b(?:warehouse|distribution center|fulfillment center|store)\b/i,
  },

  // ── High: strong patterns, but worth a second look ──
  {
    id: 'chat-app-hiring',
    severity: 'high',
    title: 'Hiring happens on a chat app',
    why: 'Scammers move people to Telegram or WhatsApp because it is anonymous and hard to report.',
    patterns: [
      new RegExp(`\\b(?:contact|message|text|add|reach|write|interviews?|apply|chat|dm|download|hr|manager|recruiter|supervisor)\\b[^.!?\\n]{0,80}${CHAT_APP}`, 'i'),
      new RegExp(`${CHAT_APP}[^.!?\\n]{0,50}\\b(?:interview|to apply|hiring manager|hr|recruiter)\\b`, 'i'),
      /(?:t\.me|wa\.me)\/\S+/i,
      /\b(?:interview|text|message|reach)\b[^.!?\n]{0,30}\b(?:on|via) Signal\b/,
    ],
    unless: /\b(?:campaigns?|marketing|customer support|api|integrations?|customers? (?:on|via|through))\b/i,
  },
  {
    id: 'photo-id-upfront',
    severity: 'high',
    title: 'Wants a photo of your ID to apply',
    why: 'A picture of your license or passport is enough to open accounts in your name.',
    patterns: [
      /\b(?:send|email|text|submit|upload|attach)\b[^.!?\n]{0,50}\b(?:photos?|pictures?|copy|copies|scan|front and back|selfie)\b[^.!?\n]{0,50}\b(?:id|identification|driver'?s licen[sc]e|passport)\b/i,
    ],
    unless: /\b(?:after (?:an? |your |the )?(?:offer|hire)|upon hire|once hired|i-?9)\b/i,
  },
  {
    id: 'no-interview',
    severity: 'high',
    title: 'Job offered with no real interview',
    why: 'An instant offer skips the step where you could ask questions.',
    patterns: [
      /\bno interviews?\b(?![^.!?\n]{0,20}\bquestions?\b)/i,
      /\bwithout (?:an? |any )?interviews?\b/i,
      /\byou(?:'ve| have) (?:already )?been (?:selected|shortlisted|approved|hired)\b/i,
      /\b(?:text|chat|email)[- ](?:only|based) interviews?\b/i,
      /\binterviews?\b[^.!?\n]{0,30}\b(?:conducted|held|done)\b[^.!?\n]{0,20}\b(?:by|via|over|through)\s+(?:text|chat|email|instant messag)/i,
    ],
  },
  {
    id: 'task-scam',
    severity: 'high',
    title: 'Paid to like, rate or "optimize" things online',
    why: 'These task jobs pay small amounts first, then ask you to deposit your own money to unlock more.',
    patterns: [
      /\b(?:liking|like|rating|rate|boosting|optimi[sz](?:e|ing))\b[^.!?\n]{0,30}\b(?:youtube|videos|apps?|hotels?|products?|listings)\b[^.!?\n]{0,100}\b(?:commission|daily|per day|a day|earn)\b/i,
      /\b(?:complete|finish)\b[^.!?\n]{0,20}\b(?:\d+\s+)?(?:simple |easy |online |daily )+tasks\b[^.!?\n]{0,80}\b(?:commission|earn|per day|a day|paid daily)\b/i,
    ],
  },
  {
    id: 'car-wrap-or-envelopes',
    severity: 'high',
    title: 'Matches a well known fake job',
    why: 'Car wrap ads and envelope stuffing from home have been used as scam jobs for decades.',
    patterns: [
      /\b(?:wrap your (?:car|vehicle|truck)|(?:ad|advert\w*|decal|sticker) on your (?:car|vehicle|truck))\b/i,
      /\b(?:stuff(?:ing)? envelopes|envelope stuff(?:ing|ers?))\b/i,
    ],
  },
  {
    id: 'vendor-equipment',
    severity: 'high',
    title: 'You buy equipment from their chosen seller',
    why: 'The "approved vendor" is usually the scammer, and the check they sent you will bounce.',
    patterns: [
      /\byou(?:'ll| will| must| need to| are to)?\b[^.!?\n]{0,30}\b(?:purchase|buy|order)\b[^.!?\n]{0,80}\b(?:from|through)\s+(?:our|the|an?)\s+(?:approved|certified|designated|accredited|trusted)\s+vendor/i,
      /\b(?:home[- ]office|work) equipment\b[^.!?\n]{0,60}\b(?:approved|certified|designated|accredited|trusted)\s+vendor/i,
    ],
    unless: /\b(?:company card|corporate card|shipped to you|free of charge)\b/i,
  },

  // ── Medium: common in scams, also seen in real posts ──
  {
    id: 'guaranteed-income',
    severity: 'medium',
    title: 'Promises guaranteed or easy money',
    why: 'Real postings describe the work and a pay range. Promises of easy income are a sales pitch.',
    patterns: [
      /\bguaranteed\s+(?:income|earnings|profits?|returns?)\b/i,
      /\b(?:earn|make)\s+(?:easy|quick|fast)\s+(?:money|cash)\b/i,
      /\b(?:financial freedom|be your own boss|get rich)\b/i,
    ],
  },
  {
    id: 'pressure',
    severity: 'medium',
    title: 'Pushes you to act right now',
    why: 'Pressure stops people from checking. A real job is still there tomorrow.',
    patterns: [
      /\b(?:act (?:now|fast)|today only|don't miss (?:out|this)|limited (?:spots|slots|positions)(?: available| left| remaining)?|(?:spots|slots) (?:are )?(?:filling|going) (?:up )?fast|respond immediately|offer expires|within the next (?:hour|\d+ hours?))\b/i,
      /\bonly \d+ (?:spots|slots|positions) (?:left|remaining)\b/i,
    ],
  },
  {
    id: 'link-shortener',
    severity: 'medium',
    title: 'Hides where its link goes',
    why: 'Employers link to their own careers page or a known job site, not a shortened link.',
    patterns: [/\b(?:bit\.ly|tinyurl\.com|cutt\.ly|rb\.gy|is\.gd|shorturl\.at)\/\S+/i],
  },

  {
    id: 'claims-legit',
    severity: 'medium',
    title: 'Insists it is not a scam',
    why: 'Real employers rarely feel the need to say so.',
    patterns: [/\b(?:this is not a scam|no scams?[!.]|100% (?:legit|genuine))/i],
  },

  // ── Low: small hints that never add up to much on their own ──
  {
    id: 'unlimited-earnings',
    severity: 'low',
    title: 'Advertises unlimited earnings',
    why: 'Normal for commission sales jobs. Ask what the base pay is.',
    patterns: [/\bunlimited (?:earnings?|income|commission)\b/i],
  },
  {
    id: 'kindly',
    severity: 'low',
    title: 'Wording often seen in scam messages',
    why: 'Plenty of honest people write this way, so it counts for very little.',
    patterns: [/\bkindly (?:send|contact|text|message|reply|provide|add|click|fill)\b/i],
  },
];

/** "We will never ask you to pay", "no application fee", "beware of scams". */
const NEGATED_BEFORE =
  /(?:\b(?:never|not|won't|don't|doesn't|cannot|can't|nor)\s+(?:[\w'$]+\s+){0,8}|\b(?:no|without|zero)\s+(?:[\w'$]+\s+){0,2})$/i;
const WARNING_SENTENCE =
  /\b(?:beware|scams?|scammers?|fraud(?:ulent|sters?)?|phishing|impersonat\w+|(?:will|would|do|does)\s+(?:never|not)\s+(?:ever\s+)?(?:ask|request|require|charge|contact|conduct|solicit|interview)|(?:we|they) (?:never|don't|won't) (?:ever )?(?:ask|request|require|charge|contact|conduct|solicit|interview))\b/i;
/** "This is not a scam" is something scammers say, so it earns no pass. */
const CLAIMS_LEGIT = /\b(?:not a scam|no scams?\b|100% (?:legit|real|genuine)|legit(?:imate)? (?:job|offer|opportunity))\b/i;

function sentencesOf(text: string): string[] {
  return text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function clip(text: string, max = 180): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 3)}...` : t;
}

function findEvidence(rule: Rule, sentences: string[]): string | null {
  for (const sentence of sentences) {
    if (WARNING_SENTENCE.test(sentence) && !CLAIMS_LEGIT.test(sentence)) continue;
    if (rule.unless?.test(sentence)) continue;
    for (const pattern of rule.patterns) {
      const match = pattern.exec(sentence);
      if (!match) continue;
      const negated = NEGATED_BEFORE.exec(sentence.slice(0, match.index));
      // "You will not start until you pay the fee" is still a demand.
      if (negated && !/\b(?:until|unless|before|if)\b/i.test(negated[0])) continue;
      return clip(sentence);
    }
  }
  return null;
}

// ── Pay compared with the work ───────────────────────────────────────

const NO_EXPERIENCE = /\bno (?:prior |previous )?(?:experience|skills?)(?: is)? (?:needed|required|necessary)\b|\banyone can do\b/i;
const SIMPLE_WORK =
  /\b(?:data entry|typing|copy[- ]?paste|copy and paste|personal assistant|virtual assistant|package handler|simple tasks|easy tasks|envelopes?|(?:work|working) (?:just |only )?(?:\d+\s*(?:-|to)\s*)?\d+ (?:hours?|hrs?|minutes) (?:a|per) (?:day|week))\b/i;
const HOURS_PER: Record<string, number> = { hour: 1, hr: 1, day: 8, week: 40, month: 173 };

/** Highest pay in the posting as an hourly rate, with the text it came from. */
function topHourlyPay(sentences: string[]): { hourly: number; evidence: string } | null {
  const re = /\$\s?(\d[\d,]*(?:\.\d+)?)(k)?\+?(?:\s*(?:-|to)\s*\$?\s?(\d[\d,]*(?:\.\d+)?)(k)?)?\+?\s*(?:\/|per |an? |every |each )\s*(hour|hr|day|week|month)\b/gi;
  let best: { hourly: number; evidence: string } | null = null;
  for (const s of sentences) {
    for (const m of s.matchAll(re)) {
      const raw = (m[3] ?? m[1]).replace(/,/g, '');
      const amount = parseFloat(raw) * (m[4] || (m[2] && !m[3]) ? 1000 : 1);
      const hourly = amount / HOURS_PER[m[5].toLowerCase()];
      if (!best || hourly > best.hourly) best = { hourly, evidence: clip(s) };
    }
  }
  return best;
}

export function signalFrom(rule: Category, evidence: string): Signal {
  return {
    id: rule.id,
    severity: rule.severity,
    points: SEVERITY_POINTS[rule.severity],
    title: rule.title,
    why: rule.why,
    evidence,
    from: 'posting',
  };
}

const FREE_EMAIL =
  /\b[\w.+-]+@(?:gmail|googlemail|yahoo|hotmail|outlook|live|aol|icloud|mail|proton(?:mail)?|gmx|zoho|yandex)\.(?:com|me|net|co\.\w{2})\b/i;

/** The known red flags, for the AI reader to choose from. */
export const CATEGORIES: Category[] = RULES.map(({ id, severity, title, why }) => ({ id, severity, title, why }));

/** Every red flag found in the posting text, strongest first. */
export function findPostingSignals(jobText: string): Signal[] {
  const sentences = sentencesOf(jobText);
  if (sentences.length === 0) return [];
  const signals: Signal[] = [];

  for (const rule of RULES) {
    const evidence = findEvidence(rule, sentences);
    if (evidence) signals.push(signalFrom(rule, evidence));
  }

  const pay = topHourlyPay(sentences);
  const easyWork = NO_EXPERIENCE.test(jobText) || SIMPLE_WORK.test(jobText);
  if (pay && easyWork && pay.hourly >= 45) {
    signals.push(
      signalFrom(
        {
          id: 'pay-too-high',
          severity: pay.hourly >= 60 ? 'high' : 'medium',
          title: 'Pay is far above normal for this kind of work',
          why: `That works out to about $${Math.round(pay.hourly)} an hour for work described as simple or needing no experience.`,
        },
        pay.evidence
      )
    );
  }

  const email = FREE_EMAIL.exec(jobText);
  if (email) {
    signals.push(
      signalFrom(
        {
          id: 'free-email',
          severity: 'medium',
          title: 'Contact is a free email address',
          why: 'Small businesses do this too. For a larger company it is a warning sign.',
        },
        email[0]
      )
    );
  }

  return signals.sort((a, b) => b.points - a.points);
}
