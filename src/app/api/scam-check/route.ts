import { NextRequest, NextResponse } from 'next/server';
import { AIError, generateText, generateWithWebSearch, isAIConfigured, MODELS } from '@/lib/ai';
import { EXPECTED_COST_USD, MAX_SCAM_SEARCHES } from '@/lib/ai-costs';
import { errorResponse, InputError, MAX, readJson, text, tooMany } from '@/lib/api-input';
import { verifyAuth } from '@/lib/auth-helpers';
import { clientIp, consume, consumeLocal, LIMITS, LOCAL_LIMITS, refund, reserveFreeBudget } from '@/lib/limits';
import { buildReviewPrompt, NO_REVIEW, parseReview, type PostingReview } from '@/lib/scam/posting-review';
import { buildResearchPrompt, hostOf, parseResearch, trustResearch, unavailableResearch, type Research, type ResearchInput } from '@/lib/scam/research';
import { withCredit } from '@/lib/paid-action';
import { assessJob, contactDomains } from '@/lib/scam/verdict';

export const maxDuration = 150;

/** Signed-in people get a higher limit. A bad token just counts as a visitor. */
async function whoIsAsking(request: NextRequest) {
  if (request.headers.get('authorization')) {
    try {
      const { uid } = await verifyAuth(request);
      return { limit: LIMITS.scamResearchUser, who: uid };
    } catch {
      // treat as a visitor
    }
  }
  return { limit: LIMITS.scamResearchVisitor, who: clientIp(request) };
}

interface Checked {
  research: Research;
  review: PostingReview;
  /** Today's free checks are gone, so a full one takes a credit. */
  needsCredit?: boolean;
}

async function runFree(request: NextRequest, input: ResearchInput, jobText: string): Promise<Checked> {
  const skip = (reason: string, needsCredit = false) => ({ research: unavailableResearch(reason), review: NO_REVIEW, needsCredit });
  if (!isAIConfigured()) return skip('Online research is not available right now.');

  const { limit, who } = await whoIsAsking(request);
  let budget: Awaited<ReturnType<typeof reserveFreeBudget>>;
  try {
    if (!(await consume(limit, who))) {
      return skip(`You have used your ${limit.max} free full checks for today, so we did not research the company online.`, true);
    }
    budget = await reserveFreeBudget(EXPECTED_COST_USD.scamCheck);
  } catch {
    return skip('Online research is paused for a moment. Please try again soon.');
  }
  if (!budget) {
    await refund(limit, who);
    return skip('Free full checks are done for today, so we did not research the company online.', true);
  }

  const { cost, ...checked } = await runAI(input, jobText);
  await budget.settle(cost.research + cost.review);
  // Give the check back only if it cost us next to nothing, so failures cannot be farmed.
  if (checked.research.status !== 'done' && cost.research < 0.01) await refund(limit, who);
  return checked;
}

async function runAI(input: ResearchInput, jobText: string) {
  const failed = (err: unknown) => ({
    cost: err instanceof AIError ? err.costUsd : 0,
    reason: err instanceof AIError ? err.message : 'Online research did not work this time.',
  });

  const [research, review] = await Promise.all([
    generateWithWebSearch(buildResearchPrompt(input, MAX_SCAM_SEARCHES), {
      label: 'scam-research',
      maxSearches: MAX_SCAM_SEARCHES,
    }).then(
      (r) => ({
        cost: r.costUsd,
        // No search results means the answer came from memory, which is not research.
        value: r.searchResults.length > 0
          ? trustResearch(parseResearch(r.text, r.searchResults), r.searchesOk, r.searchesFailed)
          : unavailableResearch('Live web search did not return anything this time. Please try again in a minute.'),
      }),
      (err) => ({ cost: failed(err).cost, value: unavailableResearch(failed(err).reason) })
    ),
    jobText
      ? generateText(buildReviewPrompt(jobText), { label: 'scam-review', model: MODELS.light, effort: 'medium', maxTokens: 6000 }).then(
          (r) => ({ cost: r.costUsd, value: parseReview(r.text, jobText) }),
          (err) => ({ cost: failed(err).cost, value: NO_REVIEW })
        )
      : { cost: 0, value: NO_REVIEW },
  ]);

  return { research: research.value, review: review.value, cost: { research: research.cost, review: review.cost } };
}

export async function POST(request: NextRequest) {
  try {
    if (!(await consumeLocal(LOCAL_LIMITS.scamCheck, clientIp(request)))) {
      return tooMany('That is a lot of checks in one hour. Please try again a bit later.');
    }

    const body = await readJson(request);
    const companyName = text(body, 'companyName', 'Company name', MAX.company);
    const jobTitle = text(body, 'jobTitle', 'Job title', MAX.jobTitle, false);
    const jobUrl = text(body, 'jobUrl', 'Job link', MAX.url, false);
    const jobText = text(body, 'jobText', 'Job description', MAX.jobText, false);
    if (jobUrl && !hostOf(jobUrl)) {
      throw new InputError('That job link does not look right. It should start with https://');
    }

    const input = { companyName, jobTitle, jobUrl, contactDomains: contactDomains(jobText, jobUrl) };
    const { needsCredit, ...free } = await runFree(request, input, jobText);
    // A credit is only used when the free checks are gone and the person said yes.
    if (needsCredit && body.useCredit === true) {
      return await withCredit(request, 'Scam Check', async () => {
        const { research, review } = await runAI(input, jobText);
        // No research means no full check, so do not take the credit.
        if (research.status !== 'done') throw new AIError(`${research.reason} You were not charged.`);
        return assessJob({ jobText, jobUrl, research, review });
      });
    }
    return NextResponse.json({ ...assessJob({ jobText, jobUrl, ...free }), needsCredit });
  } catch (err) {
    return errorResponse(err, 'POST /api/scam-check');
  }
}
