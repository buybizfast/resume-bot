// List prices in US dollars, from platform.claude.com/docs/en/about-claude/pricing
// (checked December 4, 2026). Cached tokens are counted at full price, so real cost
// can be a little lower.
const PER_MILLION: Record<string, { input: number; output: number }> = {
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
};
const PER_SEARCH = 0.01;

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  searches: number;
}

export function estimateCostUsd(model: string, usage: Usage): number {
  const price = PER_MILLION[model] ?? PER_MILLION['claude-sonnet-5-5'];
  const usd =
    (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1_000_000 + usage.searches * PER_SEARCH;
  return Math.round(usd * 10_000) / 10_000;
}

/** Web searches allowed per scam check. Was 10, with a full retry on top. */
export const MAX_SCAM_SEARCHES = 5;

/**
 * What each action is expected to cost at most in normal use. Estimates from list prices
 * and typical sizes, not measured. Free features hold this much of the daily budget
 * while they run, then settle to the real figure.
 */
export const EXPECTED_COST_USD = {
  scamCheck: 0.2,
  resumeFix: 0.2,
  coverLetter: 0.08,
  optimize: 0.06,
  tips: 0.003,
  brandPlan: 0.006,
} as const;
