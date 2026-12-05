import { Suspense } from 'react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getAssurance, getCurrentUser } from '@/lib/auth';
import { safeNext } from '@/lib/security/safe-redirect';
import { AuthShell } from '@/components/auth-shell';
import { MfaChallengeForm } from '@/components/security/mfa-challenge-form';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Double authentification' };

export default function MfaPage(props: PageProps<'/auth/mfa'>) {
  return (
    <Suspense fallback={<div className="grid min-h-dvh place-items-center text-muted">Chargement…</div>}>
      <Guard searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Guard({ searchParams }: Pick<PageProps<'/auth/mfa'>, 'searchParams'>) {
  await connection();
  const { next } = await searchParams;
  const target = safeNext(typeof next === 'string' ? next : '');
  if (!(await getCurrentUser())) redirect(`/login?next=${encodeURIComponent(target)}`);
  const assurance = await getAssurance();
  // rien à valider : pas de double authentification sur ce compte, ou code déjà validé pour cette session
  if (!assurance.hasVerifiedFactor || assurance.level === 'aal2') redirect(target);
  return (
    <AuthShell title="Double authentification" subtitle="Une dernière étape pour protéger ton compte.">
      <MfaChallengeForm next={target} factors={assurance.factors.map((f) => ({ id: f.id, name: f.name }))} />
    </AuthShell>
  );
}
