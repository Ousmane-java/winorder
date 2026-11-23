import type { Metadata } from 'next';
import { PrivacyPage } from '@/components/marketing/legal-page';
import { MK } from '@/lib/marketing/dictionary';

export const metadata: Metadata = {
  title: MK.en.legalPages.privacy.metaTitle,
  alternates: { canonical: '/en/privacy', languages: { fr: '/confidentialite', en: '/en/privacy' } },
};

export default function Page() {
  return <PrivacyPage lang="en" />;
}
