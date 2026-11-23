import type { Metadata } from 'next';
import { Home } from '@/components/marketing/home';

export const metadata: Metadata = { alternates: { canonical: '/', languages: { fr: '/', en: '/en', 'x-default': '/' } } };

export default function HomePage() {
  return <Home lang="fr" />;
}
