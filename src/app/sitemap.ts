import type { MetadataRoute } from 'next';

const base = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3210';

const pair = (fr: string, en: string, priority: number, changeFrequency: 'monthly' | 'yearly'): MetadataRoute.Sitemap => [
  { url: `${base}${fr}`, changeFrequency, priority, alternates: { languages: { fr: `${base}${fr}`, en: `${base}${en}` } } },
  { url: `${base}${en}`, changeFrequency, priority, alternates: { languages: { fr: `${base}${fr}`, en: `${base}${en}` } } },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return [...pair('/', '/en', 1, 'monthly'), ...pair('/mentions-legales', '/en/legal-notice', 0.2, 'yearly'), ...pair('/confidentialite', '/en/privacy', 0.2, 'yearly')];
}
