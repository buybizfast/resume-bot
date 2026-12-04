import { NextRequest, NextResponse } from 'next/server';
import { AIError, isAIConfigured, AI_NOT_CONFIGURED_ERROR, MODELS } from '@/lib/ai';
import { EXPECTED_COST_USD } from '@/lib/ai-costs';
import { errorResponse, InputError, MAX, readJson, tagged, text, tooMany } from '@/lib/api-input';
import { checkPlan, GOALS, isGoal, PLATFORMS, readPlan, trimPlan } from '@/lib/brand';
import { HONESTY_RULES, InventedFactsError, writeHonestly } from '@/lib/honest-writing';
import { clientIp, consume, LIMITS, refund, reserveFreeBudget } from '@/lib/limits';
import { withCredit } from '@/lib/paid-action';

export const maxDuration = 290;

export async function POST(request: NextRequest) {
  try {
    const body = await readJson(request);
    const industry = text(body, 'industry', 'Your industry', MAX.jobTitle);
    const knownFor = text(body, 'knownFor', 'What you want to be known for', MAX.shortText, false);
    const resumeText = text(body, 'resumeText', 'Your resume', MAX.resumeText, false);
    if (!isGoal(body.goal)) throw new InputError('Pick a goal.');
    const chosen = Array.isArray(body.platforms) ? body.platforms : [];
    const platforms = PLATFORMS.filter((p) => chosen.includes(p));
    if (platforms.length === 0) throw new InputError('Pick at least one platform.');
    if (!resumeText && !knownFor) throw new InputError('Pick a resume, or tell us what you want to be known for.');
    if (!isAIConfigured()) return NextResponse.json({ error: AI_NOT_CONFIGURED_ERROR }, { status: 503 });

    const prompt = `Help this person become known in their field through social media, so they have more control over their career than a resume alone gives them. Their goal: ${GOALS[body.goal]}.

${HONESTY_RULES}
- If there is no resume, use only what they typed about themselves.
- Never promise followers, income or job offers.
- Post ideas draw on things the resume shows, or leave a blank such as [a time this went wrong] for their own story. Do not write a personal story for them. Use no numbers in hooks.

${tagged('industry', industry)}

${knownFor ? tagged('wants_to_be_known_for', knownFor) : ''}

${resumeText ? tagged('resume', resumeText) : ''}

Platforms: ${platforms.join(', ')}

Answer with one JSON object between the markers and nothing else:

PLAN_START
{
  "positioning": "one sentence on who they help and with what",
  "headline": "a profile headline in sentence case, under 200 characters, true today",
  "about": "a short about section in first person, 80 to 130 words, in a natural voice",
  "topics": [ { "name": "a topic to own", "why": "why it fits their experience and matters to people in this field" } ],
  "posts": [ { "platform": "one of the platforms above", "hook": "the first line", "outline": "what to say, in 2 or 3 sentences, suited to that platform" } ],
  "weeks": [ { "title": "Week 1: ...", "steps": ["small action"] } ],
  "own_thing": [ { "offer": "a small service or product they could sell one day with the skills they have", "who_for": "who would pay for it", "first_step": "a cheap way to test it while employed" } ]
}
PLAN_END

Give 3 topics, 6 posts, 4 weeks of 3 steps each, and 2 own_thing ideas. Make it specific to this field. Assume they have a job, little time and no following yet.`;

    const own = `${resumeText}\n${knownFor}`;
    const context = `${industry}\n${PLATFORMS.join(' ')}`;
    const write = () =>
      writeHonestly({
        label: 'brand-plan',
        prompt,
        model: MODELS.light,
        effort: 'medium',
        maxTokens: 10_000,
        read: (answer) => {
          const plan = readPlan(answer, platforms);
          return plan && trimPlan(plan, own, context);
        },
        check: (plan) => checkPlan(plan, own, context),
      });

    // Free ones first. A credit is only used when they are gone and the person said yes.
    const ip = clientIp(request);
    const free = (await consume(LIMITS.brandPlanTries, ip)) && (await consume(LIMITS.brandPlan, ip));
    const budget = free ? await reserveFreeBudget(EXPECTED_COST_USD.brandPlan) : null;
    if (!budget) {
      if (free) await refund(LIMITS.brandPlan, ip);
      if (body.useCredit === true) {
        return await withCredit(request, 'Build Your Name', async () => ({ plan: (await write()).value }));
      }
      return tooMany(free ? 'Free plans are done for today.' : 'You have used your free plans for today.', { needsCredit: true });
    }

    let spent = 0;
    try {
      const { value, costUsd } = await write();
      spent = costUsd;
      return NextResponse.json({ plan: value });
    } catch (err) {
      if (err instanceof AIError || err instanceof InventedFactsError) spent = err.costUsd;
      // They got no plan, so the free one is still theirs.
      await refund(LIMITS.brandPlan, ip);
      throw err;
    } finally {
      await budget.settle(spent);
    }
  } catch (err) {
    return errorResponse(err, 'POST /api/brand-plan');
  }
}
