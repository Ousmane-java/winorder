'use client';

import { useState, useSyncExternalStore } from 'react';
import { History, RotateCcw, Trash2 } from 'lucide-react';
import { fmt } from '@/i18n/dictionaries';
import { loc } from '@/i18n/config';
import { findProduct, priceLine } from '@/lib/catalog/pricing';
import { forgetOrders, historyStore, type HistoryEntry } from '@/lib/order-history';
import { formatPrice } from '@/lib/utils';
import { useSite } from './site-context';

/** Remet une ancienne commande dans le panier et dit CLAIREMENT ce qui a été ajouté, à corriger ou disparu de la carte. */
const NO_HISTORY: HistoryEntry[] = [];

export function useReorder() {
  const { reorderLines, openCart, dict, orderingBlocked } = useSite();
  const [message, setMessage] = useState<{ text: string; tone: 'ok' | 'warn' } | null>(null);

  const run = (entry: HistoryEntry) => {
    const result = reorderLines(entry.lines.flatMap((l) => [l]));
    const parts: string[] = [];
    if (result.added > 0) parts.push(result.fix > 0 ? fmt(dict.recent.addedFix, { n: result.fix }) : dict.recent.added);
    if (result.missing > 0) parts.push(fmt(result.missing > 1 ? dict.recent.missingPlural : dict.recent.missing, { n: result.missing }));
    if (result.added === 0) parts.push(dict.recent.nothing);
    setMessage({ text: parts.join(' · '), tone: result.added > 0 && result.fix === 0 && result.missing === 0 ? 'ok' : 'warn' });
    if (result.added > 0) openCart();
    return result;
  };
  return { run, message, setMessage, disabled: orderingBlocked };
}

/**
 * « Vos dernières commandes » : bande en haut de la carte, uniquement sur un appareil qui a déjà commandé.
 * L'historique reste sur l'appareil ; chaque ligne est revérifiée avec la carte d'aujourd'hui.
 */
export function RecentOrders() {
  const { tenant, catalog, locale, dict, hydrated } = useSite();
  const history = useSyncExternalStore(
    historyStore.subscribe,
    () => historyStore.get(tenant.slug),
    () => NO_HISTORY,
  );
  const { run, message, setMessage, disabled } = useReorder();
  if (!hydrated || history.length === 0) return null;

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-8 md:px-6" aria-labelledby="recent-title">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="recent-title" className="heading flex items-center gap-2 text-xl md:text-2xl">
          <History className="size-5 text-accent-ink" aria-hidden />
          {dict.recent.title}
        </h2>
        <button
          type="button"
          onClick={() => {
            forgetOrders(tenant.slug);
            setMessage(null);
          }}
          title={dict.recent.clearHint}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-muted transition hover:bg-danger-soft hover:text-danger"
        >
          <Trash2 className="size-4" aria-hidden />
          {dict.recent.clear}
        </button>
      </div>

      <ul className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3">
        {history.slice(0, 3).map((entry) => {
          const names = entry.lines
            .map((l) => findProduct(catalog, l.productId))
            .filter((p): p is NonNullable<typeof p> => Boolean(p))
            .map((p) => loc(p.name, locale));
          const total = entry.lines.reduce((n, l) => (findProduct(catalog, l.productId) ? n + priceLine(catalog, l).lineCents : n), 0);
          const date = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short' }).format(new Date(entry.at));
          return (
            <li key={entry.token} className="min-w-[17rem] shrink-0 snap-start rounded-card border border-line bg-surface p-4 shadow-card sm:min-w-0">
              <p className="text-xs font-bold uppercase tracking-wide text-muted">{fmt(dict.recent.on, { date })}</p>
              <p className="mt-1 line-clamp-2 min-h-[2.6em] text-[15px] font-bold leading-snug">
                {names.length > 0 ? names.slice(0, 3).join(' · ') + (names.length > 3 ? ` +${names.length - 3}` : '') : '…'}
              </p>
              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="font-extrabold tabular-nums">{total > 0 ? formatPrice(total, locale) : ''}</span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => run(entry)}
                  className="inline-flex h-11 items-center gap-1.5 rounded-btn bg-accent px-4 text-sm font-bold text-accent-fg transition active:scale-95 disabled:opacity-45"
                >
                  <RotateCcw className="size-4" aria-hidden />
                  {dict.recent.again}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {message && (
        <p role="status" className={`mt-2 rounded-[10px] px-3.5 py-2.5 text-sm font-semibold ${message.tone === 'ok' ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn'}`}>
          {message.text}
        </p>
      )}
    </section>
  );
}
