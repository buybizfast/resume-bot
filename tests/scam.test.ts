import { describe, expect, it } from 'vitest';
import { JOB_POSTS } from './fixtures/job-posts';
import { findPostingSignals } from '@/lib/scam/signals';
import { NO_REVIEW, parseReview, type PostingReview } from '@/lib/scam/posting-review';
import { parseResearch, trustResearch, unavailableResearch, type Source } from '@/lib/scam/research';
import { assessJob, CAUTION_AT, scoreSignals } from '@/lib/scam/verdict';

const SOURCES: Source[] = [
  { title: 'Acme', url: 'https://www.acme-tools.com/about' },
  { title: 'Acme on LinkedIn', url: 'https://www.linkedin.com/company/acme-tools' },
  { title: 'Forum', url: 'https://forum.example.org/t/1' },
];
const answer = (findings: unknown[], official: string | null = 'acme-tools.com') =>
  `RESEARCH_START\n${JSON.stringify({ official_domain: official, summary: 'Found it.', findings })}\nRESEARCH_END`;
const REAL = [
  { type: 'official_site', summary: 'Their site.', url: 'https://www.acme-tools.com/about' },
  { type: 'linkedin_page', summary: 'Their page.', url: 'https://www.linkedin.com/company/acme-tools/' },
];
const verified = parseResearch(answer(REAL), SOURCES);
const reviewed: PostingReview = { done: true, signals: [] };
const LEGIT = JOB_POSTS.find((p) => p.id === 'sales-rep')!.text;
const SCAM = JOB_POSTS.find((p) => p.id === 'registration-fee')!.text;

describe('posting rules', () => {
  it.each(JOB_POSTS.filter((p) => p.kind === 'legit'))('does not flag real job $id', ({ text }) => {
    expect(scoreSignals(findPostingSignals(text))).toBeLessThan(CAUTION_AT);
  });
  it.each(JOB_POSTS.filter((p) => p.kind === 'scam' && p.set !== 'unseen'))('flags scam $id', ({ text }) => {
    expect(scoreSignals(findPostingSignals(text))).toBeGreaterThanOrEqual(CAUTION_AT);
  });
  it('ignores ordinary words', () => {
    expect(findPostingSignals('Great pay, deposit and fee handling, urgent care, apply ASAP. We pay weekly.')).toEqual([]);
  });
  it('tells a promise not to charge from a demand', () => {
    expect(findPostingSignals('You will never pay a registration fee of any kind.')).toEqual([]);
    expect(findPostingSignals('You will not start until you send the $40 registration fee.').length).toBe(1);
    expect(findPostingSignals('This is not a scam, just send the $40 registration fee.').map((s) => s.id)).toContain('pay-to-work');
  });
});

describe('web research', () => {
  it('drops findings whose link the search never returned', () => {
    const r = parseResearch(answer([...REAL, { type: 'news', summary: 'Made up.', url: 'https://news.example.com/fake' }]), SOURCES);
    expect(r.findings).toHaveLength(2);
  });
  it('drops an official site the search never returned', () => {
    expect(parseResearch(answer(REAL, 'acme.com'), SOURCES).officialDomain).toBeNull();
  });
  it('does not accept the company website alone as proof', () => {
    expect(parseResearch(answer([REAL[0]]), SOURCES).identity).toBe('partial');
  });
  it('treats an unreadable answer as no research', () => {
    expect(parseResearch('The company is great!', SOURCES).status).toBe('unavailable');
  });
});

describe('AI reading of the posting', () => {
  it('keeps real quotes and drops invented ones or unknown flags', () => {
    const r = parseReview(
      `REVIEW_START {"flags":[{"id":"reshipping","quote":"Boxes come to you"},{"id":"pay-to-work","quote":"send us $500 now"},{"id":"nope","quote":"Boxes come to you"}]} REVIEW_END`,
      'Boxes come to you, then you ship them.'
    );
    expect(r.signals.map((s) => s.id)).toEqual(['reshipping']);
  });
});

describe('verdict', () => {
  const run = (jobText: string, research = verified, review = reviewed, jobUrl?: string) => assessJob({ jobText, research, review, jobUrl });

  it('low risk needs a clean posting, an AI read and independent proof', () => {
    expect(run(LEGIT).verdict).toBe('low_risk');
    expect(run(LEGIT, verified, NO_REVIEW).verdict).toBe('could_not_verify');
    expect(run(LEGIT, unavailableResearch('off')).verdict).toBe('could_not_verify');
    expect(run('').verdict).toBe('could_not_verify');
  });
  it('hides the number when it could not verify', () => expect(run('').riskScore).toBeNull());
  it('a real company name never rescues a scam posting', () => expect(run(SCAM).verdict).toBe('high_risk'));
  it('research raises the verdict', () => {
    const reported = parseResearch(answer([...REAL, { type: 'scam_report', summary: 'Fake jobs.', url: 'https://forum.example.org/t/1' }]), SOURCES);
    expect(run(LEGIT, reported).verdict).toBe('caution');
  });
  it('flags a look-alike address', () => {
    expect(run(`${LEGIT} Write to jobs@acme-tools-careers.com`).signals.map((s) => s.id)).toContain('lookalike-domain');
    expect(run(`${LEGIT} Write to jobs@mail.acme-tools.com`).verdict).toBe('low_risk');
  });
  it('finding nothing online is never low risk', () => {
    expect(run(LEGIT, parseResearch(answer([], null), SOURCES)).verdict).toBe('could_not_verify');
  });
});

describe('broken searches', () => {
  const nothing = parseResearch(answer([], null), SOURCES);
  it('never says "no trace" when the searches broke or barely ran', () => {
    expect(trustResearch(nothing, 3, 1).status).toBe('unavailable');
    expect(trustResearch(nothing, 1, 0).status).toBe('unavailable');
    expect(trustResearch(nothing, 3, 0).identity).toBe('not_found');
  });
  it('keeps real findings even if one search broke', () => {
    expect(trustResearch(verified, 2, 1)).toBe(verified);
  });
});
