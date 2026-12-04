// Build Your Name: helping people get known in their field, not only hired in it.
// Shared by the page and the API. STARTER_PLAN needs no AI, so the page is always useful.

import { stripMarkdown } from './text-utils';
import { checkLetter, type Problem } from './truth-guard';

export const PLATFORMS = ['LinkedIn', 'Instagram', 'TikTok', 'YouTube'] as const;
export type Platform = (typeof PLATFORMS)[number];

export const GOALS = {
  hired: 'Get noticed for better jobs',
  known: 'Become a go-to voice in my field',
  solo: 'Get ready to do my own thing',
} as const;
export type Goal = keyof typeof GOALS;
export const isGoal = (v: unknown): v is Goal => typeof v === 'string' && Object.hasOwn(GOALS, v);

export interface BrandPlan {
  /** One sentence: who they help and with what. */
  positioning: string;
  headline: string;
  about: string;
  topics: { name: string; why: string }[];
  posts: { platform: Platform; hook: string; outline: string }[];
  weeks: { title: string; steps: string[] }[];
  ownThing: { offer: string; whoFor: string; firstStep: string }[];
}

export const STARTER_PLAN: { title: string; steps: string[] }[] = [
  {
    title: 'Week 1: Set up your home base',
    steps: [
      'Pick one platform to start. LinkedIn suits office and professional work. Instagram or TikTok suits work people like to watch.',
      'Use a clear photo of your face and a headline that says who you help, not only your job title.',
      'Write your about section the way you would explain your job to a friend.',
      'Follow 20 people who are respected in your field and notice what they talk about.',
    ],
  },
  {
    title: 'Week 2: Share what you already know',
    steps: [
      'Write down 10 questions people ask you at work. Each one is a post.',
      'Post twice. Answer one question each time, with a real example.',
      'Leave a useful comment on 3 posts a day. This is how people find you before you have followers.',
    ],
  },
  {
    title: 'Week 3: Show your work',
    steps: [
      'Post one thing you learned the hard way and one quick how-to.',
      'Film one short video on your phone. Clear sound matters more than a nice camera.',
      'Message one person whose work you like and tell them what you learned from it. Ask for nothing.',
    ],
  },
  {
    title: 'Week 4: Keep what works',
    steps: [
      'Look at which post got the most replies and saves. Make two more like it.',
      'Choose a pace you can keep for six months, even if that is one post a week.',
      'Put your profile link on your resume, so employers see how you think.',
    ],
  },
];

export const GROUND_RULES = [
  'Only share your own real experience. One made-up story can undo all of it.',
  'Keep customer details, numbers and plans from your employer private, and check if they have a social media policy.',
  'Before you take on side work, read your contract for rules about outside jobs and competing.',
  'Keep your job while you test your own thing. A few paying customers tell you more than a logo does.',
];

// ── Reading and checking the AI's answer ─────────────────────────────

const str = (value: unknown, max: number) => (typeof value === 'string' ? stripMarkdown(value).slice(0, max) : '');

function list<T>(value: unknown, max: number, read: (item: Record<string, unknown>) => T | null): T[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, max).flatMap((item) => {
    const result = item && typeof item === 'object' ? read(item as Record<string, unknown>) : null;
    return result === null ? [] : [result];
  });
}

/** Returns null unless every part of the plan is there. */
export function readPlan(answer: string, platforms: Platform[]): BrandPlan | null {
  const block = answer.match(/PLAN_START\s*([\s\S]*?)\s*PLAN_END/)?.[1] ?? '';
  let d: Record<string, unknown>;
  try {
    d = JSON.parse(block.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    return null;
  }
  if (!d || typeof d !== 'object') return null;

  const plan: BrandPlan = {
    positioning: str(d.positioning, 300),
    headline: str(d.headline, 220),
    about: str(d.about, 2000),
    topics: list(d.topics, 4, (t) => (str(t.name, 80) ? { name: str(t.name, 80), why: str(t.why, 300) } : null)),
    posts: list(d.posts, 8, (p) => {
      const platform = platforms.find((x) => x === p.platform);
      const hook = str(p.hook, 250);
      return platform && hook ? { platform, hook, outline: str(p.outline, 600) } : null;
    }),
    weeks: list(d.weeks, 4, (w) => {
      const steps = Array.isArray(w.steps) ? w.steps.map((s) => str(s, 250)).filter(Boolean).slice(0, 5) : [];
      return str(w.title, 80) && steps.length > 0 ? { title: str(w.title, 80), steps } : null;
    }),
    ownThing: list(d.own_thing, 3, (o) =>
      str(o.offer, 200) ? { offer: str(o.offer, 200), whoFor: str(o.who_for, 200), firstStep: str(o.first_step, 300) } : null
    ),
  };
  const complete =
    plan.positioning && plan.headline && plan.about && plan.topics.length > 0 && plan.posts.length >= 3 &&
    plan.weeks.length > 0 && plan.ownThing.length > 0;
  return complete ? plan : null;
}

const IN_THEIR_VOICE = /\b(?:I|I'm|I've|I'd|me|my)\b/;

/**
 * Cut the parts that fail the fact check: single sentences of the about section, and
 * posts with a personal hook. Only ever removes text. If too much would go, the part is
 * left alone, so checkPlan still rejects the plan.
 */
export function trimPlan(plan: BrandPlan, own: string, context: string): BrandPlan {
  const ok = (text: string) => checkLetter(text, own, context).length === 0;
  const posts = plan.posts.filter((p) => !IN_THEIR_VOICE.test(p.hook) || ok(p.hook));
  const about = plan.about.split(/(?<=[.!?])\s+/).filter(ok).join(' ');
  return {
    ...plan,
    posts: posts.length >= 3 ? posts : plan.posts,
    about: about.split(' ').length >= 40 ? about : plan.about,
  };
}

/** Everything written in the person's voice has to match what they told us. */
export function checkPlan(plan: BrandPlan, own: string, context: string): Problem[] {
  const personalHooks = plan.posts.map((p) => p.hook).filter((h) => IN_THEIR_VOICE.test(h));
  return checkLetter([plan.positioning, plan.headline, plan.about, ...personalHooks].join('\n'), own, context);
}
