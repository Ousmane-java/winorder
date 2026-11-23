import type { Metadata } from 'next';
import { NoticePage } from '@/components/marketing/legal-page';
import { MK } from '@/lib/marketing/dictionary';

export const metadata: Metadata = {
  title: MK.en.legalPages.notice.metaTitle,
  alternates: { canonical: '/en/legal-notice', languages: { fr: '/mentions-legales', en: '/en/legal-notice' } },
};

export default function Page() {
  return <NoticePage lang="en" />;
}
