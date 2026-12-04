'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAI } from '@/hooks/useAI';
import CreditOffer from '@/components/payments/CreditOffer';
import ScamResult from '@/components/scam/ScamResult';
import { usePaymentReturn } from '@/hooks/usePaymentReturn';
import type { ScamAssessment } from '@/lib/scam/verdict';

export default function ScamCheckPage() {
  const router = useRouter();
  const { loading, error, needsCredit, checkScam } = useAI();

  const [companyName, setCompanyName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [jobUrl, setJobUrl] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [result, setResult] = useState<ScamAssessment | null>(null);

  const draft = { companyName, jobTitle, jobUrl, jobDescription };
  const paid = usePaymentReturn<typeof draft>('/scam-check', (d) => {
    setCompanyName(d.companyName);
    setJobTitle(d.jobTitle);
    setJobUrl(d.jobUrl);
    setJobDescription(d.jobDescription);
  });

  const handleCheck = async (useCredit: boolean) => {
    if (!companyName.trim()) return;

    try {
      const response = await checkScam(
        companyName.trim(),
        jobTitle.trim() || undefined,
        jobUrl.trim() || undefined,
        jobDescription.trim() || undefined,
        useCredit
      );

      if (response?.verdict) setResult(response);
    } catch {
      // Error handled by useAI
    }
  };

  return (
    <div className="min-h-screen bg-[var(--background)]">
      {/* Header */}
      <header className="border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-3xl items-center gap-4 px-6 py-4">
          <button
            type="button"
            onClick={() => router.push('/dashboard')}
            className="flex items-center gap-1.5 text-sm text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-secondary)]"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M15 18l-6-6 6-6" />
            </svg>
            Home
          </button>
          <div className="h-5 w-px bg-[var(--border-strong)]" />
          <h1 className="text-lg font-semibold text-[var(--text-primary)]">Job Scam Checker</h1>
        </div>
      </header>

      <div className="mx-auto max-w-3xl px-6 py-8">
        {/* Description */}
        <div className="mb-8">
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
            Paste a job posting before you apply. We look for the things scammers ask for, research the company online, and show you what we found and where. When we cannot confirm something, we say so.
          </p>
          <p className="mt-2 text-sm text-[var(--text-tertiary)]">
            You get free full checks every day. After that, a full check uses 1 fix, and checking the wording stays free.
          </p>
          {paid && <p role="status" className="mt-3 text-sm font-semibold text-[var(--accent)]">Payment received. Your fixes can take a moment to show up.</p>}
        </div>

        {/* Input section */}
        <div className="mb-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6">
          <h2 className="mb-5 text-base font-semibold text-[var(--text-primary)]">
            Job Posting Details
          </h2>

          <div className="space-y-4">
            {/* Company name - required */}
            <div>
              <label
                htmlFor="company-name"
                className="mb-1.5 block text-sm font-medium text-[var(--text-secondary)]"
              >
                Company Name <span className="text-[var(--danger)]">*</span>
              </label>
              <input
                id="company-name"
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g., Acme Corporation"
                required
                className="w-full rounded-md border border-[var(--border-strong)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] shadow-sm transition-colors focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
              />
            </div>

            {/* Job title - optional */}
            <div>
              <label
                htmlFor="job-title"
                className="mb-1.5 block text-sm font-medium text-[var(--text-secondary)]"
              >
                Job Title{' '}
                <span className="text-xs font-normal text-[var(--text-muted)]">(optional)</span>
              </label>
              <input
                id="job-title"
                type="text"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="e.g., Senior Software Engineer"
                className="w-full rounded-md border border-[var(--border-strong)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] shadow-sm transition-colors focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
              />
            </div>

            {/* Job posting URL - optional */}
            <div>
              <label
                htmlFor="job-url"
                className="mb-1.5 block text-sm font-medium text-[var(--text-secondary)]"
              >
                Job Posting URL{' '}
                <span className="text-xs font-normal text-[var(--text-muted)]">(optional)</span>
              </label>
              <input
                id="job-url"
                type="url"
                value={jobUrl}
                onChange={(e) => setJobUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-md border border-[var(--border-strong)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] shadow-sm transition-colors focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
              />
            </div>

            {/* Job description - optional */}
            <div>
              <label
                htmlFor="job-desc"
                className="mb-1.5 block text-sm font-medium text-[var(--text-secondary)]"
              >
                Job Description{' '}
                <span className="text-xs font-normal text-[var(--text-muted)]">(optional)</span>
              </label>
              <p className="mb-1.5 text-xs text-[var(--text-muted)]">
                Paste the whole posting. Without it we can only check the company.
              </p>
              <textarea
                id="job-desc"
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="Paste the job posting text here..."
                rows={6}
                className="w-full resize-y rounded-md border border-[var(--border-strong)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] shadow-sm transition-colors focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
              />
            </div>

            {/* Check button */}
            <button
              type="button"
              onClick={() => handleCheck(false)}
              disabled={!companyName.trim() || loading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[var(--accent-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] focus:ring-offset-2 disabled:cursor-not-allowed disabled:bg-[var(--border-strong)] disabled:text-[var(--text-tertiary)]"
            >
              {loading ? (
                <>
                  <svg
                    className="h-4 w-4 animate-spin"
                    viewBox="0 0 24 24"
                    fill="none"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    />
                  </svg>
                  Checking, this can take a minute...
                </>
              ) : (
                <>
                  <svg
                    className="h-4 w-4"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                  >
                    <path
                      fillRule="evenodd"
                      d="M2.166 4.999A11.954 11.954 0 0010 1.944 11.954 11.954 0 0017.834 5c.11.65.166 1.32.166 2.001 0 5.225-3.34 9.67-8 11.317C5.34 16.67 2 12.225 2 7c0-.682.057-1.35.166-2.001zm11.541 3.708a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                      clipRule="evenodd"
                    />
                  </svg>
                  Check This Job
                </>
              )}
            </button>
          </div>
        </div>

        {/* Error */}
        {needsCredit && (
          <div className="mb-8">
            <CreditOffer
              message="Your free full checks are used up for today."
              buys="a full check, with online research on the company"
              page="/scam-check"
              draft={draft}
              onUse={() => handleCheck(true)}
            />
          </div>
        )}
        {error && !needsCredit && (
          <div className="mb-8 rounded-lg border border-[var(--danger)] bg-[var(--danger-light)] p-4">
            <div className="flex items-center gap-2">
              <svg
                className="h-5 w-5 text-[var(--danger)]"
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path
                  fillRule="evenodd"
                  d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
                  clipRule="evenodd"
                />
              </svg>
              <p className="text-sm font-medium text-[var(--danger)]">{error}</p>
            </div>
          </div>
        )}

        {result && <ScamResult result={result} />}
      </div>
    </div>
  );
}
