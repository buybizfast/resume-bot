import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GOOD, RESUME } from './fixtures/resume';
import { htmlToText } from '@/lib/html-text';

const ai = vi.hoisted(() => ({ answers: [] as string[], prompts: [] as string[], searchCaps: [] as number[], searchResults: [] as { title: string; url: string }[] }));
const auth = vi.hoisted(() => ({ deduct: vi.fn(), credit: { canFix: true, fixType: 'paid' } }));

vi.mock('@/lib/ai', async (original) => {
  const real = await original<typeof import('@/lib/ai')>();
  const answer = (prompt: string) => {
    ai.prompts.push(prompt);
    const text = ai.answers.shift();
    if (text === undefined) throw new real.AIError('down');
    return { text, searchResults: ai.searchResults, searchesOk: ai.searchResults.length * 2, searchesFailed: 0, costUsd: 0.01 };
  };
  return {
    ...real,
    isAIConfigured: () => true,
    generateText: async (p: string) => answer(p),
    generateWithWebSearch: async (p: string, o: { maxSearches: number }) => {
      ai.searchCaps.push(o.maxSearches);
      return answer(p);
    },
  };
});
vi.mock('@/lib/auth-helpers', async (original) => {
  const real = await original<typeof import('@/lib/auth-helpers')>();
  return {
    ...real,
    verifyAuth: async (r: NextRequest) => {
      if (r.headers.get('authorization') !== 'Bearer good') throw new real.AuthError('Invalid or expired token', 401);
      return { uid: 'u1', email: '' };
    },
    requireCredits: async () => auth.credit,
    deductCredit: auth.deduct,
  };
});

const { resetMemoryLimits } = await import('@/lib/limits');
const fix = (await import('@/app/api/fix-resume/route')).POST;
const letter = (await import('@/app/api/cover-letter/route')).POST;
const scam = (await import('@/app/api/scam-check/route')).POST;
const brand = (await import('@/app/api/brand-plan/route')).POST;
const extract = (await import('@/app/api/extract-url/route')).POST;

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new NextRequest('http://localhost/api', { method: 'POST', body: JSON.stringify(body), headers: { 'x-real-ip': '8.8.8.8', ...headers } });
const signedIn = { authorization: 'Bearer good' };
const reply = (html: string) => `REVISED_HTML_START\n${html}\nREVISED_HTML_END\nCHANGES_START\n- Clearer\nCHANGES_END`;
// The original resume as the editor would hold it.
const ORIGINAL = RESUME.split('\n').map((l) => `<p>${l}</p>`).join('');
const fixBody = { resumeHTML: ORIGINAL, jobDescription: 'Store Manager. Excel and Salesforce.', suggestions: ['Be clearer'] };
const INVENTED = GOOD.replace('20%', '45%');

beforeEach(() => {
  resetMemoryLimits();
  ai.answers = [];
  ai.prompts = [];
  ai.searchCaps = [];
  ai.searchResults = [];
  auth.deduct.mockReset();
  auth.credit = { canFix: true, fixType: 'paid' };
  delete process.env.AI_FREE_DAILY_BUDGET_USD;
});

describe('fix-resume', () => {
  it('returns an honest rewrite, charges once and lists skills it did not add', async () => {
    ai.answers = [reply(GOOD)];
    const res = await fix(post(fixBody, signedIn));
    expect(res.status).toBe(200);
    expect((await res.json()).notAdded).toEqual(['salesforce']);
    expect(auth.deduct).toHaveBeenCalledTimes(1);
  });
  it('sends an invented number back once, then accepts the corrected version', async () => {
    ai.answers = [reply(INVENTED), reply(GOOD)];
    const res = await fix(post(fixBody, signedIn));
    expect(res.status).toBe(200);
    expect(ai.prompts[1]).toContain('45%');
    expect(htmlToText((await res.json()).revisedHTML)).not.toContain('45%');
  });
  it('refuses and does not charge if the AI keeps inventing', async () => {
    ai.answers = [reply(INVENTED), reply(INVENTED)];
    const res = await fix(post(fixBody, signedIn));
    expect(res.status).toBe(422);
    expect(JSON.stringify(await res.json())).not.toContain('45%');
    expect(auth.deduct).not.toHaveBeenCalled();
  });
  it('removes scripts from what the AI returns', async () => {
    ai.answers = [reply(`${GOOD}<img src=x onerror=alert(1)><script>alert(1)</script>`)];
    expect((await (await fix(post(fixBody, signedIn))).json()).revisedHTML).not.toMatch(/script|onerror|<img/);
  });
  it('a bad sign-in is an error, not a free fix', async () => {
    expect((await fix(post(fixBody, { authorization: 'Bearer bad' }))).status).toBe(401);
    expect(ai.prompts).toHaveLength(0);
  });
  it('gives a visitor one free fix', async () => {
    ai.answers = [reply(GOOD), reply(GOOD)];
    expect((await fix(post(fixBody))).status).toBe(200);
    expect((await fix(post(fixBody))).status).toBe(429);
  });
  it('asks for payment with no credits left', async () => {
    auth.credit = { canFix: false, fixType: 'none' };
    expect((await fix(post(fixBody, signedIn))).status).toBe(402);
    expect(ai.prompts).toHaveLength(0);
  });
  it('lets one person run only one paid request at a time', async () => {
    ai.answers = [reply(GOOD), reply(GOOD)];
    const codes = (await Promise.all([fix(post(fixBody, signedIn)), fix(post(fixBody, signedIn))])).map((r) => r.status);
    expect(codes.sort()).toEqual([200, 429]);
  });
  it('rejects oversized input before any AI call', async () => {
    const big = { ...fixBody, resumeHTML: `<p>${'word '.repeat(10_000)}</p>` };
    expect((await fix(post(big, signedIn))).status).toBe(400);
    expect((await fix(post({ ...fixBody, junk: 'x'.repeat(700_000) }, signedIn))).status).toBe(413);
    expect(ai.prompts).toHaveLength(0);
  });
});

describe('cover-letter', () => {
  const body = { resumeText: RESUME, jobDescription: 'Harbor Foods needs a manager who knows Salesforce.', companyName: 'Harbor Foods', tone: 'professional' };
  it('needs sign-in', async () => expect((await letter(post(body))).status).toBe(401));
  it('refuses a letter that claims a skill from the job post', async () => {
    const bad = `Dear Hiring Manager,\n\n${'I have used Salesforce every day for my customers at Corner Market. '.repeat(3)}\n\nDana Reyes`;
    ai.answers = [bad, bad];
    expect((await letter(post(body, signedIn))).status).toBe(422);
    expect(auth.deduct).not.toHaveBeenCalled();
  });
});

describe('scam-check', () => {
  const body = { companyName: 'Acme', jobText: 'You must pay a $75 registration fee before you start this warehouse job on Monday.' };
  it('caps searches at 5 and still answers when the AI is down', async () => {
    const data = await (await scam(post(body))).json();
    expect(ai.searchCaps).toEqual([5]);
    expect(data.verdict).toBe('high_risk');
    expect(data.research.status).toBe('unavailable');
  });
  it('stops researching after the daily limit but keeps checking the text', async () => {
    for (let i = 0; i < 2; i++) {
      ai.answers = ['x', 'x'];
      await scam(post(body));
    }
    ai.searchCaps = [];
    const res = await scam(post(body));
    expect(res.status).toBe(200);
    expect(ai.searchCaps).toEqual([]);
  });
  it('asks before using a credit, and only when the free checks are gone', async () => {
    await scam(post({ ...body, useCredit: true }, signedIn));
    expect(auth.deduct).not.toHaveBeenCalled(); // a free one was left
    process.env.AI_FREE_DAILY_BUDGET_USD = '0.1';
    expect((await (await scam(post(body, signedIn))).json()).needsCredit).toBe(true);
    expect(auth.deduct).not.toHaveBeenCalled(); // nobody said yes
    ai.answers = ['RESEARCH_START\n{"official_domain":null,"summary":"Nothing found.","findings":[]}\nRESEARCH_END', 'x'];
    ai.searchResults = [{ title: 'Other', url: 'https://example.com/' }];
    const res = await scam(post({ ...body, useCredit: true }, signedIn));
    expect(res.status).toBe(200);
    expect((await res.json()).research.status).toBe('done');
    expect(auth.deduct).toHaveBeenCalledTimes(1);
  });
  it('keeps the credit when research fails, and needs sign-in and a credit', async () => {
    process.env.AI_FREE_DAILY_BUDGET_USD = '0.1';
    const paid = { ...body, useCredit: true };
    expect((await scam(post(paid, signedIn))).status).toBe(503);
    expect((await scam(post(paid))).status).toBe(401);
    auth.credit = { canFix: false, fixType: 'none' };
    expect((await scam(post(paid, signedIn))).status).toBe(402);
    expect(auth.deduct).not.toHaveBeenCalled();
  });
  it('stops free AI work when the daily budget is used up', async () => {
    process.env.AI_FREE_DAILY_BUDGET_USD = '0.1';
    await scam(post(body));
    expect(ai.searchCaps).toEqual([]);
  });
});

describe('brand-plan', () => {
  const plan = {
    positioning: 'I help new store workers feel calm on a busy floor.',
    headline: 'Shift Supervisor who trains new cashiers',
    about: 'I open and close the store at Corner Market and train new cashiers. I like keeping things organized.',
    topics: [{ name: 'Training', why: 'You do it.' }],
    posts: ['a', 'b', 'c'].map((x) => ({ platform: 'LinkedIn', hook: `What new cashiers worry about ${x}`, outline: 'Tell [your story].' })),
    weeks: [{ title: 'Week 1: Start', steps: ['Post once'] }],
    own_thing: [{ offer: 'Cashier training', who_for: 'Small shops', first_step: 'Ask one owner' }],
  };
  const wrap = (p: unknown) => `PLAN_START\n${JSON.stringify(p)}\nPLAN_END`;
  const body = { industry: 'Retail', goal: 'known', platforms: ['LinkedIn'], resumeText: RESUME };
  it('returns a plan based on real experience', async () => {
    ai.answers = [wrap(plan)];
    const res = await brand(post(body));
    expect(res.status).toBe(200);
    expect((await res.json()).plan.posts).toHaveLength(3);
  });
  it('cuts a made-up sentence or post and keeps the rest', async () => {
    const about = `${plan.about} At Book Nook I helped customers find books and ran the register, and I worked on the spring inventory with my coworkers. I also cut checkout wait times by changing the lane schedule.`;
    ai.answers = [wrap({ ...plan, about: `${about} I also have 15 years of experience.`, posts: [...plan.posts, { platform: 'LinkedIn', hook: 'How I trained 900 cashiers', outline: 'x' }] })];
    const res = await brand(post(body));
    expect(res.status).toBe(200);
    const { plan: result } = await res.json();
    expect(result.about).toBe(about);
    expect(JSON.stringify(result)).not.toMatch(/900|15 years/);
    expect(result.posts).toHaveLength(3);
  });
  it('costs a credit after two free plans, only if they say yes', async () => {
    ai.answers = [wrap(plan), wrap(plan), wrap(plan)];
    for (let i = 0; i < 2; i++) expect((await brand(post({ ...body, useCredit: true }, signedIn))).status).toBe(200);
    expect(auth.deduct).not.toHaveBeenCalled();
    const asked = await brand(post(body, signedIn));
    expect([asked.status, (await asked.json()).needsCredit]).toEqual([429, true]);
    expect((await brand(post({ ...body, useCredit: true }))).status).toBe(401);
    expect((await brand(post({ ...body, useCredit: true }, signedIn))).status).toBe(200);
    expect(auth.deduct).toHaveBeenCalledTimes(1);
  });
  it('gives the free plan back when ours fails, and never charges for a failure', async () => {
    for (let i = 0; i < 3; i++) expect((await brand(post(body, signedIn))).status).toBe(503);
    process.env.AI_FREE_DAILY_BUDGET_USD = '0.001';
    expect((await brand(post({ ...body, useCredit: true }, signedIn))).status).toBe(503);
    expect(auth.deduct).not.toHaveBeenCalled();
  });
  it('refuses made-up experience in the profile', async () => {
    const fake = wrap({ ...plan, about: 'I have 15 years of experience and was a director at Walmart.' });
    ai.answers = [fake, fake];
    expect((await brand(post(body))).status).toBe(422);
  });
});

describe('extract-url', () => {
  it.each(['http://localhost/x', 'http://127.0.0.1/', 'http://169.254.169.254/latest/meta-data', 'http://[::1]/', 'http://10.0.0.5/',
    'http://2130706433/', 'file:///etc/passwd', 'https://example.com:8080/', 'http://metadata.google.internal/', 'https://u:p@example.com/'])('refuses %s', async (url) => {
    expect((await extract(post({ url }))).status).toBe(400);
  });
});

it('export-docx returns a real Word file', async () => {
  const { POST } = await import('@/app/api/export-docx/route');
  const res = await POST(post({ html: '<h1>Dana</h1><p>Hello</p>' }));
  expect(res.status).toBe(200);
  expect(Buffer.from(await res.arrayBuffer()).subarray(0, 2).toString()).toBe('PK');
});
