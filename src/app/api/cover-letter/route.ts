import { NextRequest, NextResponse } from 'next/server';
import { isAIConfigured, AI_NOT_CONFIGURED_ERROR } from '@/lib/ai';
import { errorResponse, InputError, MAX, readJson, tagged, text } from '@/lib/api-input';
import { HONESTY_RULES, writeHonestly } from '@/lib/honest-writing';
import { withCredit } from '@/lib/paid-action';
import { stripMarkdown } from '@/lib/text-utils';
import { checkLetter } from '@/lib/truth-guard';

export const maxDuration = 290;

const TONES = {
  professional: 'professional and warm',
  conversational: 'friendly and conversational, like a real person talking',
} as const;

export async function POST(request: NextRequest) {
  try {
    const body = await readJson(request);
    const resumeText = text(body, 'resumeText', 'Your resume', MAX.resumeText);
    const jobDescription = text(body, 'jobDescription', 'Job description', MAX.jobText);
    const companyName = text(body, 'companyName', 'Company name', MAX.company);
    if (body.tone !== 'professional' && body.tone !== 'conversational') throw new InputError('Pick a tone.');
    if (!isAIConfigured()) return NextResponse.json({ error: AI_NOT_CONFIGURED_ERROR }, { status: 503 });

    const prompt = `Write a cover letter for this person.

${HONESTY_RULES}
- Say "I" only about things the resume shows. Do not say the person knows, uses or loves the company's products.
- What you say about the company must come from the job description.

The letter has 3 to 4 short paragraphs and is under 350 words. The tone is ${TONES[body.tone]}. Open with the part of the person's real experience that fits this job best, not with "I am writing to express my interest". If the resume covers only part of what the job asks for, focus on that part. Sign off with the person's name if the resume gives one.

${tagged('resume', resumeText)}

${tagged('job_description', jobDescription)}

${tagged('company', companyName)}

Answer with the letter only, as plain text with a blank line between paragraphs.`;

    return await withCredit(request, 'Cover Letter', async () => {
      const { value } = await writeHonestly({
        label: 'cover-letter',
        prompt,
        maxTokens: 8000,
        read: (answer) => {
          const letter = stripMarkdown(answer);
          return letter.length > 150 ? letter : null;
        },
        check: (letter) => checkLetter(letter, resumeText, `${companyName}\n${jobDescription}`),
      });
      return { coverLetter: value };
    });
  } catch (err) {
    return errorResponse(err, 'POST /api/cover-letter');
  }
}
