import { describe, expect, it } from 'vitest';
import { checkLetter, checkResume } from '@/lib/truth-guard';
import { GOOD, RESUME } from './fixtures/resume';

const kinds = (html: string) => checkResume(html, RESUME).map((p) => p.kind);
const swap = (a: string, b: string) => {
  expect(GOOD).toContain(a);
  return GOOD.replace(a, b);
};

describe('checkResume', () => {
  it('passes an honest rewrite', () => expect(checkResume(GOOD, RESUME)).toEqual([]));
  it('catches a changed number', () => expect(kinds(swap('20%', '35%'))).toContain('number'));
  it('catches an added number', () => expect(kinds(swap('find books and', 'find books, serving 200 a day, and'))).toContain('number'));
  it('catches a spelled-out number', () => expect(kinds(swap('train new cashiers</li>', 'train twelve new cashiers</li>'))).toContain('number'));
  it('catches a plain number turned into a percentage', () => expect(kinds(swap('with four coworkers', 'and improved accuracy by 4%'))).toContain('number'));
  it('catches an added skill', () => expect(kinds(swap('<li>Excel</li>', '<li>Excel</li><li>Salesforce</li>'))).toContain('skill'));
  it('catches an added skill that is not in our dictionary', () => expect(kinds(swap('<li>Excel</li>', '<li>Excel</li><li>Beekeeping</li>'))).toContain('skill'));
  it('catches an invented employer', () =>
    expect(kinds(swap('<h3>Cashier - Book Nook</h3>', '<h3>Store Manager - Target</h3><p>Jan 2016 - May 2018</p><h3>Cashier - Book Nook</h3>'))).toContain('job-line'));
  it('catches an inflated title', () => expect(kinds(swap('<h3>Cashier - Book', '<h3>Senior Cashier - Book'))).toContain('job-line'));
  it('catches titles swapped between jobs', () => expect(kinds(swap('<h3>Cashier - Book Nook', '<h3>Shift Supervisor - Book Nook'))).toContain('job-line'));
  it('catches changed dates', () => expect(kinds(swap('Jun 2018 - Feb 2021', 'Jun 2017 - Feb 2021')).length).toBeGreaterThan(0));
  it('catches a new month with a real year', () => expect(kinds(swap('Jun 2018', 'Jan 2018'))).toContain('number'));
  it('catches an invented certification', () => expect(kinds(swap('Comfortable with', 'Certified in'))).toContain('claim'));
  it('catches an invented award', () => expect(kinds(swap('Comfortable with', 'Award-winning user of'))).toContain('claim'));
  it('catches an invented result', () => expect(kinds(swap('operated the register', 'doubled sales'))).toContain('claim'));
  it('catches a made-up LinkedIn link', () => expect(kinds(swap('linkedin.com/in/danareyes', 'linkedin.com/in/dana-reyes-pro')).length).toBeGreaterThan(0));
  it('catches a dropped job', () => expect(kinds(GOOD.replace(/<h3>Cashier[\s\S]*?<\/ul>/, ''))).toContain('missing'));
  it('catches dropped contact details', () => expect(kinds(swap('(309) 555-0142 | ', ''))).toContain('missing'));
});

describe('checkLetter', () => {
  const JOB = 'Harbor Foods is hiring a Store Manager. You will manage a team of 25 and use Salesforce. Harbor Foods opened 12 stores last year.';
  const ok = `Dear Hiring Manager,

Opening 12 stores in a year means Harbor Foods needs people who can keep a busy floor calm. At Corner Market I cut checkout wait times by 20% by changing the lane schedule, and I train new cashiers.

I would love to bring that to the Store Manager role at Harbor Foods.

Sincerely,
Dana Reyes`;
  it('passes an honest letter', () => expect(checkLetter(ok, RESUME, JOB)).toEqual([]));
  it('catches a job requirement claimed as experience', () =>
    expect(checkLetter(`${ok}\nI have used Salesforce every day.`, RESUME, JOB).map((p) => p.found)).toContain('salesforce'));
  it('catches the employer\'s number claimed as yours', () =>
    expect(checkLetter(`${ok}\nI managed a team of 25 people.`, RESUME, JOB).map((p) => p.found)).toContain('25'));
  it('catches invented years of experience', () =>
    expect(checkLetter(`${ok}\nI bring 10 years of retail experience.`, RESUME, JOB).length).toBeGreaterThan(0));
  it('catches claiming to have worked at the new employer', () =>
    expect(checkLetter(`${ok}\nI worked at Harbor Foods before.`, RESUME, JOB).length).toBeGreaterThan(0));
  it('catches an invented employer', () =>
    expect(checkLetter(`${ok}\nBefore that I worked at Walmart.`, RESUME, JOB).map((p) => p.found)).toContain('Walmart'));
});
