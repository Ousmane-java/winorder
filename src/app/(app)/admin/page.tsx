import { stateLabel } from '@/lib/onboarding/states';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, Store } from 'lucide-react';
import { listMySnacks } from '@/lib/auth';
import { Badge } from '@/components/ui/field';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Mes restaurants' };

export default function AdminHome() {
  return (
    <Suspense fallback={<div className="grid min-h-dvh place-items-center text-muted">Chargement…</div>}>
      <Picker />
    </Suspense>
  );
}

/**
 * Choix du snack pour une personne qui en gère plusieurs (gérant ou équipe).
 * Le compte opérateur de la plateforme n'a rien à faire ici : il travaille dans la console.
 */
async function Picker() {
  const snacks = await listMySnacks();
  if (snacks.some((s) => s.role === 'operator')) redirect('/console');
  const only = snacks[0];
  if (snacks.length === 1 && only) redirect(only.role === 'staff' ? `/service/${only.slug}` : `/admin/${only.slug}`);

  return (
    <main className="mx-auto max-w-lg px-4 py-14">
      <h1 className="text-3xl font-extrabold tracking-tight">Mes restaurants</h1>
      <p className="mt-1.5 text-muted">Choisissez l’établissement à gérer.</p>
      {snacks.length === 0 ? (
        <p className="mt-10 rounded-card border border-dashed border-line p-8 text-center text-muted">
          Aucun restaurant n’est associé à ce compte. Contactez Winorder.
        </p>
      ) : (
        <ul className="mt-8 space-y-3">
          {snacks.map((s) => (
            <li key={s.slug}>
              <Link
                href={s.role === 'staff' ? `/service/${s.slug}` : `/admin/${s.slug}`}
                className="group flex items-center gap-4 rounded-card border border-line bg-surface p-4 transition hover:border-ink/30 hover:shadow-sm"
              >
                <span className="grid size-12 place-items-center rounded-[14px] bg-accent-soft text-accent">
                  <Store className="size-6" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{s.name}</span>
                  <span className="mt-0.5 flex items-center gap-2">
                    <Badge tone={s.status === 'live' ? 'ok' : 'warn'}>{stateLabel(s.status)}</Badge>
                    <span className="text-xs text-muted">{s.role === 'manager' ? 'Gérant' : 'Équipe'}</span>
                  </span>
                </span>
                <ArrowRight className="size-5 text-muted transition group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
