import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Build Your Name | Resume Bot',
  description: 'Turn your real work experience into a personal brand on LinkedIn, Instagram, TikTok or YouTube. Get a free plan for your industry.',
};

export default function BrandLayout({ children }: { children: React.ReactNode }) {
  return children;
}
