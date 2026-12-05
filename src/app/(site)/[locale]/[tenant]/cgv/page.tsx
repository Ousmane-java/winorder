import { Suspense } from 'react';
import { LegalDocument } from '@/components/legal/legal-document';
import { SiteFrame, SiteSkeleton } from '@/components/site/site-frame';
import { legalMetadata, loadLegalPage } from '@/lib/legal/page-data';
import { buildTerms } from '@/lib/legal/texts';

export const generateMetadata = ({ params }: PageProps<'/[locale]/[tenant]/cgv'>) => legalMetadata('cgv', params);

export default function TermsPage(props: PageProps<'/[locale]/[tenant]/cgv'>) {
  return (
    <Suspense fallback={<SiteSkeleton />}>
      <Terms params={props.params} />
    </Suspense>
  );
}

async function Terms({ params }: Pick<PageProps<'/[locale]/[tenant]/cgv'>, 'params'>) {
  const { data, locale, legal, ctx } = await loadLegalPage(params);
  return (
    <SiteFrame data={data} locale={locale}>
      <LegalDocument doc={buildTerms(ctx)} locale={locale} slug={data.tenant.slug} homeHref={`/${locale}/${data.tenant.slug}`} showTemplateNotice={legal.reviewConfirmedAt === null} current="cgv" />
    </SiteFrame>
  );
}
