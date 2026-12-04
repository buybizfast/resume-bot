import { NextRequest, NextResponse } from 'next/server';
import { AIError, isAIConfigured, AI_NOT_CONFIGURED_ERROR } from '@/lib/ai';
import { EXPECTED_COST_USD } from '@/lib/ai-costs';
import { errorResponse, InputError, MAX, readJson, tagged, text, tooMany } from '@/lib/api-input';
import { HONESTY_RULES, InventedFactsError, writeHonestly } from '@/lib/honest-writing';
import { htmlToText } from '@/lib/html-text';
import { extractKeywords, mentionsSkill } from '@/lib/keyword-extractor';
import { clientIp, consume, LIMITS, refund, reserveFreeBudget } from '@/lib/limits';
import { withCredit } from '@/lib/paid-action';
import { cleanResumeHtml } from '@/lib/sanitize';
import { stripMarkdown } from '@/lib/text-utils';
import { checkResume } from '@/lib/truth-guard';

export const maxDuration = 290;

interface FixInput {
  resumeHtml: string;
  resumeText: string;
  jobDescription: string;
  suggestions: string[];
}

function readInput(body: Record<string, unknown>): FixInput {
  // Strip styling first, so the size limit counts words and not formatting.
  const resumeHtml = cleanResumeHtml(text(body, 'resumeHTML', 'Your resume', MAX.resumeHtml));
  const resumeText = htmlToText(resumeHtml);
  if (resumeText.length < 100) throw new InputError('Your resume is too short to rewrite. Add your work history first.');
  if (resumeText.length > MAX.resumeText) {
    throw new InputError(`Your resume is too long. The limit is ${MAX.resumeText.toLocaleString('en-US')} characters.`);
  }
  const suggestions = Array.isArray(body.suggestions)
    ? body.suggestions
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .slice(0, MAX.suggestions)
        .map((s) => s.slice(0, MAX.suggestion))
    : [];
  if (suggestions.length === 0) throw new InputError('Pick at least one suggestion.');
  return { resumeHtml, resumeText, jobDescription: text(body, 'jobDescription', 'Job description', MAX.jobText), suggestions };
}

function buildPrompt(input: FixInput): string {
  return `Rewrite this resume so it is clearer and easier to match with the job below.

${HONESTY_RULES}

What to improve:
- Where the resume already shows something the job asks for, use the job's wording for it. Only do this when it means the same thing.
- Start each bullet with a clear verb that fits what the person did. Cut filler such as "responsible for".
- Put results first when the resume gives a result.
- Use these section headings where the resume has that content: Professional Summary, Work Experience, Skills, Education. Keep any other sections.
- Keep every job, school, certification and contact detail. Copy each title, employer, school and date exactly, with the title and employer in an h3 and the dates in the p right after it, or together if the original has them together.
- The summary is 2 to 3 sentences about what the resume shows. Do not use a job title the person has not held.
- Apply the requests below only as far as the resume supports them.

${tagged('resume', input.resumeHtml)}

${tagged('job_description', input.jobDescription)}

${tagged('requests', input.suggestions.map((s) => `- ${s}`).join('\n'))}

Use only these HTML tags: h1, h2, h3, p, ul, li, a, br. No markdown. Answer in exactly this format:

REVISED_HTML_START
(the full resume)
REVISED_HTML_END
CHANGES_START
- (one short plain line for each change)
CHANGES_END`;
}

function readAnswer(answer: string): { revisedHTML: string; changes: string[] } | null {
  const html = answer.match(/REVISED_HTML_START\s*([\s\S]*?)\s*REVISED_HTML_END/)?.[1];
  if (!html) return null;
  const revisedHTML = cleanResumeHtml(
    html.replace(/^```(?:html)?\s*|\s*```$/g, '').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\s*—\s*/g, ' - ')
  );
  if (!/<(?:h1|h2|p|li)\b/.test(revisedHTML)) return null;
  const changes = (answer.match(/CHANGES_START\s*([\s\S]*?)\s*CHANGES_END/)?.[1] ?? '')
    .split('\n')
    .map((line) => stripMarkdown(line.replace(/^\s*[-*]\s*/, '')))
    .filter(Boolean)
    .slice(0, 20);
  return { revisedHTML, changes: changes.length > 0 ? changes : ['Reworded your resume for this job.'] };
}

async function fix(input: FixInput) {
  const { value, costUsd } = await writeHonestly({
    label: 'fix-resume',
    prompt: buildPrompt(input),
    read: readAnswer,
    check: (v) => checkResume(v.revisedHTML, input.resumeText),
  });
  // Skills the job wants that this person's resume does not show. They decide, not the AI.
  const notAdded = extractKeywords(input.jobDescription).allSkills.filter((s) => !mentionsSkill(input.resumeText, s));
  return { result: { ...value, notAdded: notAdded.slice(0, 15) }, costUsd };
}

async function anonymousFix(request: NextRequest, input: FixInput): Promise<NextResponse> {
  const ip = clientIp(request);
  if (!(await consume(LIMITS.anonymousFixTries, ip)) || !(await consume(LIMITS.anonymousFix, ip))) {
    return tooMany('Free fix limit reached. Sign in to get more fixes.', { requiresSignIn: true });
  }
  const budget = await reserveFreeBudget(EXPECTED_COST_USD.resumeFix);
  if (!budget) {
    await refund(LIMITS.anonymousFix, ip);
    return tooMany('Free fixes are used up for today. Sign in to use your account, or come back tomorrow.', { requiresSignIn: true });
  }
  let spent = 0;
  try {
    const { result, costUsd } = await fix(input);
    spent = costUsd;
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof AIError || err instanceof InventedFactsError) spent = err.costUsd;
    // They got nothing, so the free try is still theirs. The daily budget caps repeats.
    await refund(LIMITS.anonymousFix, ip);
    throw err;
  } finally {
    await budget.settle(spent);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await readJson(request, 600_000);
    const input = readInput(body);
    if (!isAIConfigured()) return NextResponse.json({ error: AI_NOT_CONFIGURED_ERROR }, { status: 503 });

    // Only a request with no sign-in at all gets the visitor's free fix. A bad or expired
    // sign-in is an error, not a way around credits.
    if (!request.headers.get('authorization')) return await anonymousFix(request, input);

    const title = text(body, 'resumeTitle', 'Title', MAX.shortText, false) || 'Untitled';
    return await withCredit(request, title, async () => (await fix(input)).result);
  } catch (err) {
    return errorResponse(err, 'POST /api/fix-resume');
  }
}
