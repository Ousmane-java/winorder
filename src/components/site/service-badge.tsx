import { Clock } from 'lucide-react';
import { connection } from 'next/server';
import type { Locale } from '@/i18n/config';
import { fmt, type Dict } from '@/i18n/dictionaries';
import { getServiceInfo } from '@/lib/data/service-info';
import type { PublicTenant } from '@/lib/data/tenant';
import { formatClock, formatTimeString, formatWhen, formatYmd } from '@/lib/service';
import { cn } from '@/lib/utils';

export function ServiceBadgeFallback({ tone = 'surface' }: { tone?: 'surface' | 'onAccent' | 'onDark' | 'card' }) {
  if (tone === 'card') return <div className="h-8 w-72 max-w-full animate-pulse rounded-full bg-ink/[0.07]" aria-hidden />;
  return (
    <div
      className={cn(
        'h-11 w-64 animate-pulse rounded-full',
        tone === 'onAccent' ? 'bg-accent-fg/15' : tone === 'onDark' ? 'bg-white/15' : 'bg-ink/[0.07]',
      )}
      aria-hidden
    />
  );
}

/**
 * "Ouvert · retrait vers 12h40" — calculé à chaque requête (dynamique), pendant que le reste de la
 * page, lui, est servi instantanément depuis le cache.
 */
export async function ServiceBadge({
  tenant,
  locale,
  dict,
  tone = 'surface',
}: {
  tenant: PublicTenant;
  locale: Locale;
  dict: Dict;
  tone?: 'surface' | 'onAccent' | 'onDark' | 'card';
}) {
  // l'état du snack dépend de l'heure de la requête : on le calcule à la demande, jamais à la fabrication de la page
  await connection();
  const info = await getServiceInfo(tenant);
  const onAccent = tone === 'onAccent';
  const onDark = tone === 'onDark';

  let label: string;
  let hint: string | null = null;
  let dot = onDark ? 'bg-emerald-400' : 'bg-ok';

  if (info.state === 'paused') {
    label = dict.status.paused;
    hint = dict.status.pausedHint;
    dot = onDark ? 'bg-amber-400' : 'bg-warn';
  } else if (info.state === 'closed') {
    label = dict.status.closed;
    dot = onDark ? 'bg-rose-400' : 'bg-danger';
    if (info.closure) {
      hint = fmt(dict.status.reopens, { date: formatYmd(info.closure.until, locale, 1) });
    } else if (info.next) {
      const day =
        info.next.dayOffset === 0 ? dict.status.today : info.next.dayOffset === 1 ? dict.status.tomorrow : dict.days[info.next.day];
      hint = fmt(dict.status.opensAt, { day, time: formatTimeString(info.next.time, locale) });
    }
    if (info.preorder) hint = fmt(dict.status.preorder, { when: formatWhen(new Date(info.preorder.firstSlot), tenant.timezone, locale) });
  } else {
    label = dict.status.open;
    // cuisine chargée : une fourchette honnête plutôt qu'une heure trop précise
    hint = info.showRange
      ? fmt(dict.status.pickupRange, { from: formatClock(new Date(info.readyFrom), tenant.timezone, locale), to: formatClock(new Date(info.readyTo), tenant.timezone, locale) })
      : fmt(dict.status.pickup, { time: formatClock(new Date(info.readyAt), tenant.timezone, locale) });
  }

  if (tone === 'card') {
    const chip = info.state === 'open' ? 'bg-ok-soft text-ok' : info.state === 'paused' ? 'bg-warn-soft text-warn' : 'bg-danger-soft text-danger';
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5" aria-live="polite">
        <span className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold', chip)}>
          <span className={cn('size-2 rounded-full', dot)} aria-hidden />
          {label}
          {info.state === 'open' && info.closesAt && (
            <span className="font-semibold opacity-80">· {fmt(dict.status.closesAt, { time: formatTimeString(info.closesAt, locale) })}</span>
          )}
        </span>
        {hint && (
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted">
            <Clock className="size-4 shrink-0" aria-hidden />
            {hint}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'inline-flex max-w-full items-center gap-2.5 rounded-full border px-4 py-2.5 text-sm font-semibold',
        onAccent ? 'border-accent-fg/25 bg-accent-fg/10 text-accent-fg' : onDark ? 'border-white/25 bg-black/25 text-white backdrop-blur-md' : 'border-line bg-surface text-ink',
      )}
    >
      <span className={cn('size-2.5 shrink-0 rounded-full', dot)} aria-hidden />
      <span>{label}</span>
      {info.state === 'open' && info.closesAt && (
        <span className={cn('hidden sm:inline', onAccent ? 'text-accent-fg/75' : onDark ? 'text-white/75' : 'text-muted')}>
          · {fmt(dict.status.closesAt, { time: formatTimeString(info.closesAt, locale) })}
        </span>
      )}
      {hint && (
        <span className={cn('flex items-center gap-1.5', onAccent ? 'text-accent-fg/85' : onDark ? 'text-white/85' : 'text-muted')}>
          <Clock className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{hint}</span>
        </span>
      )}
    </div>
  );
}
