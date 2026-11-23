import { Info, OctagonAlert, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

type Item = { id: string; level: 'info' | 'warning' | 'critical'; title: string; body: string | null };

const STYLE = {
  info: { box: 'border-line bg-surface', icon: Info, tone: 'text-accent' },
  warning: { box: 'border-warn/40 bg-warn-soft', icon: TriangleAlert, tone: 'text-warn' },
  critical: { box: 'border-danger/40 bg-danger-soft', icon: OctagonAlert, tone: 'text-danger' },
} as const;

/** Messages de l'opérateur Winorder affichés en haut de l'espace du snack (maintenance, nouveauté, rappel d'échéance). */
export function AnnouncementBanner({ items }: { items: Item[] }) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-2" role="region" aria-label="Messages de Winorder">
      {items.map((a) => {
        const s = STYLE[a.level];
        const Icon = s.icon;
        return (
          <p key={a.id} className={cn('flex items-start gap-3 rounded-card border px-4 py-3 text-[14.5px]', s.box)}>
            <Icon className={cn('mt-0.5 size-5 shrink-0', s.tone)} aria-hidden />
            <span>
              <strong className="block">{a.title}</strong>
              {a.body && <span className="text-ink/80">{a.body}</span>}
            </span>
          </p>
        );
      })}
    </div>
  );
}
