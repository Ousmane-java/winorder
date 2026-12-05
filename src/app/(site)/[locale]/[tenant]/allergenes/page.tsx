import { Suspense } from 'react';
import { AllergenSheetView } from '@/components/legal/allergen-sheet';
import { SiteFrame, SiteSkeleton } from '@/components/site/site-frame';
import { buildAllergenSheet } from '@/lib/legal/allergens';
import { legalMetadata, loadLegalPage } from '@/lib/legal/page-data';

export const generateMetadata = ({ params }: PageProps<'/[locale]/[tenant]/allergenes'>) => legalMetadata('allergenes', params);

export default function AllergensPage(props: PageProps<'/[locale]/[tenant]/allergenes'>) {
  return (
    <Suspense fallback={<SiteSkeleton />}>
      <Allergens params={props.params} />
    </Suspense>
  );
}

async function Allergens({ params }: Pick<PageProps<'/[locale]/[tenant]/allergenes'>, 'params'>) {
  const { data, locale, legal } = await loadLegalPage(params);
  return (
    <SiteFrame data={data} locale={locale}>
      <AllergenSheetView sheet={buildAllergenSheet(data.catalog, locale)} locale={locale} slug={data.tenant.slug} homeHref={`/${locale}/${data.tenant.slug}`} confirmedAt={legal.allergensConfirmedAt} />
    </SiteFrame>
  );
}
