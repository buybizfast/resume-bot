'use client';

import { useState } from 'react';
import LoginModal from '@/components/auth/LoginModal';
import PaywallModal from '@/components/payments/PaywallModal';
import { useAuth } from '@/hooks/useAuth';
import { saveDraft, type PaidPage } from '@/hooks/usePaymentReturn';
import { useUserCredits } from '@/hooks/useUserCredits';

interface Props {
  message: string;
  /** What one fix buys here, e.g. "a full check". */
  buys: string;
  page: PaidPage;
  /** The form as it is now, kept while they pay. */
  draft: unknown;
  onUse: () => void;
}

/** Shown when today's free ones are gone. Nothing is charged until they press the button. */
export default function CreditOffer({ message, buys, page, draft, onUse }: Props) {
  const { user } = useAuth();
  const { credits, isLoading, totalAvailable, refreshCredits } = useUserCredits();
  const [wasSignedOut] = useState(!user);
  const [showLogin, setShowLogin] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);

  const button = 'mt-3 rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50';
  const fixes = `${totalAvailable} ${totalAvailable === 1 ? 'fix' : 'fixes'}`;
  const empty = credits !== null && totalAvailable <= 0;

  return (
    <section aria-live="polite" className="rounded-lg border border-[var(--accent)] bg-[var(--accent-light)] p-5 text-sm leading-relaxed text-[var(--text-secondary)]">
      <p className="font-semibold text-[var(--text-primary)]">{message}</p>
      {!user ? (
        <>
          <p className="mt-1">Sign in to keep going. New accounts come with 1 free fix, and it covers {buys}.</p>
          <button type="button" className={button} onClick={() => setShowLogin(true)}>Sign in</button>
        </>
      ) : wasSignedOut ? (
        // Signing in can bring more free ones, so let them try again before paying.
        <p className="mt-1">You are signed in now. Press the button above to try again.</p>
      ) : empty ? (
        <>
          <p className="mt-1">1 fix covers {buys}. You have none left. You can also come back tomorrow for more free ones.</p>
          <button type="button" className={button} onClick={() => { saveDraft(page, draft); setShowPaywall(true); }}>Get more fixes</button>
        </>
      ) : (
        <>
          <p className="mt-1">1 fix covers {buys}.{credits && ` You have ${fixes}.`} If it does not work, you keep your fix.</p>
          <button type="button" className={button} disabled={isLoading} onClick={onUse}>Use 1 fix</button>
        </>
      )}
      <LoginModal isOpen={showLogin} onClose={() => setShowLogin(false)} message="Sign in to keep going" />
      <PaywallModal isOpen={showPaywall} onClose={() => setShowPaywall(false)} onCreditsUpdated={refreshCredits} returnTo={page} />
    </section>
  );
}
