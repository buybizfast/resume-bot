import { expect, it } from 'vitest';
import { newLabel, oldLabel, scoreRows, summary } from './score-table';

// Run with: npm run scam:report
it('prints the before/after table', () => {
  const rows = scoreRows();
  const lines = rows.map((r) =>
    `${r.set.padEnd(8)} ${r.kind.padEnd(6)} ${r.id.padEnd(22)} ${String(r.before).padStart(3)} ${oldLabel(r.before).padEnd(7)} -> ${String(r.after).padStart(3)} ${newLabel(r.after).padEnd(8)} ${r.signals}`);
  console.log(lines.join('\n'));
  for (const set of ['tuning', 'holdout', 'unseen']) console.log(set, JSON.stringify(summary(rows.filter((r) => r.set === set)), null, 1));
  expect(rows.length).toBeGreaterThan(0);
});
