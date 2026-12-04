import { NextRequest, NextResponse } from 'next/server';
import { generateText, isAIConfigured, AI_NOT_CONFIGURED_ERROR } from '@/lib/ai';
import { errorResponse, MAX, readJson, tagged, text } from '@/lib/api-input';
import { HONESTY_RULES } from '@/lib/honest-writing';
import { withCredit } from '@/lib/paid-action';

export const maxDuration = 150;

export async function POST(request: NextRequest) {
  try {
    const body = await readJson(request);
    const resumeText = text(body, 'resumeText', 'Your resume', MAX.resumeText);
    const jobDescription = text(body, 'jobDescription', 'Job description', MAX.jobText);
    if (!isAIConfigured()) return NextResponse.json({ error: AI_NOT_CONFIGURED_ERROR }, { status: 503 });

    const prompt = `Give exactly 5 specific suggestions to make this resume fit the job below.

${HONESTY_RULES}

For each one say what to change, why it helps, and show the new wording. Where a number or detail would help and the resume does not give it, put a blank such as [number of customers] for the person to fill in if it is true. If the job wants something the resume does not show, say "If you have done this, add it" and do not write it as a fact. Use a numbered list.

${tagged('resume', resumeText)}

${tagged('job_description', jobDescription)}`;

    return await withCredit(request, 'AI Optimization', async () => {
      const { text: suggestions } = await generateText(prompt, { label: 'optimize', maxTokens: 8000 });
      return { suggestions };
    });
  } catch (err) {
    return errorResponse(err, 'POST /api/optimize');
  }
}
