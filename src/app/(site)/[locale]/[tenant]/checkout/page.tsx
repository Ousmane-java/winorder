import { Suspense } from 'react';
import type { Metadata } from 'next';
import { loadSite } from '@/lib/data/load-site';
import { CheckoutForm } from '@/components/site/checkout-form';
import { SiteFrame, SiteSkeleton } from '@/components/site/site-frame';

export async function generateMetadata({ params }: PageProps<'/[locale]/[tenant]/checkout'>): Promise<Metadata> {
  const { locale } = await params;
  return { title: locale === 'en' ? 'My order' : 'Ma commande', robots: { index: false, follow: false } };
}

export default function CheckoutPage(props: PageProps<'/[locale]/[tenant]/checkout'>) {
  return (
    <Suspense fallback={<SiteSkeleton />}>
      <Checkout params={props.params} />
    </Suspense>
  );
}

async function Checkout({ params }: Pick<PageProps<'/[locale]/[tenant]/checkout'>, 'params'>) {
  const { data, locale } = await loadSite(params);
  return (
    <SiteFrame data={data} locale={locale}>
      <CheckoutForm />
    </SiteFrame>
  );
}
