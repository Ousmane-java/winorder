import type { Metadata } from 'next';
import { Home } from '@/components/marketing/home';

export const metadata: Metadata = { alternates: { canonical: '/en', languages: { fr: '/', en: '/en', 'x-default': '/' } } };

export default function HomeEn() {
  return <Home lang="en" />;
}
