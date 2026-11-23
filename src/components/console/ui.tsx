import type { ReactNode } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Info, OctagonAlert } from 'lucide-react';
import type { Alert } from '@/lib/data/platform';
import { cn, formatPrice } from '@/lib/utils';
import { Badge } from '@/components/ui/field';

export const eur = (cents: number) => formatPrice(cents, 'fr');

/** « il y a 3 min », « il y a 2 h », « il y a 5 j » (page dynamique : l'heure est celle de la requête). */
export function ago(iso: string | null | undefined): string {
  if (!iso) return 'jamais';
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'à l’instant';
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
  return `il y a ${Math.floor(s / 86400)} j`;
}

/** Vrai si l'instant est plus récent que `ms` millisecondes (sert à savoir si un écran de service est connecté). */
export const isRecent = (iso: string | null | undefined, ms: number): boolean => Boolean(iso) && Date.now() - new Date(iso!).getTime() < ms;

/** Vrai si la date est passée. */
export const isPast = (iso: string | null | undefined): boolean => Boolean(iso) && new Date(iso!).getTime() < Date.now();

export const STATUS_LABEL: Record<string, { label: string; tone: 'ok' | 'warn' | 'danger' | 'neutral' | 'accent' }> = {
  live: { label: 'En ligne', tone: 'ok' },
  draft: { label: 'Brouillon', tone: 'neutral' },
  pending_review: { label: 'À valider', tone: 'warn' },
  suspended: { label: 'Suspendu', tone: 'danger' },
};

export function TenantStatus({ status }: { status: string }) {
  const s = STATUS_LABEL[status] ?? { label: status, tone: 'neutral' as const };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export const ORDER_STATUS: Record<string, { label: string; tone: 'ok' | 'warn' | 'danger' | 'neutral' | 'accent' }> = {
  awaiting_payment: { label: 'À encaisser', tone: 'warn' },
  preparing: { label: 'En préparation', tone: 'accent' },
  ready: { label: 'Prête', tone: 'ok' },
  completed: { label: 'Remise', tone: 'neutral' },
  cancelled: { label: 'Annulée', tone: 'danger' },
  expired: { label: 'Expirée', tone: 'neutral' },
};

/** Petit histogramme (une barre par jour) pour comparer les snacks d'un coup d'œil. */
export function Spark({ values, className }: { values: number[]; className?: string }) {
  const max = Math.max(1, ...values);
  return (
    <span className={cn('flex h-8 items-end gap-[2px]', className)} aria-hidden>
      {values.map((v, i) => (
        <span key={i} className={cn('w-[5px] rounded-sm', i === values.length - 1 ? 'bg-accent' : 'bg-ink/25')} style={{ height: `${Math.max(v > 0 ? 12 : 4, (v / max) * 100)}%` }} />
      ))}
    </span>
  );
}

const SEV = {
  critical: { icon: OctagonAlert, box: 'border-danger/40 bg-danger-soft', text: 'text-danger', label: 'Critique' },
  warning: { icon: AlertTriangle, box: 'border-warn/40 bg-warn-soft', text: 'text-warn', label: 'À surveiller' },
  info: { icon: Info, box: 'border-line bg-bg', text: 'text-muted', label: 'Info' },
} as const;

export function AlertList({ alerts, empty = true }: { alerts: Alert[]; empty?: boolean }) {
  if (alerts.length === 0) {
    return empty ? (
      <p className="flex items-center gap-3 rounded-card border border-ok/30 bg-ok-soft px-4 py-3.5 text-[15px] font-semibold text-ok">
        <CheckCircle2 className="size-5 shrink-0" aria-hidden />
        Tout va bien : aucun problème détecté en ce moment.
      </p>
    ) : null;
  }
  return (
    <ul className="space-y-2.5">
      {alerts.map((a) => {
        const s = SEV[a.severity];
        const Icon = s.icon;
        return (
          <li key={a.id}>
            <Link href={a.href} className={cn('flex items-start gap-3 rounded-card border px-4 py-3.5 transition hover:brightness-[0.98]', s.box)}>
              <Icon className={cn('mt-0.5 size-5 shrink-0', s.text)} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2">
                  <span className="text-[15px] font-bold">{a.title}</span>
                  {a.tenantName && <span className="rounded-full bg-surface/80 px-2 py-0.5 text-xs font-bold">{a.tenantName}</span>}
                </span>
                <span className="mt-0.5 block text-sm text-ink/80">{a.detail}</span>
              </span>
              <span className={cn('shrink-0 text-xs font-bold uppercase tracking-wide', s.text)}>{s.label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return <th className={cn('px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-muted', className)}>{children}</th>;
}
export function Td({ children, className }: { children?: ReactNode; className?: string }) {
  return <td className={cn('px-4 py-3 align-middle text-[14.5px]', className)}>{children}</td>;
}
