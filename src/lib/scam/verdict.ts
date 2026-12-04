// Combines the posting's red flags with the web research into one answer.
//
// Points add up and stop at 100. Good research never subtracts points, because
// scammers borrow the names of real companies. It only decides whether a posting
// with few red flags earns "no major warning signs" or stays "could not verify".

import { SEVERITY_POINTS, findPostingSignals, type Severity, type Signal } from './signals';
import type { PostingReview } from './posting-review';
import { hostOf, sameSite, type Research } from './research';

export type Verdict = 'high_risk' | 'caution' | 'low_risk' | 'could_not_verify';

export const HIGH_RISK_AT = 60;
export const CAUTION_AT = 25;
const LOW_SEVERITY_CAP = 10;
/** Shorter than this and there is not enough posting to judge. */
export const MIN_POSTING_WORDS = 40;

export interface ScamAssessment {
  verdict: Verdict;
  headline: string;
  explanation: string;
  /** 0 to 100. Null when we could not verify, so a low number never looks like approval. */
  riskScore: number | null;
  signals: Signal[];
  /** What we could not check, in plain words. */
  unverified: string[];
  research: Research;
}

// Job boards and hiring software that real companies post through.
const JOB_SITES = [
  'indeed.com', 'linkedin.com', 'glassdoor.com', 'ziprecruiter.com', 'monster.com', 'careerbuilder.com',
  'dice.com', 'wellfound.com', 'simplyhired.com', 'handshake.com', 'joinhandshake.com', 'usajobs.gov',
  'greenhouse.io', 'lever.co', 'ashbyhq.com', 'myworkdayjobs.com', 'workday.com', 'icims.com',
  'smartrecruiters.com', 'bamboohr.com', 'workable.com', 'jobvite.com', 'taleo.net', 'ultipro.com',
  'paylocity.com', 'paycomonline.net', 'adp.com', 'recruitee.com', 'breezy.hr', 'rippling.com',
  'craigslist.org', 'facebook.com', 'google.com', 'eeoc.gov', 'dol.gov', 'e-verify.gov',
];
const FREE_MAIL = /^(?:gmail|googlemail|yahoo|hotmail|outlook|live|aol|icloud|mail|proton|protonmail|gmx|zoho|yandex)\./;

/** Email and link domains in the posting that should belong to the employer. */
export function contactDomains(jobText: string, jobUrl?: string): string[] {
  const found = new Set<string>();
  for (const m of jobText.matchAll(/[\w.+-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi)) found.add(m[1].toLowerCase());
  for (const m of jobText.matchAll(/https?:\/\/[^\s<>"')]+/gi)) {
    const host = hostOf(m[0]);
    if (host) found.add(host);
  }
  const postingHost = jobUrl ? hostOf(jobUrl) : null;
  if (postingHost) found.add(postingHost);
  return [...found]
    .map((d) => d.replace(/^www\./, ''))
    .filter((d) => !FREE_MAIL.test(d) && !JOB_SITES.some((site) => sameSite(d, site)))
    .slice(0, 10);
}

function signal(id: string, severity: Severity, title: string, why: string, evidence: string, sourceUrl?: string): Signal {
  return { id, severity, points: SEVERITY_POINTS[severity], title, why, evidence, from: 'research', sourceUrl };
}

function researchSignals(research: Research, domains: string[]): Signal[] {
  if (research.status !== 'done') return [];
  const out: Signal[] = [];

  const reports = research.findings.filter((f) => f.type === 'scam_report');
  if (reports.length > 0) {
    out.push(signal('scam-reports', 'high', 'People have reported this company to others as a scam',
      'Read the reports yourself. One angry post is different from many matching stories.',
      reports.map((r) => r.summary).join(' '), reports[0].source.url));
  }

  const warning = research.findings.find((f) => f.type === 'impersonation_warning');
  if (warning) {
    out.push(signal('impersonated', 'medium', 'Scammers are known to use this company\'s name',
      'The company can be real and this posting still fake. Apply through its own careers page.',
      warning.summary, warning.source.url));
  }

  const fresh = research.findings.find((f) => f.type === 'new_domain');
  if (fresh) {
    out.push(signal('new-domain', 'medium', 'The website is very new',
      'Scam sites are often only weeks old. New businesses have new sites too.', fresh.summary, fresh.source.url));
  }

  const official = research.officialDomain;
  if (official) {
    const brand = official.split('.')[0].replace(/[^a-z0-9]/g, '');
    const others = domains.filter((d) => !sameSite(d, official) && !sameSite(official, d));
    const lookalike = brand.length >= 4 && others.find((d) => d.replace(/[^a-z0-9]/g, '').includes(brand));
    if (lookalike) {
      out.push(signal('lookalike-domain', 'high', 'The contact address only looks like the company\'s',
        `The posting uses ${lookalike}. The company's website is ${official}. Some companies own several addresses, so confirm it on the official site.`,
        lookalike));
    } else if (others.length > 0) {
      out.push(signal('other-domain', 'low', 'Contact details are not on the company\'s website address',
        `The posting uses ${others[0]}. The company's website is ${official}. Outside recruiters do this, so ask which firm they work for.`,
        others[0]));
    }
  }

  if (research.identity === 'not_found') {
    out.push(signal('no-footprint', 'medium', 'We found no trace of this company online',
      'Very small or new businesses can be hard to find. Ask for a website, an address and a name you can look up.',
      'None of the searches turned up a page showing this company exists.'));
  }
  return out;
}

export function scoreSignals(signals: Signal[]): number {
  const low = signals.filter((s) => s.severity === 'low').reduce((n, s) => n + s.points, 0);
  const rest = signals.filter((s) => s.severity !== 'low').reduce((n, s) => n + s.points, 0);
  return Math.min(100, rest + Math.min(low, LOW_SEVERITY_CAP));
}

/** Rule hits plus AI hits, counting each kind of red flag once. */
function mergeSignals(rules: Signal[], review: PostingReview): Signal[] {
  const seen = new Set(rules.map((s) => s.id));
  return [...rules, ...review.signals.filter((s) => !seen.has(s.id))];
}

export function assessJob(input: {
  jobText: string;
  jobUrl?: string;
  research: Research;
  review: PostingReview;
}): ScamAssessment {
  const { jobText, jobUrl, research, review } = input;
  const signals = [
    ...mergeSignals(findPostingSignals(jobText), review),
    ...researchSignals(research, contactDomains(jobText, jobUrl)),
  ].sort((a, b) => b.points - a.points);
  const score = scoreSignals(signals);

  const words = jobText.split(/\s+/).filter(Boolean).length;
  const unverified: string[] = [];
  if (words === 0) unverified.push('You did not paste the job posting, so we could not check its wording.');
  else if (words < MIN_POSTING_WORDS) unverified.push('The posting text is very short, so there was little to check.');
  else if (!review.done) unverified.push('We only checked the wording against known scam phrases. Scams worded in a new way can get past that.');
  if (research.status !== 'done') {
    unverified.push(research.reason || 'We could not research the company online.');
  } else if (research.identity === 'partial') {
    unverified.push('We found some sign of the company, but not enough independent proof that it is real.');
  } else if (research.identity === 'not_found') {
    unverified.push('We could not find proof online that this company exists.');
  }

  if (score >= HIGH_RISK_AT) {
    return { verdict: 'high_risk', headline: 'High risk', riskScore: score, signals, unverified, research,
      explanation: 'This has the marks of a job scam. Do not send money, ID or bank details. If you think the company is real, contact it through its official website.' };
  }
  if (score >= CAUTION_AT) {
    return { verdict: 'caution', headline: 'Be careful', riskScore: score, signals, unverified, research,
      explanation: 'Some things here need an answer before you go further. Check each one below, and confirm the job on the company\'s own careers page.' };
  }
  if (unverified.length > 0) {
    return { verdict: 'could_not_verify', headline: 'Could not verify', riskScore: null, signals, unverified, research,
      explanation: 'We did not find serious red flags, but we also could not confirm enough to call this low risk. Treat it as unchecked.' };
  }
  return { verdict: 'low_risk', headline: 'No major warning signs', riskScore: score, signals, unverified, research,
    explanation: 'The posting reads like a normal job and we found independent proof the company exists. That is not a guarantee, so still apply through the company\'s own website.' };
}
