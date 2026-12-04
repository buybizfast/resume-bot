'use client';
import { useState, useCallback } from 'react';
import { useAuthContext } from '@/components/auth/AuthProvider';

export function useAI() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Today's free ones are gone. Show CreditOffer. */
  const [needsCredit, setNeedsCredit] = useState(false);
  const { user } = useAuthContext();

  const callAPI = useCallback(async (endpoint: string, body: Record<string, unknown>) => {
    setLoading(true);
    setError(null);
    setNeedsCredit(false);
    try {
      const token = user ? await user.getIdToken() : null;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setNeedsCredit(Boolean(data?.needsCredit || data?.requiresPayment));
        throw new Error(data?.error || 'Something went wrong. Please try again.');
      }
      const data = await res.json();
      setNeedsCredit(Boolean(data?.needsCredit));
      return data;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      setError(msg);
      return null;
    } finally {
      setLoading(false);
    }
  }, [user]);

  const optimize = useCallback((resumeText: string, jobDescription: string) => {
    return callAPI('/api/optimize', { resumeText, jobDescription });
  }, [callAPI]);

  const generateCoverLetter = useCallback((resumeText: string, jobDescription: string, companyName: string, tone: string) => {
    return callAPI('/api/cover-letter', { resumeText, jobDescription, companyName, tone });
  }, [callAPI]);

  const getDidYouKnow = useCallback((jobTitle: string, careerField: string, resumeSnippet?: string) => {
    return callAPI('/api/did-you-know', { jobTitle, careerField, resumeSnippet: resumeSnippet || '' });
  }, [callAPI]);

  const checkScam = useCallback((companyName: string, jobTitle?: string, jobUrl?: string, jobText?: string, useCredit = false) => {
    return callAPI('/api/scam-check', { companyName, jobTitle, jobUrl, jobText, useCredit });
  }, [callAPI]);

  const getBrandPlan = useCallback((input: Record<string, unknown>) => {
    return callAPI('/api/brand-plan', input);
  }, [callAPI]);

  return { loading, error, needsCredit, getBrandPlan, optimize, generateCoverLetter, getDidYouKnow, checkScam };
}
