import { describe, expect, it } from 'vitest';
import { calculateATSScore } from '@/lib/ats-scorer';
import { GOOD } from './fixtures/resume';

const JOB = `Store Manager
Requirements:
Excel and cash handling. Forklift training.
Nice to have:
Salesforce`;
const score = (html = GOOD, job = JOB) => calculateATSScore(html, '', job);

describe('resume score', () => {
  it('every category adds up from its checks, and the maximum is 100', () => {
    const r = score();
    let max = 0;
    for (const c of Object.values(r.breakdown)) {
      expect(c.checks.reduce((n, x) => n + x.earned, 0)).toBeCloseTo(c.score, 0);
      max += c.maxScore;
      for (const x of c.checks) {
        expect(x.evidence.length).toBeGreaterThan(5);
        expect(x.earned).toBeLessThanOrEqual(x.possible + 0.01);
      }
    }
    expect(max).toBeCloseTo(100, 0);
  });
  it('finds what is there and what is not', () => {
    const r = score();
    expect(r.matchedKeywords).toEqual(['cash handling', 'excel']);
    expect(r.missingKeywords).toEqual(['forklift', 'salesforce']);
  });
  it('does not give free points when a post names no skills', () => {
    const r = score(GOOD, 'Join our friendly crew. Great people wanted.');
    expect(r.breakdown.keywordMatch.maxScore).toBe(0);
    expect(r.notes[0]).toMatch(/did not recognize/);
  });
  it('scores an empty resume near zero', () => expect(score('<p></p>').totalScore).toBeLessThan(10));
  it('adding a skill raises the score, and stuffing it twice changes nothing more', () => {
    const once = GOOD.replace('<li>Excel</li>', '<li>Excel</li><li>Forklift</li>');
    const twice = once.replace('<li>Forklift</li>', '<li>Forklift</li><li>Forklift</li>');
    expect(score(once).totalScore).toBeGreaterThan(score().totalScore);
    expect(score(twice).totalScore).toBe(score(once).totalScore);
  });
  it('never tells people to add skills or numbers they do not have', () => {
    const text = JSON.stringify(score().suggestions);
    expect(text).toMatch(/If you have not, leave them out/);
    expect(text).not.toMatch(/—/);
  });
});

it('reads job bullets that sit under job title headings', () => {
  const html = '<h2>Experience</h2><h3>Clerk - Academic Books</h3><ul><li>Used Excel and did cash handling for the shop</li></ul><h2>Skills</h2><p>Excel</p>';
  const check = calculateATSScore(html, '', JOB).breakdown.experienceRelevance.checks[0];
  expect(check.evidence).toMatch(/^2 of 4/);
});
