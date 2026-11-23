import { Clock } from 'lucide-react';
import type { Locale } from '@/i18n/config';
import { fmt, type Dict } from '@/i18n/dictionaries';
import { getServiceInfo } from '@/lib/data/service-info';
import type { PublicTenant } from '@/lib/data/tenant';
import { formatClock, formatTimeString, formatYmd } from '@/lib/service';
import { cn } from '@/lib/utils';

export function ServiceBadgeFallback({ tone = 'surface' }: { tone?: 'surface' | 'onAccent' }) {
  return (
    <div
      className={cn(
        'h-11 w-64 animate-pulse rounded-full',
        tone === 'onAccent' ? 'bg-accent-fg/15' : 'bg-ink/[0.07]',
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
  tone?: 'surface' | 'onAccent';
}) {
  const info = await getServiceInfo(tenant);
  const onAccent = tone === 'onAccent';

  let label: string;
  let hint: string | null = null;
  let dot = 'bg-ok';

  if (info.state === 'paused') {
    label = dict.status.paused;
    hint = dict.status.pausedHint;
    dot = 'bg-warn';
  } else if (info.state === 'closed') {
    label = dict.status.closed;
    dot = 'bg-danger';
    if (info.closure) {
      hint = fmt(dict.status.reopens, { date: formatYmd(info.closure.until, locale, 1) });
    } else if (info.next) {
      const day =
        info.next.dayOffset === 0 ? dict.status.today : info.next.dayOffset === 1 ? dict.status.tomorrow : dict.days[info.next.day];
      hint = fmt(dict.status.opensAt, { day, time: formatTimeString(info.next.time, locale) });
    }
  } else {
    label = dict.status.open;
    hint = fmt(dict.status.pickup, { time: formatClock(new Date(info.readyAt), tenant.timezone, locale) });
  }

  return (
    <div
      className={cn(
        'inline-flex max-w-full items-center gap-2.5 rounded-full border px-4 py-2.5 text-sm font-semibold',
        onAccent ? 'border-accent-fg/25 bg-accent-fg/10 text-accent-fg' : 'border-line bg-surface text-ink',
      )}
    >
      <span className={cn('size-2.5 shrink-0 rounded-full', dot)} aria-hidden />
      <span>{label}</span>
      {info.state === 'open' && info.closesAt && (
        <span className={cn('hidden sm:inline', onAccent ? 'text-accent-fg/75' : 'text-muted')}>
          · {fmt(dict.status.closesAt, { time: formatTimeString(info.closesAt, locale) })}
        </span>
      )}
      {hint && (
        <span className={cn('flex items-center gap-1.5', onAccent ? 'text-accent-fg/85' : 'text-muted')}>
          <Clock className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{hint}</span>
        </span>
      )}
    </div>
  );
}
