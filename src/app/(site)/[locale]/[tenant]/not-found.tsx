'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** 404 à l'intérieur du site d'un snack : on ne propose que de revenir chez LUI. */
export default function TenantNotFound() {
  const pathname = usePathname();
  const [locale, tenant] = pathname.split('/').filter(Boolean);
  const home = tenant ? `/${locale}/${tenant}` : `/${locale ?? 'fr'}`;
  const en = locale === 'en';
  return (
    <main data-tenant-page className="grid min-h-dvh place-items-center bg-bg px-6 text-center font-body text-ink">
      <div className="max-w-md">
        <p className="heading text-7xl text-accent">404</p>
        <h1 className="heading mt-2 text-3xl">{en ? 'Page not found' : 'Page introuvable'}</h1>
        <p className="mt-3 text-muted">{en ? 'This address doesn’t lead anywhere.' : 'Cette adresse ne mène à aucune page.'}</p>
        {pathname !== home && (
          <Link href={home} className="mt-6 inline-block rounded-btn bg-accent px-6 py-3 font-bold text-accent-fg">
            {en ? 'Back to the menu' : 'Retour à la carte'}
          </Link>
        )}
      </div>
    </main>
  );
}
