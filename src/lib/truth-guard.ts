// Checks AI writing against the person's own resume.
//
// The prompt tells the AI not to invent anything. This file does not trust that. It
// compares the finished text with the source and lists every number, date, skill, name
// or job line that the source does not back up. Anything on the list blocks the result.
// It cannot judge meaning: a fact reworded with only the person's own words can pass.

import { findSkills, mentionsSkill } from './keyword-extractor';
import { htmlToText } from './html-text';

export interface Problem {
  kind: 'number' | 'skill' | 'name' | 'job-line' | 'claim' | 'missing';
  /** The exact words at fault. */
  found: string;
  /** A sentence the AI can act on when it retries. */
  message: string;
}

// ── Words and numbers ────────────────────────────────────────────────

const clean = (s: string) =>
  s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[‐-―]/g, '-');

const NUMBER_WORDS: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  hundred: 100, hundreds: 100, dozen: 12, dozens: 12, thousand: 1000, thousands: 1000, million: 1e6, millions: 1e6,
};
const SCALE: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, mm: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9 };

interface Num {
  value: number;
  unit: '%' | '$' | '';
  raw: string;
}

function numbersIn(text: string): Num[] {
  const out: Num[] = [];
  const re = /([$€£])?\s?(?<![\w.])(\d[\d,]*(?:\.\d+)?)(?:\s?(k|mm|m|bn|b|thousand|million|billion)\b)?\s?(%|percent\b|x\b)?/gi;
  for (const m of clean(text).matchAll(re)) {
    const value = parseFloat(m[2].replace(/,/g, '')) * (m[3] ? SCALE[m[3].toLowerCase()] : 1);
    if (!Number.isFinite(value)) continue;
    out.push({ value, unit: m[1] ? '$' : /%|percent/i.test(m[4] ?? '') ? '%' : '', raw: m[0].trim() });
  }
  for (const m of clean(text).matchAll(/\b[a-z]+\b/gi)) {
    const value = NUMBER_WORDS[m[0].toLowerCase()];
    if (value) out.push({ value, unit: '', raw: m[0] });
  }
  return out;
}

/** Same amount, and a percentage or dollar sign only if the source had one too. */
function numberBacked(n: Num, source: Num[]): boolean {
  return source.some((s) => Math.abs(s.value - n.value) < 1e-9 && (n.unit === '' || s.unit === n.unit));
}

function stem(word: string): string {
  let w = word.toLowerCase().replace(/'s$/, '').replace(/[^a-z0-9+#]/g, '');
  for (const suffix of ['ization', 'ations', 'ation', 'ments', 'ment', 'ingly', 'ings', 'ing', 'ers', 'ies', 'ied', 'ed', 'er', 'es', 's', 'ly', 'y', 'e']) {
    if (w.length - suffix.length >= 4 && w.endsWith(suffix)) {
      w = w.slice(0, -suffix.length);
      break;
    }
  }
  return w;
}

const wordsIn = (text: string) => clean(text).match(/[A-Za-z0-9][A-Za-z0-9+#.'&]*[A-Za-z0-9+#]|[A-Za-z0-9]/g) ?? [];
const stemsIn = (text: string) => new Set(wordsIn(text).flatMap((w) => [stem(w), ...w.split(/[.'&]/).map(stem)]).filter(Boolean));

const SMALL_WORDS = new Set([
  'a', 'an', 'and', 'the', 'of', 'in', 'at', 'for', 'to', 'on', 'with', 'by', 'or', 'as', 'from', 'i', 'present', 'current', 'now',
]);

// Capitalized words that are not claims about the person.
const NEUTRAL_NAMES = new Set(
  ('i i\'m i\'ve i\'d i\'ll dear hiring manager team sincerely best regards thank thanks hello hi ' +
    'professional summary work experience skills education certifications projects awards volunteer languages interests ' +
    'january february march april may june july august september october november december ' +
    'jan feb mar apr jun jul aug sep sept oct nov dec monday tuesday wednesday thursday friday saturday sunday ' +
    'english present').split(' ').map(stem)
);

const MONTHS = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const YEAR = /\b(?:19|20)\d{2}\b/;
const dateKeys = (text: string) =>
  [...clean(text).matchAll(new RegExp(`\\b(${MONTHS})\\.?,?\\s+((?:19|20)\\d{2})\\b`, 'gi'))].map(
    (m) => ({ key: `${m[1].slice(0, 3).toLowerCase()} ${m[2]}`, raw: m[0] })
  );

// ── Claims that raise the person's level ─────────────────────────────

const CLAIM_GROUPS: { label: string; output: RegExp; source: RegExp }[] = [
  {
    label: 'leading or managing people',
    output: /\b(?:led|leading|lead(?:er|ership)?|managed (?:a |the |an? \w+ )?(?:team|staff|people|group)|supervis\w+|oversaw|oversee\w*|spearhead\w*|headed|direct(?:ed|ing) (?:a |the )?(?:team|staff|group)|mentor\w*)\b/i,
    source: /\b(?:led|leading|lead(?:er|ership)?|manag\w+|supervis\w+|oversaw|oversee\w*|spearhead\w*|headed|direct(?:ed|or|ing)|mentor\w*|train(?:ed|ing|er)|coach\w*|captain|foreman|president|chair\w*|founder|founded|owner)\b/i,
  },
  {
    label: 'founding or owning something',
    output: /\b(?:founded|co-?founded|founder|launched my own)\b/i,
    source: /\b(?:found(?:ed|er)|co-?found\w*|started|owner|owned|launched|established)\b/i,
  },
  {
    label: 'a result such as doubled or halved',
    output: /\b(?:doubl|tripl|quadrupl|halv)(?:ed|ing)\b/i,
    source: /\b(?:doubl|tripl|quadrupl|halv)\w*|\b[234]x\b|\b(?:100|200|300|50)\s?%/i,
  },
  {
    label: 'an award or recognition',
    output: /\b(?:award[- ]winning|award(?:ed|s)?|top[- ]performing|top performer|record[- ]breaking|industry[- ]leading)\b/i,
    source: /\b(?:award\w*|honou?r\w*|recogni\w+|top[- ]perform\w*|top (?:seller|sales)|record|employee of the|dean's list|winner|won)\b/i,
  },
  {
    label: 'a certification or license',
    output: /\b(?:certified|licensed|accredited)\b/i,
    source: /\b(?:certif\w*|licen[sc]\w*|accredit\w*|registered)\b/i,
  },
];

// ── Shared checks ────────────────────────────────────────────────────

function sentencesOf(text: string): string[] {
  return clean(text).split(/(?<=[.!?])\s+(?=[A-Z"'])|\n+/).map((s) => s.trim()).filter(Boolean);
}

/** Capitalized words that are not just the start of a sentence, line or label. */
function properNames(sentence: string): string[] {
  const out: string[] = [];
  for (const m of sentence.matchAll(/[A-Za-z][A-Za-z0-9+#.'&]*/g)) {
    const word = m[0].replace(/[.']+$/, '');
    const before = sentence.slice(0, m.index).trimEnd();
    const startsSentence = before === '' || /[.!?:•"|]$/.test(before) || /^[-*\s]*$/.test(before);
    const mixedCase = /[a-z][A-Z]|[A-Z]{2,}|\d/.test(word);
    if (/^[A-Z]/.test(word) && (!startsSentence || mixedCase)) out.push(word);
    else if (mixedCase) out.push(word);
  }
  return out;
}

interface Source {
  text: string;
  numbers: Num[];
  stems: Set<string>;
}

function readSource(text: string): Source {
  return { text: clean(text), numbers: numbersIn(text), stems: stemsIn(text) };
}

function backedName(word: string, source: Source): boolean {
  const s = stem(word);
  return !s || NEUTRAL_NAMES.has(s) || source.stems.has(s) || word.split(/[.'&]/).filter(Boolean).every((p) => source.stems.has(stem(p)));
}

function checkSentence(sentence: string, source: Source, allowedNames: Set<string>): Problem[] {
  const problems: Problem[] = [];

  for (const n of numbersIn(sentence)) {
    if (!numberBacked(n, source.numbers)) {
      problems.push({ kind: 'number', found: n.raw, message: `"${n.raw}" is not in the resume. Remove it or use the resume's own figure.` });
    }
  }
  for (const d of dateKeys(sentence)) {
    if (!dateKeys(source.text).some((s) => s.key === d.key)) {
      problems.push({ kind: 'number', found: d.raw, message: `The date "${d.raw}" is not in the resume.` });
    }
  }
  const skills = findSkills(sentence).filter((s) => !mentionsSkill(source.text, s));
  for (const skill of skills) {
    problems.push({ kind: 'skill', found: skill, message: `The resume does not show "${skill}". Remove it.` });
  }
  for (const word of properNames(sentence)) {
    if (backedName(word, source) || allowedNames.has(stem(word))) continue;
    if (skills.some((s) => s.toLowerCase().includes(word.toLowerCase()))) continue;
    problems.push({ kind: 'name', found: word, message: `"${word}" does not appear in the resume. Remove it or use the resume's wording.` });
  }
  for (const group of CLAIM_GROUPS) {
    const hit = group.output.exec(sentence);
    if (hit && !group.source.test(source.text)) {
      problems.push({ kind: 'claim', found: hit[0], message: `"${hit[0]}" claims ${group.label}, which the resume does not show.` });
    }
  }
  return problems;
}

function unique(problems: Problem[]): Problem[] {
  return [...new Map(problems.map((p) => [`${p.kind}:${p.found.toLowerCase()}`, p])).values()];
}

// ── Resumes ──────────────────────────────────────────────────────────

/** Lines that state a job, school or date range. */
function isEntryLine(line: string): boolean {
  return line.length < 160 && YEAR.test(line) && (/\b(?:19|20)\d{2}\s*(?:-|to)\s*/i.test(clean(line)) || line.split(' ').length <= 14);
}

/** Every word of an entry must sit together in the source, so titles and dates cannot be swapped between jobs. */
function entryBacked(line: string, sourceLines: string[]): boolean {
  const need = [...stemsIn(line)].filter((w) => !SMALL_WORDS.has(w));
  for (let i = 0; i < sourceLines.length; i++) {
    const near = stemsIn(sourceLines.slice(i, i + 3).join(' '));
    if (need.every((w) => near.has(w))) return true;
  }
  return false;
}

/** Compare a rewritten resume (HTML) with the original text. An empty list means it passed. */
export function checkResume(revisedHtml: string, original: string): Problem[] {
  const source = readSource(original);
  const sourceLines = source.text.split('\n').map((l) => l.trim()).filter(Boolean);
  const problems: Problem[] = [];

  // Section titles say nothing about the person.
  const body = revisedHtml.replace(/<h2\b[^>]*>[\s\S]*?<\/h2>/gi, '\n');
  const output = htmlToText(body);
  const outputClean = clean(output);

  for (const sentence of sentencesOf(output)) problems.push(...checkSentence(sentence, source, new Set()));

  const entryLines = [
    ...[...body.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gi)].map((m) => htmlToText(m[1])),
    ...outputClean.split('\n').filter(isEntryLine),
  ];
  for (const line of new Set(entryLines.map(clean))) {
    if (line && !entryBacked(line, sourceLines)) {
      problems.push({ kind: 'job-line', found: line, message: `"${line}" does not match any job, school or date line in the resume. Copy the original exactly.` });
    }
  }

  // Each item in a skills list, including the first word, which the name check skips.
  const skillsHtml = revisedHtml.match(/<h2\b[^>]*>[^<]*\bskills\b[^<]*<\/h2>([\s\S]*?)(?=<h2\b|$)/i)?.[1] ?? '';
  for (const item of htmlToText(skillsHtml).split(/[,;|•\n]|:\s/)) {
    const missing = wordsIn(item).filter((w) => !SMALL_WORDS.has(w.toLowerCase()) && !source.stems.has(stem(w)));
    // A label such as "Tools:" or a soft word is fine; a whole new item is not.
    if (missing.length > 0 && missing.length === wordsIn(item).filter((w) => !SMALL_WORDS.has(w.toLowerCase())).length && !/^(?:tools?|technical|other|additional|software|core|key|languages?|platforms?)$/i.test(item.trim())) {
      problems.push({ kind: 'skill', found: item.trim(), message: `The skill "${item.trim()}" is not in the resume. Remove it.` });
    }
  }

  // Nothing real may go missing.
  const missing = (what: string) => problems.push({ kind: 'missing', found: what, message: `The rewrite left out "${what}". Put it back exactly.` });
  const email = source.text.match(/[\w.+-]+@[\w-]+\.[\w.-]+\w/)?.[0];
  if (email && !outputClean.toLowerCase().includes(email.toLowerCase())) missing(email);
  const phone = source.text.match(/(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/)?.[0];
  if (phone && !outputClean.replace(/\D/g, '').includes(phone.replace(/\D/g, ''))) missing(phone);
  const name = sourceLines[0];
  if (name && name.length < 60 && !/[@\d]/.test(name) && !outputClean.toLowerCase().includes(name.toLowerCase())) missing(name);

  const outputStems = stemsIn(output);
  for (const line of sourceLines.filter(isEntryLine)) {
    const words = [...stemsIn(line)].filter((w) => !SMALL_WORDS.has(w));
    if (words.some((w) => !outputStems.has(w))) missing(line);
  }
  const links = [...source.text.matchAll(/\b(?:linkedin\.com|github\.com)\/[\w/-]+/gi)].map((m) => m[0]);
  for (const link of links) if (!outputClean.toLowerCase().includes(link.toLowerCase()) && !revisedHtml.toLowerCase().includes(link.toLowerCase())) missing(link);

  return unique(problems);
}

// ── Letters and posts ────────────────────────────────────────────────

const ABOUT_ME = /\b(?:I|I'm|I've|I'd|me|my|mine|we|our)\b/;

/**
 * Compare a letter or post with the resume. Sentences about the writer must be backed by
 * the resume. Sentences about the employer may also use facts from `otherFacts`
 * (the job description and company name).
 */
export function checkLetter(letter: string, resume: string, otherFacts: string): Problem[] {
  const own = readSource(resume);
  const all = readSource(`${resume}\n${otherFacts}`);
  // Naming the employer or the role in a sentence about yourself is fine.
  const employerNames = new Set(
    (otherFacts.match(/\b[A-Z][A-Za-z0-9&'.-]*/g) ?? []).filter((w) => findSkills(w).length === 0).map(stem)
  );
  const problems: Problem[] = [];
  for (const sentence of sentencesOf(letter)) {
    problems.push(...(ABOUT_ME.test(sentence) ? checkSentence(sentence, own, employerNames) : checkSentence(sentence, all, new Set())));
    // Naming the employer is fine. Saying you already worked there is not.
    const past = /\b(?:worked|served|interned|employed|experience|years)\s+(?:at|for|with)\s+(?:the\s+)?([A-Z][\w&'.-]*)/.exec(sentence);
    if (past && !backedName(past[1], own)) {
      problems.push({ kind: 'name', found: past[1], message: `The resume does not say the person worked at "${past[1]}".` });
    }
  }
  return unique(problems);
}

/** The list to send back to the AI for its one retry. */
export function describeProblems(problems: Problem[]): string {
  return problems.slice(0, 30).map((p) => `- ${p.message}`).join('\n');
}
