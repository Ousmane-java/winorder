import { Suspense } from 'react';
import { LegalDocument } from '@/components/legal/legal-document';
import { SiteFrame, SiteSkeleton } from '@/components/site/site-frame';
import { legalMetadata, loadLegalPage } from '@/lib/legal/page-data';
import { buildPrivacy } from '@/lib/legal/texts';

export const generateMetadata = ({ params }: PageProps<'/[locale]/[tenant]/confidentialite'>) => legalMetadata('confidentialite', params);

export default function PrivacyPage(props: PageProps<'/[locale]/[tenant]/confidentialite'>) {
  return (
    <Suspense fallback={<SiteSkeleton />}>
      <Privacy params={props.params} />
    </Suspense>
  );
}

async function Privacy({ params }: Pick<PageProps<'/[locale]/[tenant]/confidentialite'>, 'params'>) {
  const { data, locale, legal, ctx } = await loadLegalPage(params);
  return (
    <SiteFrame data={data} locale={locale}>
      <LegalDocument doc={buildPrivacy(ctx)} locale={locale} slug={data.tenant.slug} homeHref={`/${locale}/${data.tenant.slug}`} showTemplateNotice={legal.reviewConfirmedAt === null} current="confidentialite" />
    </SiteFrame>
  );
}
