import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { tooMany } from '@/lib/api-input';
import { deductCredit, requireCredits, verifyAuth } from '@/lib/auth-helpers';
import { acquireLock, consume, LIMITS, releaseLock } from '@/lib/limits';

/**
 * Run something that uses one credit: sign-in, credit check, one at a time per person,
 * then take the credit only if `run` succeeds.
 */
export async function withCredit<T extends object>(
  request: NextRequest,
  title: string,
  run: () => Promise<T>
): Promise<NextResponse> {
  const { uid } = await verifyAuth(request);
  if (!(await consume(LIMITS.paidActions, uid))) {
    return tooMany('That is a lot of requests in one hour. Please try again a bit later.');
  }
  if (!(await acquireLock(uid))) {
    return tooMany('Your last request is still running. Please wait for it to finish.');
  }
  try {
    const credit = await requireCredits(uid);
    if (!credit.canFix || credit.fixType === 'none') {
      return NextResponse.json({ error: 'No fixes remaining', requiresPayment: true }, { status: 402 });
    }
    const result = await run();
    try {
      await deductCredit(uid, credit.fixType, title);
    } catch (err) {
      // They already have their result, so log it and carry on.
      console.error('Failed to deduct credit:', err);
    }
    return NextResponse.json(result);
  } finally {
    await releaseLock(uid);
  }
}
