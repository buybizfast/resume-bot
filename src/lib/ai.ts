import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { estimateCostUsd, type Usage } from '@/lib/ai-costs';

// Sonnet for anything customers pay for (resume rewrites, cover letters,
// scam research); Haiku for cheap, high-volume content like Did-You-Know cards.
export const MODELS = {
  writing: 'claude-sonnet-5-5',
  light: 'claude-haiku-5-5',
} as const;

type Model = (typeof MODELS)[keyof typeof MODELS];
type Effort = 'low' | 'medium' | 'high';

export const AI_NOT_CONFIGURED_ERROR = 'This AI feature is not available right now. Please try again later.';

export function isAIConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic();
  return client;
}

interface GenerateOptions {
  model?: Model;
  effort?: Effort;
  maxTokens?: number;
  /** Short name for the cost log, e.g. "fix-resume". */
  label: string;
}

export interface WebSource {
  title: string;
  url: string;
}

export interface AIResult {
  text: string;
  /** Pages the search tool returned. Empty when no search was asked for. */
  searchResults: WebSource[];
  /** Searches that came back with pages, and searches that broke. */
  searchesOk: number;
  searchesFailed: number;
  costUsd: number;
}

/** A failure with a message that is safe to show. Carries what was already spent. */
export class AIError extends Error {
  readonly status = 503;
  readonly expose = true;
  costUsd: number;
  constructor(message: string, costUsd = 0) {
    super(message);
    this.costUsd = costUsd;
  }
}

const MAX_CONTINUATIONS = 2;
/** Total time for one answer, including retries and continuations. */
const DEADLINE_MS = 130_000;

async function runPrompt(prompt: string, opts: GenerateOptions & { maxSearches?: number }): Promise<AIResult> {
  const model = opts.model ?? MODELS.writing;
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: prompt }];
  const searchResults: WebSource[] = [];
  let searchesOk = 0;
  let searchesFailed = 0;
  const usage: Usage = { inputTokens: 0, outputTokens: 0, searches: 0 };
  const spent = () => estimateCostUsd(model, usage);
  const signal = AbortSignal.timeout(DEADLINE_MS);
  let response: Anthropic.Beta.BetaMessage | undefined;

  try {
    // Server-side web search can pause a long turn; resend to let it resume.
    for (let i = 0; i <= MAX_CONTINUATIONS; i++) {
      // max_uses applies to one request, so shrink it by what is already used.
      const searchesLeft = (opts.maxSearches ?? 0) - usage.searches;
      if (opts.maxSearches && searchesLeft <= 0) break;

      response = await getClient().beta.messages.create(
        {
          model,
          max_tokens: opts.maxTokens ?? 16000,
          output_config: { effort: opts.effort ?? 'medium' },
          messages,
          ...(opts.maxSearches
            ? {
                tools: [
                  {
                    type: 'web_search_20260209' as const,
                    name: 'web_search' as const,
                    max_uses: searchesLeft,
                    // Otherwise the AI searches from code it writes, and a bug in that code
                    // uses up the few searches we allow without it seeing any results.
                    allowed_callers: ['direct' as const],
                  },
                ],
              }
            : {}),
          // Re-run a safety-declined request on Anthropic's recommended fallback model.
          // Server-side fallbacks aren't available for Haiku.
          ...(model === MODELS.writing
            ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
            : {}),
        },
        { signal, maxRetries: 1 }
      );

      usage.inputTokens +=
        response.usage.input_tokens +
        (response.usage.cache_creation_input_tokens ?? 0) +
        (response.usage.cache_read_input_tokens ?? 0);
      usage.outputTokens += response.usage.output_tokens;
      usage.searches += response.usage.server_tool_use?.web_search_requests ?? 0;

      for (const block of response.content) {
        if (block.type !== 'web_search_tool_result') continue;
        // Success is a list of results; failure is a single error object.
        if (Array.isArray(block.content)) {
          searchesOk++;
          for (const r of block.content) searchResults.push({ title: r.title, url: r.url });
        } else {
          // Asking for one search too many is normal. The earlier ones still count.
          if (block.content.error_code !== 'max_uses_exceeded') searchesFailed++;
          console.warn(`[ai] ${opts.label}: web search error`, block.content.error_code);
        }
      }

      if (response.stop_reason !== 'pause_turn') break;
      messages.push({ role: 'assistant', content: response.content });
    }
  } catch (err) {
    if (signal.aborted) throw new AIError('That took too long. Please try again.', spent());
    if (err instanceof Anthropic.AuthenticationError) {
      console.error('[ai] Authentication failed. Check ANTHROPIC_API_KEY.');
      throw new AIError(AI_NOT_CONFIGURED_ERROR, spent());
    }
    if (err instanceof Anthropic.RateLimitError) {
      throw new AIError('The AI service is busy right now. Please try again in a minute.', spent());
    }
    if (err instanceof Anthropic.APIError) {
      // 400s here include "credit balance too low". Log the detail, keep the user message generic.
      console.error('[ai] Anthropic API error', err.status, err.message);
    } else {
      console.error('[ai] Unexpected error', err instanceof Error ? err.message : err);
    }
    throw new AIError('The AI service is temporarily unavailable. Please try again shortly.', spent());
  }

  const costUsd = spent();
  // Counts and cost only. Never log what people paste in.
  console.log('[ai-cost]', JSON.stringify({ label: opts.label, model, ...usage, costUsd }));

  if (!response || response.stop_reason === 'refusal') {
    throw new AIError('The AI was unable to complete this request. Please try again.', costUsd);
  }
  // A cut-off answer is worse than none: half a resume looks like a finished one.
  if (response.stop_reason === 'max_tokens' || response.stop_reason === 'pause_turn') {
    throw new AIError('The AI did not finish its answer. Please try again.', costUsd);
  }

  const text = response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim();

  if (!text) throw new AIError('The AI returned an empty response. Please try again.', costUsd);
  return { text, searchResults, searchesOk, searchesFailed, costUsd };
}

/** Send one prompt to Claude. Throws AIError with a user-safe message on failure. */
export async function generateText(prompt: string, opts: GenerateOptions): Promise<AIResult> {
  return runPrompt(prompt, opts);
}

/**
 * Like generateText, but Claude can search the live web. `maxSearches` is a hard cap for
 * the whole call. There is no retry, so a bad run can never cost double.
 */
export async function generateWithWebSearch(
  prompt: string,
  opts: GenerateOptions & { maxSearches: number }
): Promise<AIResult> {
  return runPrompt(prompt, opts);
}
