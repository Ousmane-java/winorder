import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { euro } from '@/components/admin/charts';
import { Stat } from '@/components/admin/ui';

export type Amount = { orders: number; cents: number };
const orders = (n: number) => `${n} commande${n > 1 ? 's' : ''}`;

/**
 * Les trois chiffres du snack, présentés pareil sur tous ses écrans : chiffre d’affaires, payé en ligne, encaissé au comptoir.
 * Le chiffre d’affaires est toujours la somme des deux autres.
 */
export function MoneyCards({ total, online, counter, trend, tone, extra }: { total: Amount; online: Amount; counter: Amount; trend?: string; tone?: 'neutral' | 'up' | 'down'; extra?: ReactNode }) {
  return (
    <div className={cn('mb-4 grid grid-cols-2 gap-3 sm:gap-4', extra ? 'lg:grid-cols-4' : 'sm:grid-cols-3 [&>*:first-child]:col-span-2 sm:[&>*:first-child]:col-span-1')}>
      <Stat label="Chiffre d’affaires" value={euro(total.cents)} hint={trend ? `${orders(total.orders)} · ${trend}` : orders(total.orders)} tone={tone} />
      <Stat label="Payé en ligne" value={euro(online.cents)} hint={orders(online.orders)} />
      <Stat label="Encaissé au comptoir" value={euro(counter.cents)} hint={orders(counter.orders)} />
      {extra}
    </div>
  );
}
