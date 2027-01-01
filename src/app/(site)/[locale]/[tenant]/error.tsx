'use client';

import { useParams } from 'next/navigation';

/** Panne passagère sur le site d'un snack : un message clair et un bouton, sans écran technique. */
export default function TenantError({ retry }: { error: Error; retry: () => void }) {
  const en = useParams<{ locale: string }>().locale === 'en';
  return (
    <main data-tenant-page className="grid min-h-dvh place-items-center bg-bg px-6 text-center font-body text-ink">
      <div className="max-w-md">
        <h1 className="heading text-3xl">{en ? 'Something went wrong' : 'Un problème est survenu'}</h1>
        <p className="mt-3 text-muted">{en ? 'Please try again in a moment.' : 'Réessayez dans un instant.'}</p>
        <button type="button" onClick={() => retry()} className="mt-6 rounded-btn bg-accent px-6 py-3 font-bold text-accent-fg">
          {en ? 'Try again' : 'Réessayer'}
        </button>
      </div>
    </main>
  );
}
