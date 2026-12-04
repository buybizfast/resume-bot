// Prints before/after scam scores: npm run scam:report
import { JOB_POSTS } from './fixtures/job-posts';
import { legacyAnalyzeJobText } from './fixtures/legacy-scam-score';
import { findPostingSignals } from '@/lib/scam/signals';
import { scoreSignals, HIGH_RISK_AT, CAUTION_AT } from '@/lib/scam/verdict';

export const oldLabel = (n: number) => (n < 35 ? 'low' : n < 65 ? 'medium' : 'high');
export const newLabel = (n: number) => (n < CAUTION_AT ? 'low' : n < HIGH_RISK_AT ? 'caution' : 'high');

export interface Row { id: string; kind: string; set: string; before: number; after: number; signals: string }

export function scoreRows(): Row[] {
  return JOB_POSTS.map((p) => {
    const signals = findPostingSignals(p.text);
    return { id: p.id, kind: p.kind, set: p.set, before: legacyAnalyzeJobText(p.text).riskScore, after: scoreSignals(signals), signals: signals.map((s) => s.id).join(', ') };
  });
}

export function summary(rows: Row[]) {
  const scam = rows.filter((r) => r.kind === 'scam');
  const legit = rows.filter((r) => r.kind === 'legit');
  const n = (list: Row[], f: (r: Row) => boolean) => `${list.filter(f).length}/${list.length}`;
  return {
    'scams flagged (not low)': { before: n(scam, (r) => r.before >= 35), after: n(scam, (r) => r.after >= CAUTION_AT) },
    'scams rated high risk': { before: n(scam, (r) => r.before >= 65), after: n(scam, (r) => r.after >= HIGH_RISK_AT) },
    'real jobs wrongly flagged': { before: n(legit, (r) => r.before >= 35), after: n(legit, (r) => r.after >= CAUTION_AT) },
  };
}
