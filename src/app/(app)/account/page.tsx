import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { ArrowLeft } from 'lucide-react';
import { getAssurance, getCurrentUser, isMfaRequiredForUser } from '@/lib/auth';
import { safeNext } from '@/lib/security/safe-redirect';
import { currentSpace } from '@/lib/supabase/server';
import { homeOf, withSpace } from '@/lib/supabase/space';
import { AccountForm, SignOutEverywhere } from '@/components/auth-forms';
import { AuthShell } from '@/components/auth-shell';
import { MfaSettings } from '@/components/security/mfa-settings';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Mon compte' };

export default function AccountPage(props: PageProps<'/account'>) {
  return (
    <Suspense fallback={<div className="grid min-h-dvh place-items-center text-muted">Chargement…</div>}>
      <Account searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Account({ searchParams }: Pick<PageProps<'/account'>, 'searchParams'>) {
  await connection();
  const user = await getCurrentUser();
  const space = await currentSpace();
  const self = withSpace('/account', space);
  if (!user) redirect(`/login?next=${encodeURIComponent(self)}`);
  const { force, mfa, next } = await searchParams;
  // un compte protégé par un code doit le valider avant de gérer son compte (mot de passe, appareils)
  const assurance = await getAssurance();
  if (assurance.hasVerifiedFactor && assurance.level !== 'aal2') redirect(withSpace(`/auth/mfa?next=${encodeURIComponent(self)}`, space));
  const forced = force === '1' || user.user_metadata?.must_change_password === true;
  const required = await isMfaRequiredForUser(user.id);
  const target = typeof next === 'string' && next ? safeNext(next) : null;
  return (
    <AuthShell title="Mon compte" subtitle={user.email ?? undefined}>
      <div className="space-y-4">
        {mfa === 'required' && !assurance.hasVerifiedFactor && (
          <p role="status" className="rounded-[10px] bg-warn-soft px-3 py-2.5 text-sm font-semibold text-warn">
            La double authentification est obligatoire pour votre compte. Activez-la ci-dessous pour accéder à votre espace.
          </p>
        )}
        <AccountForm forced={forced} home={homeOf(space)} />
        {!forced && (
          <>
            <MfaSettings factors={assurance.factors} required={required} next={target ?? (assurance.hasVerifiedFactor ? homeOf(space) : null)} />
            <SignOutEverywhere />
            <p className="text-center text-sm">
              <Link href={homeOf(space)} className="inline-flex items-center gap-1.5 font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">
                <ArrowLeft className="size-4" aria-hidden />
                Retour
              </Link>
            </p>
          </>
        )}
      </div>
    </AuthShell>
  );
}
