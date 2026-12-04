import { NextRequest, NextResponse } from 'next/server';
import { getStripe } from '@/lib/stripe';
import { adminDb } from '@/lib/firebase/admin';
import { FieldValue } from 'firebase-admin/firestore';

export async function POST(request: NextRequest) {
  const body = await request.text();
  const signature = request.headers.get('stripe-signature');

  if (!signature) {
    return NextResponse.json({ error: 'Missing Stripe signature' }, { status: 400 });
  }

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error('[Stripe Webhook] STRIPE_WEBHOOK_SECRET is not set');
    return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 500 });
  }

  let event;
  try {
    event = getStripe().webhooks.constructEvent(body, signature, webhookSecret);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[Stripe Webhook] Signature verification failed:', message);
    return NextResponse.json({ error: `Webhook error: ${message}` }, { status: 400 });
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const { app, userId, tier, fixesCount } = session.metadata || {};

    // The Stripe account is shared across apps; ignore other apps' checkouts.
    // Untagged sessions are treated as ours so in-flight checkouts still credit.
    if (app && app !== 'resumebots') {
      return NextResponse.json({ received: true, ignored: true });
    }

    if (!userId || !fixesCount) {
      console.error('[Stripe Webhook] Missing metadata:', session.metadata);
      return NextResponse.json({ received: true });
    }

    const fixes = parseInt(fixesCount, 10);
    if (isNaN(fixes) || fixes <= 0) {
      console.error('[Stripe Webhook] Invalid fixesCount:', fixesCount);
      return NextResponse.json({ received: true });
    }

    try {
      const payments = adminDb.collection('payments');
      // One record per checkout, named after the Stripe session, so a retry can never credit twice.
      const paymentRef = payments.doc(session.id);
      const userRef = adminDb.collection('users').doc(userId);

      // The payment record and the credits are saved together or not at all.
      const credited = await adminDb.runTransaction(async (tx) => {
        const existing = await tx.get(paymentRef);
        // Older payments were saved under random names.
        const older = await tx.get(payments.where('stripeSessionId', '==', session.id).limit(1));
        if (existing.exists || !older.empty) return false;

        tx.set(paymentRef, {
          userId,
          stripePaymentIntentId: session.payment_intent || '',
          stripeSessionId: session.id,
          amountCents: session.amount_total || 0,
          fixesPurchased: fixes,
          tier: tier || 'unknown',
          status: 'completed',
          createdAt: FieldValue.serverTimestamp(),
        });
        tx.update(userRef, {
          fixesRemaining: FieldValue.increment(fixes),
          totalPaidFixes: FieldValue.increment(fixes),
          updatedAt: FieldValue.serverTimestamp(),
        });
        return true;
      });

      console.log(
        credited
          ? `[Stripe Webhook] Credited ${fixes} fixes to user ${userId}`
          : `[Stripe Webhook] Payment already processed: ${session.id}`
      );
    } catch (err) {
      console.error('[Stripe Webhook] Could not save payment, asking Stripe to retry:', session.id, err);
      // An error answer makes Stripe send the event again. Retries are safe, see above.
      return NextResponse.json({ error: 'Payment not saved yet' }, { status: 500 });
    }
  }

  return NextResponse.json({ received: true });
}
