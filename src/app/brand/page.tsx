'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import CreditOffer from '@/components/payments/CreditOffer';
import { useAI } from '@/hooks/useAI';
import { usePaymentReturn } from '@/hooks/usePaymentReturn';
import { useResumeStore } from '@/hooks/useResumeStore';
import { GOALS, GROUND_RULES, PLATFORMS, STARTER_PLAN, type BrandPlan, type Goal, type Platform } from '@/lib/brand';
import { htmlToText } from '@/lib/html-text';

const CARD = 'rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6';
const FIELD =
  'w-full rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]';
const LABEL = 'mb-1.5 block text-sm font-medium text-[var(--text-secondary)]';

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          // Clipboard blocked. The text is on screen to select.
        }
      }}
      className="shrink-0 rounded-md border border-[var(--border-strong)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--background)]"
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

function Section({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return (
    <section className={CARD}>
      <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
      {intro && <p className="mt-1 text-sm leading-relaxed text-[var(--text-tertiary)]">{intro}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Weeks({ weeks }: { weeks: { title: string; steps: string[] }[] }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {weeks.map((week) => (
        <div key={week.title}>
          <h3 className="mb-2 text-sm font-semibold text-[var(--text-primary)]">{week.title}</h3>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text-secondary)]">
            {week.steps.map((step) => <li key={step}>{step}</li>)}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Plan({ plan }: { plan: BrandPlan }) {
  return (
    <>
      <Section title="What you stand for">
        <p className="text-base leading-relaxed text-[var(--text-primary)]">{plan.positioning}</p>
      </Section>
      <Section title="Your profile" intro="Checked against what you gave us. Change anything that does not sound like you.">
        <div className="flex items-start justify-between gap-4">
          <p className="text-sm font-semibold text-[var(--text-primary)]">{plan.headline}</p>
          <CopyButton value={plan.headline} />
        </div>
        <div className="mt-4 flex items-start justify-between gap-4 border-t border-[var(--border)] pt-4">
          <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--text-secondary)]">{plan.about}</p>
          <CopyButton value={plan.about} />
        </div>
      </Section>
      <Section title="Topics to own" intro="Keep coming back to these, so people connect your name with them.">
        <ul className="space-y-3">
          {plan.topics.map((t) => (
            <li key={t.name} className="text-sm leading-relaxed text-[var(--text-secondary)]">
              <strong className="text-[var(--text-primary)]">{t.name}.</strong> {t.why}
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Your first posts" intro="Fill in the [blanks] with your own stories. That is the part nobody can copy.">
        <ul className="space-y-5">
          {plan.posts.map((p, i) => (
            <li key={i} className="flex items-start justify-between gap-4">
              <div>
                <span className="rounded bg-[var(--accent-light)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent)]">{p.platform}</span>
                <p className="mt-1.5 text-sm font-semibold text-[var(--text-primary)]">{p.hook}</p>
                <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">{p.outline}</p>
              </div>
              <CopyButton value={`${p.hook}\n\n${p.outline}`} />
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Your first four weeks"><Weeks weeks={plan.weeks} /></Section>
      <Section title="If you ever want to do your own thing" intro="Ideas to test small. None of these is a promise of income.">
        <ul className="space-y-4">
          {plan.ownThing.map((o) => (
            <li key={o.offer} className="text-sm leading-relaxed text-[var(--text-secondary)]">
              <strong className="text-[var(--text-primary)]">{o.offer}</strong>
              {o.whoFor && <><br />Who it is for: {o.whoFor}</>}
              {o.firstStep && <><br />First step: {o.firstStep}</>}
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

export default function BrandPage() {
  const resumes = useResumeStore((s) => s.resumes);
  const { loading, error, needsCredit, getBrandPlan } = useAI();
  // Saved resumes exist only in the browser, so wait for it before listing them.
  const [ready, setReady] = useState(false);
  const [resumeId, setResumeId] = useState<string | null>(null);
  const [industry, setIndustry] = useState('');
  const [knownFor, setKnownFor] = useState('');
  const [goal, setGoal] = useState<Goal>('known');
  const [platforms, setPlatforms] = useState<Platform[]>(['LinkedIn']);
  const [plan, setPlan] = useState<BrandPlan | null>(null);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setReady(true), []);

  const choices = ready ? resumes : [];
  const resume = resumeId === '' ? undefined : choices.find((r) => r.id === resumeId) ?? choices[0];
  const canSubmit = industry.trim() !== '' && platforms.length > 0 && (resume !== undefined || knownFor.trim() !== '');

  const draft = { resumeId, industry, knownFor, goal, platforms };
  const paid = usePaymentReturn<typeof draft>('/brand', (d) => {
    setResumeId(d.resumeId);
    setIndustry(d.industry);
    setKnownFor(d.knownFor);
    setGoal(d.goal);
    setPlatforms(d.platforms);
  });

  const makePlan = async (useCredit: boolean) => {
    const result = await getBrandPlan({
      industry, knownFor, goal, platforms, resumeText: resume ? htmlToText(resume.html) : '', useCredit,
    });
    if (result?.plan) setPlan(result.plan);
  };

  return (
    <div className="min-h-screen bg-[var(--background)]">
      <header className="border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-3xl items-center gap-4 px-6 py-4">
          <Link href="/dashboard" className="text-sm text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]">Dashboard</Link>
          <div className="h-5 w-px bg-[var(--border-strong)]" />
          <h1 className="text-lg font-semibold text-[var(--text-primary)]">Build Your Name</h1>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-6 py-8">
        <div>
          <p className="font-[family-name:var(--font-display)] text-2xl leading-snug text-[var(--text-primary)]">
            A resume helps you ask for work. A name helps work find you.
          </p>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            You already know things people in your industry want to learn. Share them and you become someone people look for, whether you want a better job or your own business one day.
          </p>
        </div>

        <form onSubmit={(e: FormEvent) => { e.preventDefault(); makePlan(false); }} className={`${CARD} space-y-5`}>
          <div>
            <label htmlFor="industry" className={LABEL}>Your industry, or the one you want to be in</label>
            <input id="industry" className={FIELD} value={industry} maxLength={150} onChange={(e) => setIndustry(e.target.value)} placeholder="e.g., Nursing, HVAC, marketing" />
          </div>
          <div>
            <label htmlFor="resume" className={LABEL}>Use my experience from</label>
            <select id="resume" className={FIELD} value={resume?.id ?? ''} onChange={(e) => setResumeId(e.target.value)}>
              {choices.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
              <option value="">No resume, I will describe it below</option>
            </select>
          </div>
          <div>
            <label htmlFor="known-for" className={LABEL}>
              What do you want to be known for? {resume && <span className="text-xs font-normal text-[var(--text-muted)]">(optional)</span>}
            </label>
            <textarea id="known-for" rows={2} className={FIELD} value={knownFor} maxLength={300} onChange={(e) => setKnownFor(e.target.value)} placeholder="e.g., I train new nurses and want to make the first year less scary" />
          </div>
          <div>
            <label htmlFor="goal" className={LABEL}>My goal</label>
            <select id="goal" className={FIELD} value={goal} onChange={(e) => setGoal(e.target.value as Goal)}>
              {(Object.keys(GOALS) as Goal[]).map((g) => <option key={g} value={g}>{GOALS[g]}</option>)}
            </select>
          </div>
          <fieldset>
            <legend className={LABEL}>Where do you want to show up? One is plenty to start.</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {PLATFORMS.map((p) => (
                <label key={p} className="flex cursor-pointer items-center gap-2 text-sm text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    className="accent-[var(--accent)]"
                    checked={platforms.includes(p)}
                    onChange={() => setPlatforms((all) => (all.includes(p) ? all.filter((x) => x !== p) : [...all, p]))}
                  />
                  {p}
                </label>
              ))}
            </div>
          </fieldset>
          <button
            type="submit"
            disabled={!canSubmit || loading}
            className="w-full rounded-lg bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:bg-[var(--border-strong)] disabled:text-[var(--text-tertiary)]"
          >
            {loading ? 'Making your plan...' : 'Make my plan'}
          </button>
          <p className="text-xs text-[var(--text-muted)]">You get free plans every day. After that, a plan uses 1 fix.</p>
          {paid && <p role="status" className="text-sm font-semibold text-[var(--accent)]">Payment received. Your fixes can take a moment to show up.</p>}
          {error && !needsCredit && (
            <p role="alert" className="rounded-md bg-[var(--danger-light)] p-3 text-sm text-[var(--danger)]">
              {error} The starter plan below works in the meantime.
            </p>
          )}
        </form>

        {needsCredit && (
          <CreditOffer
            message="Your free plans are used up for today."
            buys="a personal plan"
            page="/brand"
            draft={draft}
            onUse={() => makePlan(true)}
          />
        )}

        {plan ? (
          <Plan plan={plan} />
        ) : (
          <Section title="Starter plan" intro="Works in any industry. Fill in the form to get one made for yours.">
            <Weeks weeks={STARTER_PLAN} />
          </Section>
        )}

        <Section title="Protect yourself while you grow">
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text-secondary)]">
            {GROUND_RULES.map((rule) => <li key={rule}>{rule}</li>)}
          </ul>
        </Section>
      </main>
    </div>
  );
}
