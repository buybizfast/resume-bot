import { NextResponse, type NextRequest } from 'next/server';

// Size limits, in characters. Generous for real use, small enough to cap AI cost.
export const MAX = {
  company: 120,
  jobTitle: 150,
  url: 2000,
  jobText: 20_000,
  resumeText: 30_000,
  resumeHtml: 400_000,
  suggestions: 40,
  suggestion: 600,
  shortText: 300,
} as const;

export class InputError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Read a JSON object, stopping as soon as the body is too big. */
export async function readJson(request: NextRequest, maxBytes = 200_000): Promise<Record<string, unknown>> {
  const tooBig = () => new InputError('That is too much text for one request.', 413);
  if (Number(request.headers.get('content-length')) > maxBytes) throw tooBig();
  const reader = request.body?.getReader();
  if (!reader) throw new InputError('Missing request body.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw tooBig();
    }
    chunks.push(value);
  }
  try {
    const data: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (data && typeof data === 'object' && !Array.isArray(data)) return data as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw new InputError('The request was not valid JSON.');
}

/** A trimmed string within its limit. `label` is what the user sees. */
export function text(body: Record<string, unknown>, key: string, label: string, max: number, required = true): string {
  const raw = body[key];
  if (raw === undefined || raw === null || raw === '') {
    if (required) throw new InputError(`${label} is missing.`);
    return '';
  }
  if (typeof raw !== 'string') throw new InputError(`${label} must be text.`);
  const value = raw.trim();
  if (required && !value) throw new InputError(`${label} is missing.`);
  if (value.length > max) {
    throw new InputError(`${label} is too long. The limit is ${max.toLocaleString('en-US')} characters.`);
  }
  return value;
}

/** Wrap untrusted text so it cannot close its own tag and pose as instructions. */
export function tagged(tag: string, value: string): string {
  return `<${tag}>\n${value.replace(new RegExp(`</?${tag}\\b[^>]*>`, 'gi'), '')}\n</${tag}>`;
}

export function errorResponse(err: unknown, route: string): NextResponse {
  // Only errors written for users are shown. Anything else could leak internals.
  if (err instanceof Error && 'status' in err && typeof err.status === 'number' && (err.status < 500 || 'expose' in err)) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error(`[${route}]`, err instanceof Error ? err.message : err);
  return NextResponse.json({ error: 'Something went wrong on our side. Please try again.' }, { status: 500 });
}

export function tooMany(message: string, extra: Record<string, unknown> = {}): NextResponse {
  return NextResponse.json({ error: message, ...extra }, { status: 429 });
}
