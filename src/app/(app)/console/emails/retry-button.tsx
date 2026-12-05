'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { RotateCw } from 'lucide-react';
import { retryEmail } from './actions';

export function RetryButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await retryEmail(id);
          router.refresh();
        })
      }
      className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs font-bold transition hover:border-ink/30 disabled:opacity-50"
    >
      <RotateCw className="size-3.5" aria-hidden />
      {pending ? 'Envoi…' : 'Relancer'}
    </button>
  );
}
