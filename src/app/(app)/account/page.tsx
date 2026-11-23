import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { ArrowLeft } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth';
import { AccountForm, SignOutEverywhere } from '@/components/auth-forms';
import { AuthShell } from '@/components/auth-shell';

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
  if (!user) redirect('/login?next=/account');
  const { force } = await searchParams;
  const forced = force === '1' || user.user_metadata?.must_change_password === true;
  return (
    <AuthShell title="Mon compte" subtitle={user.email ?? undefined}>
      <div className="space-y-4">
        <AccountForm forced={forced} />
        {!forced && (
          <>
            <SignOutEverywhere />
            <p className="text-center text-sm">
              <Link href="/admin" className="inline-flex items-center gap-1.5 font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">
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
