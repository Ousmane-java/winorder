'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { consoleAddToHosting, consoleApplePay, consoleDeleteDomain, consoleRecheckDomain, consoleSetHostingState } from '@/app/actions/domains-console';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/admin/toast';

/** Actions de l'opérateur sur UN domaine personnalisé (support). Chaque action est journalisée côté serveur. */
export function DomainActions({ id, domain, verified, hosted, hostingManual, applePayEnabled }: { id: string; domain: string; verified: boolean; hosted: boolean; hostingManual: boolean; applePayEnabled: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (key: string, fn: () => Promise<{ ok: true; message?: string } | { ok: false; error: string }>, okText: string) => {
    setBusy(key);
    const res = await fn();
    setBusy(null);
    if (!res.ok) return toast(res.error, 'error');
    toast(res.message || okText);
    router.refresh();
  };

  return (
    <div className="flex flex-wrap justify-end gap-1.5">
      <Button size="sm" variant="secondary" loading={busy === 'check'} onClick={() => run('check', () => consoleRecheckDomain(id), 'Vérification relancée')}>
        Revérifier
      </Button>
      {verified && !hosted && hostingManual && (
        <>
          <Button size="sm" variant="secondary" loading={busy === 'host'} onClick={() => run('host', () => consoleSetHostingState(id, 'ok'), 'Marqué comme ajouté à l’hébergeur')}>
            Ajouté à l’hébergeur
          </Button>
        </>
      )}
      {verified && !hosted && !hostingManual && (
        <Button size="sm" variant="secondary" loading={busy === 'api'} onClick={() => run('api', () => consoleAddToHosting(id), 'Envoyé à l’hébergeur')}>
          Ajouter à l’hébergeur
        </Button>
      )}
      {verified && (
        <Button size="sm" variant="secondary" loading={busy === 'apple'} onClick={() => run('apple', () => consoleApplePay(id, !applePayEnabled), applePayEnabled ? 'Apple Pay vérifié' : 'Marqué comme enregistré chez Stripe')}>
          {applePayEnabled ? 'Apple Pay' : 'Apple Pay fait'}
        </Button>
      )}
      <Button
        size="sm"
        variant="ghost"
        loading={busy === 'del'}
        className="text-danger hover:bg-danger-soft"
        onClick={() => {
          if (!window.confirm(`Supprimer ${domain} ? Le site ne répondra plus sur cette adresse.`)) return;
          void run('del', () => consoleDeleteDomain(id), 'Domaine supprimé');
        }}
      >
        Supprimer
      </Button>
    </div>
  );
}
