import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type Doc = Record<string, unknown>;
const db = vi.hoisted(() => ({ payments: new Map<string, Doc>(), users: new Map<string, Doc>(), fail: false }));
const stripe = vi.hoisted(() => ({ event: {} as unknown }));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { increment: (n: number) => ({ add: n }), serverTimestamp: () => 'now' },
}));
vi.mock('@/lib/stripe', () => ({ getStripe: () => ({ webhooks: { constructEvent: () => stripe.event } }) }));
vi.mock('@/lib/firebase/admin', () => {
  const store = (name: string) => (name === 'payments' ? db.payments : db.users);
  return {
    adminDb: {
      collection: (name: string) => ({
        doc: (id: string) => ({ name, id }),
        where: (_f: string, _o: string, value: string) => ({ limit: () => ({ name, value }) }),
      }),
      // Like Firestore: writes are held back and only saved if everything worked.
      runTransaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        const writes: (() => void)[] = [];
        const result = await fn({
          get: async (ref: { name: string; id?: string; value?: string }) =>
            ref.id
              ? { exists: store(ref.name).has(ref.id) }
              : { empty: ![...store(ref.name).values()].some((d) => d.stripeSessionId === ref.value) },
          set: (ref: { name: string; id: string }, data: Doc) => writes.push(() => store(ref.name).set(ref.id, data)),
          update: (ref: { name: string; id: string }, data: Record<string, unknown>) => {
            const user = store(ref.name).get(ref.id);
            if (!user) throw new Error('NOT_FOUND');
            writes.push(() => {
              for (const [k, v] of Object.entries(data)) {
                user[k] = v && typeof v === 'object' ? Number(user[k] ?? 0) + (v as { add: number }).add : v;
              }
            });
          },
        });
        if (db.fail) throw new Error('database down');
        writes.forEach((w) => w());
        return result;
      },
    },
  };
});

const { POST } = await import('@/app/api/stripe/webhook/route');
const send = () =>
  POST(new NextRequest('http://localhost/api/stripe/webhook', { method: 'POST', body: '{}', headers: { 'stripe-signature': 'test' } }));
const paid = (metadata: Doc = { app: 'resumebots', userId: 'u1', tier: 'triple', fixesCount: '3' }) => ({
  type: 'checkout.session.completed',
  data: { object: { id: 'cs_1', metadata, amount_total: 500, payment_intent: 'pi_1' } },
});

beforeEach(() => {
  process.env.STRIPE_WEBHOOK_SECRET = 'test-only';
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  db.payments.clear();
  db.users.clear();
  db.users.set('u1', { fixesRemaining: 1, totalPaidFixes: 0 });
  db.fail = false;
  stripe.event = paid();
});

describe('Stripe webhook', () => {
  it('credits a payment once, even when Stripe sends it twice', async () => {
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    expect(db.users.get('u1')).toMatchObject({ fixesRemaining: 4, totalPaidFixes: 3 });
    expect(db.payments.size).toBe(1);
  });
  it('asks Stripe to retry when saving fails, then credits on the retry', async () => {
    db.fail = true;
    expect((await send()).status).toBe(500);
    expect(db.payments.size).toBe(0);
    expect(db.users.get('u1')).toMatchObject({ fixesRemaining: 1 });
    db.fail = false;
    expect((await send()).status).toBe(200);
    expect(db.users.get('u1')).toMatchObject({ fixesRemaining: 4 });
  });
  it('does not record a payment if the credits cannot be added', async () => {
    db.users.clear();
    expect((await send()).status).toBe(500);
    expect(db.payments.size).toBe(0);
  });
  it('does not credit again for a payment saved by the older code', async () => {
    db.payments.set('random-id', { stripeSessionId: 'cs_1' });
    expect((await send()).status).toBe(200);
    expect(db.users.get('u1')).toMatchObject({ fixesRemaining: 1 });
  });
  it('ignores payments for other apps', async () => {
    stripe.event = paid({ app: 'bizcheckout', userId: 'u1', fixesCount: '3' });
    expect((await send()).status).toBe(200);
    expect(db.payments.size).toBe(0);
  });
});
