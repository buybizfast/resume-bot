This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## How results are kept honest

- **Scam check** (`src/lib/scam`): fixed rules and an AI read find warning signs, web research adds findings, and code sets the points. AI quotes must be in the posting and AI links must come from the search. "Low risk" needs a clean posting and independent proof the company exists. Otherwise it says "could not verify".
- **Match score** (`src/lib/ats-scorer.ts`): our own 100 point checklist. Every point comes with what it is based on.
- **Rewrites, letters and Build Your Name** (`src/lib/truth-guard.ts`): the finished text is compared with the resume. Added jobs, skills, numbers or dates get one retry, then the result is refused and no credit is used.

Run `npm test`, `npm run typecheck`, and `npm run scam:report` for the before/after scam scores.

## Limits and estimated cost

Estimates from list prices on December 4, 2026, except where noted. Two real scam checks that day cost $0.12 and $0.13. Real figures are logged as `[ai-cost]`.

| Action | Estimated cost | Limit |
| --- | --- | --- |
| Scam check (up to 5 searches) | $0.08 to $0.20 | 2 a day per visitor, 5 signed in. After that 1 credit, if the person says yes. The wording check always runs |
| Resume rewrite | $0.05 to $0.20 | Credits, or 1 a day per visitor |
| Cover letter | $0.02 to $0.08 | Credits |
| Optimize suggestions | $0.02 to $0.06 | Credits |
| AI tips | under $0.01 | 20 a day per visitor |
| Build Your Name plan | under $0.01 | 2 a day per visitor, then 1 credit |

Free AI work also stops at `AI_FREE_DAILY_BUDGET_USD` a day (default 3, about 23 scam checks). Credits are never blocked by it. Counters use the Firestore collection `usageLimits`; add a TTL policy on `expiresAt` to clear old ones. `firestore.rules` matches the live database rules (published December 4, 2026). Changes there must be published in the Firebase console.
