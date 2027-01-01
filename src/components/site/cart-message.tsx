'use client';

import { Sparkles } from 'lucide-react';
import { loc } from '@/i18n/config';
import { useSite } from './site-context';

/** Petit message du snack dans le panier et au paiement (ex. « sauce maison offerte dès 15 € »). */
export function CartMessage() {
  const { tenant, locale } = useSite();
  if (!tenant.cartMessage) return null;
  return (
    <p className="flex items-start gap-2 rounded-[10px] bg-accent-soft px-3 py-2.5 text-sm font-semibold text-accent-ink">
      <Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden />
      {loc(tenant.cartMessage, locale)}
    </p>
  );
}
