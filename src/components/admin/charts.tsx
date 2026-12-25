import { cn, formatPrice } from '@/lib/utils';

/** Histogramme léger en SVG/HTML (pas de bibliothèque) : la valeur la plus haute est mise en avant. */
export function BarChart({
  data,
  format = (v) => String(v),
  height = 180,
  highlight = 'max',
}: {
  data: { label: string; value: number; sub?: string }[];
  format?: (value: number) => string;
  height?: number;
  highlight?: 'max' | 'last' | 'none';
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const top = data.reduce((best, d, i) => (d.value > (data[best]?.value ?? 0) ? i : best), 0);
  const marked = highlight === 'max' ? top : highlight === 'last' ? data.length - 1 : -1;
  const dense = data.length > 14;

  return (
    <div role="img" aria-label="Graphique" className="w-full">
      <div className="flex items-end gap-1.5" style={{ height }}>
        {data.map((d, i) => {
          const h = Math.max(d.value > 0 ? 4 : 1, Math.round((d.value / max) * (height - 28)));
          return (
            <div key={`${d.label}-${i}`} className="group relative flex min-w-0 flex-1 flex-col items-center justify-end" style={{ height }}>
              <span className="pointer-events-none absolute -top-1 z-10 -translate-y-full whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs font-bold text-bg opacity-0 transition group-hover:opacity-100">
                {d.sub ? `${d.sub} · ` : ''}
                {format(d.value)}
              </span>
              <div
                className={cn('w-full rounded-t-[6px] transition', i === marked ? 'bg-accent' : 'bg-accent/25 group-hover:bg-accent/60')}
                style={{ height: h }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-1.5">
        {data.map((d, i) => (
          <span key={`${d.label}-l-${i}`} className={cn('min-w-0 flex-1 truncate text-center text-xs font-semibold text-muted', dense && i % 2 === 1 && 'invisible')}>
            {d.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function ShareBar({ items }: { items: { label: string; value: number; display: string }[] }) {
  const total = items.reduce((n, i) => n + i.value, 0);
  const colors = ['bg-accent', 'bg-ink/70', 'bg-ok', 'bg-warn'];
  return (
    <div>
      <div className="flex h-3 overflow-hidden rounded-full bg-ink/[0.07]">
        {items.map((i, idx) =>
          i.value > 0 ? <div key={i.label} className={colors[idx % colors.length]} style={{ width: `${(i.value / total) * 100}%` }} /> : null,
        )}
      </div>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {items.map((i, idx) => (
          <li key={i.label} className="flex items-center justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-center gap-2 font-semibold">
              <span className={cn('size-2.5 shrink-0 rounded-full', colors[idx % colors.length])} aria-hidden />
              {i.label}
            </span>
            <span className="shrink-0 whitespace-nowrap tabular-nums text-muted">
              {i.display}
              {total > 0 && <span className="ml-1.5 font-bold text-ink">{Math.round((i.value / total) * 100)} %</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const euro = (cents: number) => formatPrice(cents, 'fr');
