import { Suspense } from 'react';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import { notFound, redirect } from 'next/navigation';
import { isLocale, type Locale } from '@/i18n/config';
import { getUnavailability } from '@/lib/onboarding/public';

export const metadata: Metadata = { title: 'Indisponible', robots: { index: false, follow: false } };

const TEXT: Record<Locale, { soon: [string, string]; paused: (name: string) => [string, string]; closed: [string, string]}> = {
  fr: {
    soon: ['Ouverture prochaine', 'Sa carte et la commande en ligne ne sont pas encore disponibles. Revenez très vite.'],
    paused: (name) => [`${name} est momentanément indisponible`, 'La commande en ligne est interrompue pour le moment. Merci de votre patience, revenez un peu plus tard.'],
    closed: ['Ce restaurant n’est plus disponible', 'Cette adresse n’accepte plus de commandes.'],
  },
  en: {
    soon: ['Opening soon', 'Its menu and online ordering are not available yet. Please come back soon.'],
    paused: (name) => [`${name} is temporarily unavailable`, 'Online ordering is paused for now. Thank you for your patience, please try again a little later.'],
    closed: ['This restaurant is no longer available', 'This address no longer accepts orders.'],
  },
};

export default function UnavailablePage(props: PageProps<'/[locale]/[tenant]/indisponible'>) {
  return (
    <Suspense fallback={<main className="min-h-dvh" aria-busy="true" />}>
      <Unavailable params={props.params} />
    </Suspense>
  );
}

async function Unavailable({ params }: Pick<PageProps<'/[locale]/[tenant]/indisponible'>, 'params'>) {
  await connection();
  const { locale, tenant } = await params;
  if (!isLocale(locale)) notFound();
  const u = await getUnavailability(tenant);
  // snack en ligne : on ne reste pas ici ; adresse inconnue : 404
  if (!u) redirect(`/${locale}/${tenant}`);
  const t = TEXT[locale];
  const [title, text] = u.kind === 'soon' ? t.soon : u.kind === 'paused' ? t.paused(u.name ?? '') : t.closed;
  return (
    <main data-tenant-page className="grid min-h-dvh place-items-center bg-bg px-6 text-center font-body text-ink">
      <div className="max-w-md">
        <h1 className="heading text-3xl">{title}</h1>
        <p className="mt-3 text-muted">{text}</p>
      </div>
    </main>
  );
}
