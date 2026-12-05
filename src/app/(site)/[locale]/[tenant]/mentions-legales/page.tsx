import { Suspense } from 'react';
import { LegalDocument } from '@/components/legal/legal-document';
import { SiteFrame, SiteSkeleton } from '@/components/site/site-frame';
import { legalMetadata, loadLegalPage } from '@/lib/legal/page-data';
import { buildLegalNotice } from '@/lib/legal/texts';

export const generateMetadata = ({ params }: PageProps<'/[locale]/[tenant]/mentions-legales'>) => legalMetadata('mentions-legales', params);

export default function LegalNoticePage(props: PageProps<'/[locale]/[tenant]/mentions-legales'>) {
  return (
    <Suspense fallback={<SiteSkeleton />}>
      <LegalNotice params={props.params} />
    </Suspense>
  );
}

async function LegalNotice({ params }: Pick<PageProps<'/[locale]/[tenant]/mentions-legales'>, 'params'>) {
  const { data, locale, legal, ctx } = await loadLegalPage(params);
  return (
    <SiteFrame data={data} locale={locale}>
      <LegalDocument doc={buildLegalNotice(ctx)} locale={locale} slug={data.tenant.slug} homeHref={`/${locale}/${data.tenant.slug}`} showTemplateNotice={legal.reviewConfirmedAt === null} current="mentions-legales" />
    </SiteFrame>
  );
}
