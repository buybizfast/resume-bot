'use client';

import { useEffect, useState } from 'react';

/** Pages Stripe may send people back to. */
export type PaidPage = '/scam-check' | '/brand';

const key = (page: PaidPage) => `draft:${page}`;

/** Keep what someone typed, so buying a fix does not empty the form. This tab only. */
export function saveDraft(page: PaidPage, draft: unknown) {
  try {
    sessionStorage.setItem(key(page), JSON.stringify(draft));
  } catch {
    // Storage full or blocked. They can type it again.
  }
}

/** After a trip to Stripe, put the form back. Returns true if they paid. */
export function usePaymentReturn<T>(page: PaidPage, restore: (draft: T) => void): boolean {
  const [paid, setPaid] = useState(false);
  useEffect(() => {
    const payment = new URLSearchParams(window.location.search).get('payment');
    if (!payment) return;
    window.history.replaceState({}, '', page);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPaid(payment === 'success');
    try {
      const saved = sessionStorage.getItem(key(page));
      sessionStorage.removeItem(key(page));
      if (saved) restore(JSON.parse(saved) as T);
    } catch {
      // Nothing to restore.
    }
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return paid;
}
