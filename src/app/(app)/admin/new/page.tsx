import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { requireOperator } from '@/lib/auth';
import { NewTenantForm } from '@/components/admin/new-tenant-form';
import { ToastProvider } from '@/components/admin/toast';

/** Page privée (session) : elle n'a pas à être « instantanée ». */
export const instant = false;

export const metadata: Metadata = { title: 'Nouveau snack' };

export default function NewTenantPage() {
  return (
    <Suspense fallback={<div className="grid min-h-dvh place-items-center text-muted">Chargement…</div>}>
      <Guard />
    </Suspense>
  );
}

async function Guard() {
  await requireOperator();
  return (
    <ToastProvider>
      <main className="mx-auto max-w-2xl px-4 py-12">
        <Link href="/admin" className="mb-6 inline-flex items-center gap-2 text-sm font-bold text-muted transition hover:text-ink">
          <ArrowLeft className="size-4" aria-hidden />
          Mes snacks
        </Link>
        <h1 className="text-3xl font-extrabold tracking-tight">Nouveau snack</h1>
        <p className="mb-8 mt-1.5 text-muted">Crée le site d’un client en quelques minutes, puis personnalise-le.</p>
        <NewTenantForm />
      </main>
    </ToastProvider>
  );
}
