import { Suspense } from 'react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { ResetForm } from '@/components/auth-forms';
import { AuthShell } from '@/components/auth-shell';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Nouveau mot de passe' };

export default function ResetPage() {
  return (
    <Suspense fallback={<div className="grid min-h-dvh place-items-center text-muted">Chargement…</div>}>
      <Guard />
    </Suspense>
  );
}

async function Guard() {
  await connection();
  // on n'arrive ici qu'avec le lien reçu par e-mail (session de récupération ouverte par /auth/callback)
  if (!(await getCurrentUser())) redirect('/login?error=reset_link');
  return (
    <AuthShell title="Choisissez votre nouveau mot de passe">
      <ResetForm />
    </AuthShell>
  );
}
