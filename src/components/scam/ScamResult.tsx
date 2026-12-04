import type { ScamAssessment, Verdict } from '@/lib/scam/verdict';
import type { Severity } from '@/lib/scam/signals';

const VERDICT_STYLE: Record<Verdict, { badge: string; bar: string }> = {
  high_risk: { badge: 'bg-[var(--danger-light)] text-[var(--danger)] border-[var(--danger)]', bar: 'bg-[var(--danger)]' },
  caution: { badge: 'bg-[var(--gold-light)] text-[var(--gold)] border-[var(--gold)]', bar: 'bg-[var(--gold)]' },
  low_risk: { badge: 'bg-[var(--accent-light)] text-[var(--accent)] border-[var(--accent)]', bar: 'bg-[var(--accent)]' },
  could_not_verify: { badge: 'bg-[var(--background)] text-[var(--text-secondary)] border-[var(--border-strong)]', bar: 'bg-[var(--border-strong)]' },
};

const SEVERITY: Record<Severity, { label: string; style: string }> = {
  critical: { label: 'Serious', style: 'bg-[var(--danger)] text-white' },
  high: { label: 'Strong', style: 'bg-[var(--danger-light)] text-[var(--danger)]' },
  medium: { label: 'Medium', style: 'bg-[var(--gold-light)] text-[var(--gold)]' },
  low: { label: 'Minor', style: 'bg-[var(--background)] text-[var(--text-tertiary)]' },
};

const IDENTITY = {
  verified: 'We found independent proof that this company exists.',
  partial: 'We found some signs of this company, but not enough to confirm it.',
  not_found: 'We could not find proof that this company exists.',
};

const CARD = 'rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6';

function SourceLink({ url, title }: { url: string; title: string }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="break-words text-xs text-[var(--accent)] underline hover:text-[var(--accent-hover)]">
      {title || url}
    </a>
  );
}

export default function ScamResult({ result }: { result: ScamAssessment }) {
  const { verdict, headline, explanation, riskScore, signals, unverified, research } = result;
  const style = VERDICT_STYLE[verdict];

  return (
    <div className="space-y-6" aria-live="polite">
      <section className={CARD}>
        <div className="flex flex-wrap items-center gap-3">
          <span className={`inline-flex items-center rounded-full border px-4 py-1.5 text-sm font-bold ${style.badge}`}>{headline}</span>
          {riskScore !== null && <span className="text-sm text-[var(--text-tertiary)]">{riskScore} of 100 risk points</span>}
        </div>
        {riskScore !== null && (
          <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-[var(--border)]">
            <div className={`h-full rounded-full ${style.bar}`} style={{ width: `${riskScore}%` }} />
          </div>
        )}
        <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)]">{explanation}</p>
      </section>

      {unverified.length > 0 && (
        <section className={CARD}>
          <h2 className="mb-3 text-base font-semibold text-[var(--text-primary)]">What we could not confirm</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text-secondary)]">
            {unverified.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>
      )}

      <section className={CARD}>
        <h2 className="mb-4 text-base font-semibold text-[var(--text-primary)]">Warning signs</h2>
        {signals.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">None found. That alone does not mean the job is safe.</p>
        ) : (
          <ul className="space-y-5">
            {signals.map((s) => (
              <li key={s.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${SEVERITY[s.severity].style}`}>{SEVERITY[s.severity].label}</span>
                  <span className="text-sm font-semibold text-[var(--text-primary)]">{s.title}</span>
                  <span className="text-xs text-[var(--text-muted)]">+{s.points} points</span>
                </div>
                <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">{s.why}</p>
                <p className="mt-1.5 break-words border-l-2 border-[var(--border-strong)] pl-3 text-xs leading-relaxed text-[var(--text-tertiary)]">
                  {s.from === 'posting' ? `In the posting: "${s.evidence}"` : s.evidence}{' '}
                  {s.sourceUrl && <SourceLink url={s.sourceUrl} title="Source" />}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={CARD}>
        <h2 className="mb-3 text-base font-semibold text-[var(--text-primary)]">What we found online</h2>
        {research.status !== 'done' ? (
          <p className="text-sm text-[var(--text-secondary)]">{research.reason}</p>
        ) : (
          <>
            <p className="text-sm font-medium text-[var(--text-primary)]">{IDENTITY[research.identity]}</p>
            {research.officialDomain && (
              <p className="mt-1 text-sm text-[var(--text-secondary)]">Website we found: <span className="font-medium">{research.officialDomain}</span></p>
            )}
            {research.summary && <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{research.summary}</p>}
            {research.findings.length > 0 && (
              <div className="mt-4 border-t border-[var(--border)] pt-4">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">Sources</h3>
                <ul className="space-y-2.5">
                  {research.findings.map((f, i) => (
                    <li key={i} className="text-sm leading-relaxed text-[var(--text-secondary)]">
                      {f.summary}<br /><SourceLink url={f.source.url} title={f.source.title} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </section>

      <p className="text-xs leading-relaxed text-[var(--text-muted)]">
        This is automated help, not a guarantee, and it can be wrong about a company. Lost money or shared your ID? Report it at{' '}
        <SourceLink url="https://reportfraud.ftc.gov" title="reportfraud.ftc.gov" /> and call your bank.
      </p>
    </div>
  );
}
