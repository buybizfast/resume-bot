// Resume score: our own checklist, out of 100.
//
// This does not copy any employer's hiring software. Those systems differ and nobody
// outside can see how they are set up. The weights below are our judgment of what makes a
// resume easy to match with one job post. Every point comes from a check that says what it saw.

import type { ATSScoreResult, CategoryScore, ScoreCheck, Suggestion } from '@/types/scoring';
import { extractKeywords, mentionsSkill } from '@/lib/keyword-extractor';
import { detectSections, getSectionByName, type DetectedSection } from '@/lib/section-detector';
import { htmlToText } from '@/lib/html-text';

export const SCORE_DISCLAIMER =
  'This is our own checklist, not a copy of any employer\'s system. Employers use different tools and we cannot see how they are set up. A high score means your resume is clear and lines up with this post. It does not promise an interview.';

const SECTIONS = ['Work Experience', 'Skills', 'Education', 'Professional Summary'] as const;

const WEAK_PHRASES = [
  'responsible for', 'tasked with', 'involved in', 'participated in', 'worked on', 'dealt with', 'duties included', 'in charge of',
];

const round1 = (n: number) => Math.round(n * 10) / 10;
const normalise = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const listSome = (items: string[], max = 6) =>
  items.length > max ? `${items.slice(0, max).join(', ')} and ${items.length - max} more` : items.join(', ');
const quote = (s: string, max = 90) => `"${s.length > max ? `${s.slice(0, max - 3)}...` : s}"`;

function category(checks: ScoreCheck[]): CategoryScore {
  return {
    score: round1(checks.reduce((n, c) => n + c.earned, 0)),
    maxScore: checks.reduce((n, c) => n + c.possible, 0),
    checks,
  };
}

// ── Skills: 45 points ────────────────────────────────────────────────

function scoreKeywords(resumeText: string, required: string[], preferred: string[]) {
  const has = (k: string) => mentionsSkill(resumeText, k);
  const matched = [...required, ...preferred].filter(has);
  const missing = [...required, ...preferred].filter((k) => !has(k));
  if (required.length + preferred.length === 0) {
    const checks = [{ label: 'Skills in the job post', earned: 0, possible: 0, evidence: 'We did not recognize any specific skills in this job post, so this part is not scored.' }];
    return { score: category(checks), matched, missing };
  }

  // A required skill is worth three times a nice-to-have.
  const share = 45 / (required.length * 3 + preferred.length);
  const check = (label: string, skills: string[], each: number): ScoreCheck[] => {
    if (skills.length === 0) return [];
    const found = skills.filter(has);
    return [{
      label,
      earned: round1(found.length * each),
      possible: round1(skills.length * each),
      evidence: `${found.length} of ${skills.length} found${found.length ? `: ${listSome(found)}` : ''}. ${round1(each)} points each.`,
    }];
  };
  return {
    score: category([...check('Required skills', required, share * 3), ...check('Nice-to-have skills', preferred, share)]),
    matched,
    missing,
  };
}

// ── Experience: 20 points ────────────────────────────────────────────

const TITLE_STOP = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'at', 'in', 'for', 'to', 'with', 'we', 'are', 'is', 'hiring', 'remote', 'hybrid', 'full', 'part', 'time']);
const titleWords = (s: string) => normalise(s).split(/[^a-z0-9+#]+/).filter((w) => w.length > 1 && !TITLE_STOP.has(w));

function jobTitleFrom(jobDescription: string): string {
  const labelled = jobDescription.match(/(?:job\s*title|position|role)\s*[:\-]\s*([^\n]{3,80})/i)?.[1];
  const first = jobDescription.split('\n').map((l) => l.trim()).find((l) => l.length > 3);
  // "Store Manager. Harbor Foods is hiring..." -> "Store Manager"
  const title = (labelled ?? first ?? '').split(/[.,|(]| - | at /)[0].trim();
  return title.split(/\s+/).length <= 8 ? title : '';
}

function scoreExperience(jobDescription: string, experience: DetectedSection | undefined, html: string, skills: string[]): CategoryScore {
  const checks: ScoreCheck[] = [];
  const experienceText = experience?.content ?? '';

  if (skills.length > 0) {
    const shown = skills.filter((k) => mentionsSkill(experienceText, k));
    checks.push({
      label: 'Skills shown in your work history',
      // Half of the skills is full marks. Nobody uses every listed skill in a job bullet.
      earned: round1(Math.min(1, shown.length / skills.length / 0.5) * 10),
      possible: 10,
      evidence: !experience
        ? 'No work experience section found.'
        : `${shown.length} of ${skills.length} appear in your job bullets${shown.length ? `: ${listSome(shown)}` : ''}. Half or more gets full points.`,
    });
  }

  const title = jobTitleFrom(jobDescription);
  const wanted = titleWords(title);
  if (wanted.length > 0) {
    const lines = htmlToText(html.replace(/<li\b[\s\S]*?<\/li>/gi, '')).split('\n').filter((l) => l.split(' ').length <= 12);
    let best = { share: 0, line: '' };
    for (const line of lines) {
      const words = new Set(titleWords(line));
      const share = wanted.filter((w) => words.has(w)).length / wanted.length;
      if (share > best.share) best = { share, line };
    }
    checks.push({
      label: 'Similar job title',
      earned: round1(best.share * 5),
      possible: 5,
      evidence: best.share > 0
        ? `Closest line to ${quote(title)} is ${quote(best.line)}.`
        : `Nothing in your resume looks like ${quote(title)}. That is normal if you are changing fields.`,
    });
  }

  const weak = WEAK_PHRASES.filter((p) => normalise(experienceText).includes(p));
  checks.push({
    label: 'Direct wording',
    earned: experience ? Math.max(0, 5 - weak.length * 2) : 0,
    possible: 5,
    evidence: !experience
      ? 'No work experience section found.'
      : weak.length ? `Found filler: ${weak.map((w) => quote(w)).join(', ')}. Minus 2 for each.` : 'No filler phrases such as "responsible for".',
  });
  return category(checks);
}

// ── Sections: 15 points ──────────────────────────────────────────────

function scoreSections(sections: DetectedSection[]): CategoryScore {
  const points: Record<(typeof SECTIONS)[number], number> = { 'Work Experience': 5, Skills: 4, Education: 3, 'Professional Summary': 3 };
  return category(SECTIONS.map((name) => {
    const found = sections.find((s) => s.standardName === name);
    return {
      label: name,
      earned: found ? points[name] : 0,
      possible: points[name],
      evidence: found ? `Found under the heading ${quote(found.name)}.` : 'No heading for this section.',
    };
  }));
}

// ── Results with numbers: 10 points ──────────────────────────────────

/** Bullets with a figure that is not only a date or phone number. */
function bulletsWithNumbers(html: string): { withNumbers: string[]; total: number } {
  const bullets = [...html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => htmlToText(m[1])).filter((b) => b.split(' ').length >= 4);
  const withNumbers = bullets.filter((b) =>
    /\d/.test(b.replace(/\b(?:19|20)\d{2}\b/g, '').replace(/[\w.+-]+@\S+/g, '').replace(/\(?\d{3}\)?[\s.-]?\d{3}[\s.-]\d{4}/g, '').replace(/\b[A-Za-z]+\d+\b/g, ''))
  );
  return { withNumbers, total: bullets.length };
}

function scoreNumbers(html: string): CategoryScore {
  const { withNumbers, total } = bulletsWithNumbers(html);
  return category([{
    label: 'Bullets with a real number',
    earned: Math.min(10, round1(withNumbers.length * 2.5)),
    possible: 10,
    evidence: withNumbers.length > 0
      ? `${withNumbers.length} of ${total} bullets, such as ${quote(withNumbers[0])}. Four or more gets full points.`
      : total > 0 ? `None of your ${total} bullets has a number.` : 'No bullet points found.',
  }]);
}

// ── Easy to read by software: 5 points ───────────────────────────────

function scoreFormatting(html: string): CategoryScore {
  const test = (label: string, ok: boolean, possible: number, good: string, bad: string): ScoreCheck => ({
    label, possible, earned: ok ? possible : 0, evidence: ok ? good : bad,
  });
  return category([
    test('Bullet lists', /<li[\s>]/i.test(html), 2, 'Your resume uses real bullet lists.', 'No bullet lists found. They make your work easier to scan.'),
    test('No tables', !/<table[\s>]/i.test(html), 2, 'No tables found.', 'Found a table. Some software reads tables in the wrong order.'),
    test('No images', !/<img[\s>]/i.test(html), 1, 'No images found.', 'Found an image. Words inside images usually cannot be read.'),
  ]);
}

// ── Contact and length: 5 points ─────────────────────────────────────

function scoreBasics(resumeText: string, html: string): CategoryScore {
  const words = resumeText.split(/\s+/).filter(Boolean).length;
  const email = resumeText.match(/[\w.%+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0];
  const phone = resumeText.match(/(?:\+\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/)?.[0];
  const link = `${resumeText} ${html}`.match(/(?:linkedin\.com\/in|github\.com|gitlab\.com|behance\.net|dribbble\.com)\/[\w%-]+/i)?.[0];
  return category([
    { label: 'Email', possible: 1, earned: email ? 1 : 0, evidence: email ? `Found ${email}.` : 'No email address found.' },
    { label: 'Phone', possible: 1, earned: phone ? 1 : 0, evidence: phone ? `Found ${phone.trim()}.` : 'No phone number found.' },
    { label: 'Profile link', possible: 1, earned: link ? 1 : 0, evidence: link ? `Found ${link}.` : 'No LinkedIn or portfolio link found.' },
    { label: 'Length', possible: 2, earned: words >= 200 && words <= 1100 ? 2 : 0, evidence: `${words} words. We look for 200 to 1,100, about one to two pages.` },
  ]);
}

// ── Suggestions ──────────────────────────────────────────────────────

function suggest(b: ATSScoreResult['breakdown'], missingRequired: string[], missingPreferred: string[]): Suggestion[] {
  const out: Suggestion[] = [];
  const add = (priority: Suggestion['priority'], cat: string, message: string, action: string) =>
    out.push({ priority, category: cat, message, action });
  const failed = (c: CategoryScore, label: string) => c.checks.find((x) => x.label === label && x.earned < x.possible);

  if (missingRequired.length > 0) {
    add('high', 'Skills', `Not found in your resume: ${listSome(missingRequired)}.`,
      'If you have used any of these, say so in the job where you used them. If you have not, leave them out.');
  }
  for (const check of b.sectionStructure.checks.filter((c) => c.earned === 0)) {
    add(check.possible >= 4 ? 'high' : 'medium', 'Sections', `No "${check.label}" section.`, `Add a section with the heading "${check.label}".`);
  }
  const shown = failed(b.experienceRelevance, 'Skills shown in your work history');
  if (shown && b.keywordMatch.score > 0) {
    add('medium', 'Experience', 'Some skills you have are missing from your job bullets.', 'Mention each skill in the job where you really used it.');
  }
  const wording = failed(b.experienceRelevance, 'Direct wording');
  if (wording && wording.evidence.startsWith('Found')) add('medium', 'Wording', wording.evidence, 'Start with what you did, such as "Ran" or "Built".');
  if (b.measurableImpact.score < 10) {
    add(b.measurableImpact.score === 0 ? 'medium' : 'low', 'Results', b.measurableImpact.checks[0].evidence,
      'Add numbers you know are true, such as customers a day, team size or time saved. Never guess one, because you may be asked about it.');
  }
  if (missingPreferred.length > 0) {
    add('low', 'Skills', `Nice to have, and not found: ${listSome(missingPreferred)}.`, 'Add any you really have.');
  }
  for (const check of [...b.formattingQuality.checks, ...b.completeness.checks].filter((c) => c.earned === 0)) {
    add('low', 'Basics', check.evidence, `Fix "${check.label}" to pick up ${check.possible} point${check.possible === 1 ? '' : 's'}.`);
  }
  const order = { high: 0, medium: 1, low: 2 };
  return out.sort((x, y) => order[x.priority] - order[y.priority]);
}

// ── Main export ──────────────────────────────────────────────────────

export function calculateATSScore(resumeHTML: string, resumePlainText: string, jobDescription: string): ATSScoreResult {
  // The HTML keeps lines apart. The stored plain text can run words together.
  const resumeText = htmlToText(resumeHTML) || resumePlainText;
  const sections = detectSections(resumeHTML);
  const experience = getSectionByName(sections, 'Work Experience');
  const { required, preferred, allSkills } = extractKeywords(jobDescription);
  const keywords = scoreKeywords(resumeText, required, preferred);

  const breakdown = {
    keywordMatch: keywords.score,
    experienceRelevance: scoreExperience(jobDescription, experience, resumeHTML, allSkills),
    sectionStructure: scoreSections(sections),
    measurableImpact: scoreNumbers(resumeHTML),
    formattingQuality: scoreFormatting(resumeHTML),
    completeness: scoreBasics(resumeText, resumeHTML),
  };
  const parts = Object.values(breakdown);
  const possible = parts.reduce((n, c) => n + c.maxScore, 0);
  const earned = parts.reduce((n, c) => n + c.score, 0);

  const notes: string[] = [];
  if (allSkills.length === 0) {
    notes.push('We did not recognize specific skills in this job post. This score covers only how your resume is built, not how well it fits the job.');
  } else if (allSkills.length < 4) {
    notes.push(`We recognized only ${allSkills.length} skill${allSkills.length === 1 ? '' : 's'} in this job post, so each one moves the score a lot. Read the post yourself for anything we missed.`);
  }

  return {
    totalScore: possible > 0 ? Math.round((earned / possible) * 100) : 0,
    breakdown,
    matchedKeywords: keywords.matched,
    missingKeywords: keywords.missing,
    suggestions: suggest(breakdown, required.filter((k) => keywords.missing.includes(k)), preferred.filter((k) => keywords.missing.includes(k))),
    notes,
  };
}
