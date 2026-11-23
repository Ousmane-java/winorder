import type { Metadata } from 'next';
import { PrivacyPage } from '@/components/marketing/legal-page';
import { MK } from '@/lib/marketing/dictionary';

export const metadata: Metadata = {
  title: MK.fr.legalPages.privacy.metaTitle,
  alternates: { canonical: '/confidentialite', languages: { fr: '/confidentialite', en: '/en/privacy' } },
};

export default function Page() {
  return <PrivacyPage lang="fr" />;
}
