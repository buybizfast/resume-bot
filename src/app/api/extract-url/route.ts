import { NextRequest, NextResponse } from 'next/server';
import { errorResponse, MAX, readJson, text, tooMany } from '@/lib/api-input';
import { htmlToText } from '@/lib/html-text';
import { clientIp, consumeLocal, LOCAL_LIMITS } from '@/lib/limits';
import { checkUrl, fetchPublicPage, UnsafeUrlError } from '@/lib/safe-fetch';

export const maxDuration = 45;

// Sites known to block automated fetching via Cloudflare or similar.
// We short-circuit with a helpful message instead of failing opaquely.
const BLOCKED_HOSTS = [
  'indeed.com',
  'linkedin.com',
  'glassdoor.com',
  'ziprecruiter.com',
];

class BlockedSiteError extends Error {
  constructor(host: string) {
    super(`${host} blocks automated fetching. Please copy the job description text and paste it into the "Paste Text" tab instead.`);
    this.name = 'BlockedSiteError';
  }
}

function isBlockedHost(url: string): string | null {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    const match = BLOCKED_HOSTS.find((h) => host === h || host.endsWith(`.${h}`));
    return match ?? null;
  } catch {
    return null;
  }
}

// Cloudflare / anti-bot challenge pages slip past status checks with a 200 OK.
// Detect their telltale markers so we don't return challenge HTML as job content.
function isChallengePage(text: string): boolean {
  const sample = text.slice(0, 2000).toLowerCase();
  return (
    sample.includes('just a moment') ||
    sample.includes('additional verification required') ||
    sample.includes('attention required') ||
    (sample.includes('ray id') && sample.includes('cloudflare')) ||
    sample.includes('checking your browser')
  );
}

function usable(page: string): string {
  const content = page.trim();
  if (content.length < 100) throw new Error('Not enough text on the page');
  if (isChallengePage(content)) throw new Error('Got an anti-bot page');
  return content.slice(0, MAX.jobText);
}

async function fetchUrlDirectly(url: string): Promise<string> {
  const html = await fetchPublicPage(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.5',
    },
  });
  return usable(htmlToText(html));
}

/** Fallback for pages that need JavaScript. Jina Reader is an outside service that opens the link for us. */
async function fetchViaJina(url: string): Promise<string> {
  return usable(await fetchPublicPage(`https://r.jina.ai/${url}`, { headers: { Accept: 'text/plain' }, timeoutMs: 25_000 }));
}

export async function POST(request: NextRequest) {
  try {
    if (!(await consumeLocal(LOCAL_LIMITS.extractUrl, clientIp(request)))) {
      return tooMany('That is a lot of links in one hour. Please paste the job description instead.');
    }
    const body = await readJson(request, 10_000);
    const url = text(body, 'url', 'Job link', MAX.url);
    try {
      checkUrl(url);
    } catch (err) {
      return NextResponse.json({ error: (err as Error).message }, { status: 400 });
    }

    // No scraper reliably gets into these, so say so right away.
    const blockedHost = isBlockedHost(url);
    if (blockedHost) {
      return NextResponse.json({ error: new BlockedSiteError(blockedHost).message }, { status: 422 });
    }

    for (const fetcher of [fetchUrlDirectly, fetchViaJina]) {
      try {
        return NextResponse.json({ content: await fetcher(url) });
      } catch (err) {
        console.warn(`[POST /api/extract-url] ${fetcher.name} failed:`, err instanceof Error ? err.message : err);
        // Never hand a link that points somewhere private to the fallback.
        if (err instanceof UnsafeUrlError) return NextResponse.json({ error: err.message }, { status: 400 });
      }
    }
    return NextResponse.json(
      { error: 'We could not read the job description from that link. Please copy the text and paste it in instead.' },
      { status: 422 }
    );
  } catch (err) {
    return errorResponse(err, 'POST /api/extract-url');
  }
}
