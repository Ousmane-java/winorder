import { Suspense } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { loadSite } from '@/lib/data/load-site';
import { getOrderByToken } from '@/lib/data/orders';
import { OrderTracker } from '@/components/site/order-tracker';
import { SiteFrame, SiteSkeleton } from '@/components/site/site-frame';

export async function generateMetadata({ params }: PageProps<'/[locale]/[tenant]/order/[token]'>): Promise<Metadata> {
  const { locale } = await params;
  return { title: locale === 'en' ? 'Order tracking' : 'Suivi de commande', robots: { index: false, follow: false } };
}

export default function OrderPage(props: PageProps<'/[locale]/[tenant]/order/[token]'>) {
  return (
    <Suspense fallback={<SiteSkeleton />}>
      <Order params={props.params} />
    </Suspense>
  );
}

async function Order({ params }: Pick<PageProps<'/[locale]/[tenant]/order/[token]'>, 'params'>) {
  await connection();
  const { token } = await params;
  const { data, locale } = await loadSite(params);
  const order = await getOrderByToken(token);
  if (!order || order.tenant.slug !== data.tenant.slug) notFound();
  return (
    <SiteFrame data={data} locale={locale}>
      <OrderTracker initial={order} token={token} />
    </SiteFrame>
  );
}
