import Link from 'next/link';
import { CircleAlert, TriangleAlert } from 'lucide-react';
import type { GoLiveResult } from '@/lib/golive/types';
import { Card } from '@/components/admin/ui';
import { cn } from '@/lib/utils';

/** Chaque contrôle dit en quelques mots ce qu’il reste à faire ; l’explication complète reste sur la page « Mise en ligne ». */
const TODO: Record<string, string> = {
  catalog: 'Carte à compléter',
  prices: 'Prix à renseigner',
  hours: 'Horaires à remplir',
  modes: 'Retrait ou paiement à choisir',
  manager: 'Aucun gérant',
  manager_connected: 'Le gérant ne s’est jamais connecté',
  payments: 'Paiement en ligne à terminer',
  allergens: 'Allergènes à renseigner',
  'allergens-confirmed': 'Allergènes à confirmer',
  contact: 'Téléphone ou adresse à ajouter',
  photos: 'Photos à ajouter',
  brand: 'Logo à ajouter',
  'legal-sheet': 'Fiche légale à compléter',
  'legal-mediator': 'Médiateur à indiquer',
  'meat-origin': 'Origine des viandes à indiquer',
  'legal-reviewed': 'Textes légaux à relire',
};

/** La liste « À faire » de l’accueil : une ligne par point, les bloquants d’abord. Rien à faire sur un site en ligne : pas d’encadré. */
export function TodoList({ checks, live, slug, operator }: { checks: GoLiveResult[]; live: boolean; slug: string; operator: boolean }) {
  const failing = checks.filter((c) => !c.ok);
  // un seul sujet, une seule ligne
  const confirmAllergens = failing.some((c) => c.key === 'allergens-confirmed');
  const items = failing
    .filter((c) => !(c.key === 'allergens' && confirmAllergens))
    .sort((a, b) => Number(b.level === 'blocking') - Number(a.level === 'blocking'));
  if (live && items.length === 0) return null;

  return (
    <Card title={live ? 'À faire' : 'Avant la mise en ligne'} className="mb-6" padded={false}>
      {items.length === 0 ? (
        <p className="px-5 py-4 text-sm font-semibold text-ok">Tout est prêt pour la mise en ligne.</p>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((c) => {
            const blocking = c.level === 'blocking';
            const Icon = blocking ? CircleAlert : TriangleAlert;
            // la console est réservée à Winorder : le gérant ne reçoit pas de lien qui s’y rend
            const href = c.href && (operator || !c.href.startsWith('/console')) ? c.href : null;
            const row = (
              <>
                <Icon className={cn('size-5 shrink-0', blocking ? 'text-danger' : 'text-warn')} aria-label={blocking ? 'Bloquant' : 'À améliorer'} />
                <span className="min-w-0 flex-1 font-semibold">{c.short ?? TODO[c.key] ?? c.label}</span>
                {href && <span className="shrink-0 text-sm font-bold text-accent">Corriger</span>}
              </>
            );
            return (
              <li key={c.key}>
                {href ? (
                  <Link href={href} className="flex items-center gap-3 px-5 py-3 transition hover:bg-ink/[0.03]">
                    {row}
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 px-5 py-3">{row}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!live && (
        <p className="border-t border-line px-5 py-3 text-sm">
          <Link href={`/admin/${slug}/mise-en-ligne`} className="font-bold text-accent hover:underline">Voir le détail de la mise en ligne</Link>
        </p>
      )}
    </Card>
  );
}
