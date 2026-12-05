import { Suspense } from 'react';
import type { Metadata } from 'next';
import QRCode from 'qrcode';
import { shareUrl } from '@/lib/domains/public-url';
import { requireOperational } from '@/lib/auth';
import { Card, PageHeader, PageSkeleton } from '@/components/admin/ui';
import { ShareActions } from '@/components/admin/share-actions';
import { TableQr } from '@/components/admin/table-qr';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Partager mon site' };

export default function SharePage(props: PageProps<'/admin/[tenant]/share'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Share params={props.params} />
    </Suspense>
  );
}

async function qr(url: string): Promise<string> {
  return QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#ffffff' } });
}

async function Share({ params }: Pick<PageProps<'/admin/[tenant]/share'>, 'params'>) {
  const { tenant: slug } = await params;
  const access = await requireOperational(slug, 'manager');
  // le QR code pointe vers l'adresse propre du snack (son domaine, sinon son adresse automatique) : jamais /fr/<snack> s'il existe mieux
  const links = [
    { lang: 'fr', title: 'Version française', url: await shareUrl(slug, 'fr') },
    { lang: 'en', title: 'English version', url: await shareUrl(slug, 'en') },
  ];
  // les QR de table gardent la forme /fr/<snack>?table=… : sur le domaine du snack, elle est redirigée proprement vers l'adresse courte
  const base = new URL(links[0]!.url).origin;
  const local = links.some((l) => /localhost|127\.0\.0\.1/.test(l.url));
  const codes = await Promise.all(links.map((l) => qr(l.url)));

  return (
    <>
      <div className="print:hidden">
        <PageHeader title="Partager mon site" description="Le lien et le QR code de ta boutique : sur ton comptoir, ta vitrine, tes flyers, ton Instagram. Le client scanne et commande." />
        {local && (
          <p className="mb-6 rounded-card border border-warn/30 bg-warn-soft p-4 text-sm font-medium text-warn">
            Ces liens pointent vers ton environnement de test. Avant d’imprimer, vérifie qu’ils portent bien l’adresse définitive du site.
          </p>
        )}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {links.map((l, i) => (
          <Card key={l.lang} title={l.title} description={l.url}>
            <div className="mx-auto w-full max-w-64 rounded-card border border-line bg-white p-2 [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: codes[i]! }} />
            <p className="mt-4 text-center text-lg font-extrabold print:text-3xl">{access.tenant.name}</p>
            <p className="mb-5 text-center text-sm text-muted print:text-xl">{l.lang === 'fr' ? 'Scanne pour commander' : 'Scan to order'}</p>
            <ShareActions url={l.url} svg={codes[i]!} filename={`qr-${slug}-${l.lang}.svg`} />
          </Card>
        ))}
      </div>
      <TableQr tenantId={access.tenant.id} slug={slug} name={access.tenant.name} base={base} />
    </>
  );
}
