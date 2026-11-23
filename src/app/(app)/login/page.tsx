import { Suspense } from 'react';
import type { Metadata } from 'next';
import { LoginForm } from './login-form';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Connexion' };

export default function LoginPage(props: PageProps<'/login'>) {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <span className="mx-auto mb-4 grid size-12 place-items-center rounded-[14px] bg-ink text-lg font-extrabold text-bg">W</span>
          <h1 className="text-2xl font-extrabold tracking-tight">Espace professionnel</h1>
          <p className="mt-1.5 text-sm text-muted">Connecte-toi pour gérer ton snack.</p>
        </div>
        <Suspense fallback={<div className="h-64 animate-pulse rounded-card bg-ink/[0.06]" />}>
          <Form searchParams={props.searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function Form({ searchParams }: Pick<PageProps<'/login'>, 'searchParams'>) {
  const { next } = await searchParams;
  return <LoginForm next={typeof next === 'string' ? next : ''} />;
}
