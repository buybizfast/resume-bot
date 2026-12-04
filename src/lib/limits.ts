import 'server-only';
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import type { NextRequest } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';

// ── Limits ───────────────────────────────────────────────────────────
// Counters that protect money live in Firestore, because each server instance has its
// own memory. If Firestore cannot be reached in production we refuse the free AI call
// instead of running it uncounted.

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export interface Limit {
  name: string;
  max: number;
  windowMs: number;
}

export const LIMITS = {
  scamResearchVisitor: { name: 'scam-visitor', max: 2, windowMs: DAY },
  scamResearchUser: { name: 'scam-user', max: 5, windowMs: DAY },
  anonymousFix: { name: 'anon-fix', max: 1, windowMs: DAY },
  /** Failed tries are given back, so this caps how often one visitor can make us pay for them. */
  anonymousFixTries: { name: 'anon-try', max: 3, windowMs: DAY },
  tips: { name: 'tips', max: 20, windowMs: DAY },
  brandPlan: { name: 'brand', max: 2, windowMs: DAY },
  /** Same idea as anonymousFixTries. */
  brandPlanTries: { name: 'brand-try', max: 6, windowMs: DAY },
  /** On top of credits, so one account cannot hammer the AI service. */
  paidActions: { name: 'paid', max: 20, windowMs: HOUR },
  couponTries: { name: 'coupon', max: 10, windowMs: HOUR },
} as const satisfies Record<string, Limit>;

/** These cost no AI money, so a per-instance counter is enough. */
export const LOCAL_LIMITS = {
  scamCheck: { name: 'scam-local', max: 30, windowMs: HOUR },
  extractUrl: { name: 'extract', max: 30, windowMs: HOUR },
  exportDocx: { name: 'export', max: 60, windowMs: HOUR },
} as const satisfies Record<string, Limit>;

/** Daily ceiling for AI work given away free. Paid work is limited by credits. */
function freeBudgetUsd(): number {
  const n = Number(process.env.AI_FREE_DAILY_BUDGET_USD);
  return Number.isFinite(n) && n > 0 ? n : 3;
}

export class LimitsUnavailableError extends Error {
  readonly status = 503;
  readonly expose = true;
  constructor() {
    super('This free feature is paused for a moment. Please try again soon.');
  }
}

// ── Storage ──────────────────────────────────────────────────────────

interface Entry {
  value: number;
  expiresAt: number;
}

const memory = new Map<string, Entry>();

function firestoreAvailable(): boolean {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) return true;
  if (process.env.NODE_ENV === 'production') throw new LimitsUnavailableError();
  return false; // local development and tests
}

/** Read an entry and write what `next` returns, as one step. Null leaves it alone. */
async function change(
  key: string,
  ttlMs: number,
  next: (current: number) => number | null,
  forceMemory = false
): Promise<boolean> {
  const now = Date.now();
  const apply = (entry: Entry | undefined): Entry | null => {
    const live = entry && entry.expiresAt > now ? entry : { value: 0, expiresAt: now + ttlMs };
    const value = next(live.value);
    return value === null ? null : { value, expiresAt: live.expiresAt };
  };

  if (forceMemory || !firestoreAvailable()) {
    if (memory.size > 5000) for (const [k, e] of memory) if (e.expiresAt <= now) memory.delete(k);
    const updated = apply(memory.get(key));
    if (updated) memory.set(key, updated);
    return updated !== null;
  }

  try {
    const ref = adminDb.collection('usageLimits').doc(key);
    return await adminDb.runTransaction(async (tx) => {
      const data = (await tx.get(ref)).data();
      const updated = apply(data ? { value: Number(data.value) || 0, expiresAt: data.expiresAt.toMillis() } : undefined);
      // expiresAt is a timestamp so a Firestore TTL policy can clean these up.
      if (updated) tx.set(ref, { value: updated.value, expiresAt: new Date(updated.expiresAt) });
      return updated !== null;
    });
  } catch (err) {
    console.error('[limits] Firestore unavailable:', err instanceof Error ? err.message : err);
    throw new LimitsUnavailableError();
  }
}

// ── Who is calling ───────────────────────────────────────────────────

/** The caller's address. On Vercel x-real-ip is set by the platform, not the caller. */
export function clientIp(request: NextRequest): string {
  const ip =
    request.headers.get('x-real-ip')?.trim() ||
    request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    'unknown';
  // One home gets a whole IPv6 /64, so count that as one visitor.
  if (isIP(ip) === 6) {
    const [head, tail = ''] = ip.toLowerCase().split('::');
    const left = head ? head.split(':') : [];
    const right = tail ? tail.split(':') : [];
    const full = ip.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
    return full.slice(0, 4).map((p) => parseInt(p, 16).toString(16)).join(':');
  }
  return ip;
}

/** Scrambled with a server secret, so the database never holds anyone's address. */
function keyFor(limit: string, who: string): string {
  const secret = process.env.FIREBASE_SERVICE_ACCOUNT_KEY || 'local-development';
  return `${limit}-${createHmac('sha256', secret).update(`${limit}:${who}`).digest('hex').slice(0, 40)}`;
}

// ── Public functions ─────────────────────────────────────────────────

/** Count one use. Returns false if the limit is already reached. */
export async function consume(limit: Limit, who: string): Promise<boolean> {
  return change(keyFor(limit.name, who), limit.windowMs, (n) => (n >= limit.max ? null : n + 1));
}

/** Give a use back when our side failed. Never throws. */
export async function refund(limit: Limit, who: string): Promise<void> {
  await change(keyFor(limit.name, who), limit.windowMs, (n) => Math.max(0, n - 1)).catch(() => {});
}

export async function consumeLocal(limit: Limit, who: string): Promise<boolean> {
  return change(keyFor(limit.name, who), limit.windowMs, (n) => (n >= limit.max ? null : n + 1), true);
}

/**
 * Let one person run one paid action at a time. Credits are checked before the AI call
 * and taken after it, so without this, ten requests at once could share one credit.
 */
export async function acquireLock(who: string): Promise<boolean> {
  return change(keyFor('lock', who), 6 * 60 * 1000, (n) => (n > 0 ? null : 1));
}

export async function releaseLock(who: string): Promise<void> {
  await change(keyFor('lock', who), 1, () => 0).catch(() => {});
}

const budgetKey = () => `free-budget-${new Date().toISOString().slice(0, 10)}`;
const micros = (usd: number) => Math.round(usd * 1_000_000);

/** Set money aside for a free AI call. Returns null when today's budget is used up. */
export async function reserveFreeBudget(
  expectedUsd: number
): Promise<{ settle: (actualUsd: number) => Promise<void> } | null> {
  const key = budgetKey();
  const held = micros(expectedUsd);
  const ok = await change(key, 2 * DAY, (n) => (n + held > micros(freeBudgetUsd()) ? null : n + held));
  if (!ok) {
    console.warn('[limits] Free AI budget for today is used up.');
    return null;
  }
  return {
    settle: async (actualUsd) => {
      await change(key, 2 * DAY, (n) => Math.max(0, n - held + micros(actualUsd))).catch(() => {});
    },
  };
}

/** For tests. */
export function resetMemoryLimits(): void {
  memory.clear();
}
