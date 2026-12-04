import { describe, expect, it } from 'vitest';
import { extractKeywords, findSkills, mentionsSkill } from '@/lib/keyword-extractor';

describe('findSkills', () => {
  it('matches a skill at the end of a sentence', () => {
    expect(findSkills('You know Python. You also know SQL.')).toEqual(['python', 'sql']);
  });
  it('ignores everyday words that are also tool names', () => {
    expect(findSkills('Go to our site, send your CV next week, rest easy and express interest. Work in a safe place with less stress.')).toEqual([]);
    expect(findSkills('RN needed. Give 5 ml doses and keep the spring schedule.')).toEqual([]);
  });
  it('counts Go as a language next to other tech', () => {
    expect(findSkills('Experience with Python, Go, and PostgreSQL.')).toEqual(['go', 'postgresql', 'python']);
  });
  it('does not double count longer names', () => {
    expect(findSkills('SQL Server and social media marketing')).toEqual(['social media marketing', 'sql server']);
  });
  it('knows work outside tech', () => {
    expect(findSkills('Forklift experience, cash handling and patient care')).toEqual(['cash handling', 'forklift', 'patient care']);
  });
});

it('mentionsSkill accepts other names but not partial words', () => {
  expect(mentionsSkill('Built on Postgres and k8s', 'postgresql')).toBe(true);
  expect(mentionsSkill('Built on Postgres and k8s', 'kubernetes')).toBe(true);
  expect(mentionsSkill('JavaScript only', 'java')).toBe(false);
});

it('separates required from nice to have, sentence by sentence', () => {
  const k = extractKeywords('Requirements:\nPython and SQL. Kubernetes is a plus.\nDocker experience\nNice to have:\nTerraform\nBenefits:\nFree Figma classes');
  expect(k.preferred).toEqual(['kubernetes', 'terraform']);
  expect(k.required).toEqual(['docker', 'figma', 'python', 'sql']);
});
