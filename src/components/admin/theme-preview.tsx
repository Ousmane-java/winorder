import { Plus, ShoppingBag } from 'lucide-react';
import type { TemplateKey } from '@/lib/design/templates';
import { themeToStyle, type Theme } from '@/lib/theme';
import { splitTitle } from '@/lib/design/title';
import { cn } from '@/lib/utils';

const ROWS = [
  ['Tacos 2 viandes', '2 viandes au choix, crudités, sauces', '8,00 €'],
  ['Burger Kebab', 'Crudités, kebab, steak, cheddar', '8,50 €'],
];

/**
 * Aperçu instantané du site (accueil sur mobile) avec le gabarit et le kit de marque en cours d'édition.
 * Il utilise les MÊMES variables CSS que le vrai site (themeToStyle) : ce qu'on voit ici est ce que le client verra.
 */
export function ThemePreview({
  theme,
  template,
  name,
  title,
  eyebrow,
  className,
}: {
  theme: Theme;
  template: TemplateKey;
  name: string;
  /** l'accroche (grand titre de l'accueil) */
  title?: string;
  eyebrow: string;
  subtitle?: string;
  className?: string;
}) {
  const { pre, em, post } = splitTitle(title?.trim() || name);
  return (
    <div
      style={themeToStyle(theme, template)}
      className={cn('mx-auto w-full max-w-[370px] overflow-hidden rounded-[34px] border-[7px] border-[#16181a] bg-bg font-body text-ink shadow-xl', className)}
      aria-label="Aperçu du site"
      role="img"
    >
      <div className="relative h-[290px] overflow-hidden bg-[var(--c-deep)] text-white">
        {theme.heroImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- couverture en cours d'édition
          <img src={theme.heroImageUrl} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          <div className="absolute inset-0" style={{ background: 'radial-gradient(70% 80% at 85% 8%, color-mix(in srgb, var(--c-accent) 85%, transparent), transparent 62%), var(--c-deep)' }} />
        )}
        <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, color-mix(in srgb, var(--c-deep) 78%, transparent), color-mix(in srgb, var(--c-deep) 55%, transparent) 45%, color-mix(in srgb, var(--c-deep) 90%, transparent))' }} />
        <div className="absolute inset-x-2.5 top-2.5 flex items-center justify-between rounded-full bg-surface/95 py-1.5 pl-3 pr-1.5 text-ink shadow-card">
          <span className="heading truncate text-[15px] leading-none">{name}</span>
          <span className="grid size-7 place-items-center rounded-full border border-ink/15">
            <ShoppingBag className="size-3.5" aria-hidden />
          </span>
        </div>
        <div className="absolute inset-x-0 top-[68px] px-4 text-center">
          {eyebrow && <p className="mb-2 text-[8px] font-bold uppercase tracking-[0.2em] text-white/80">{eyebrow}</p>}
          <p className="heading text-balance text-[2rem] leading-[0.95]">
            {pre}
            <em className="font-normal italic text-[var(--c-accent-light)]">{em}</em>
            {post}
          </p>
          <div className="mt-4 flex items-center justify-center gap-2">
            <span className="rounded-full bg-accent px-3.5 py-2 text-[10px] font-bold text-accent-fg">Commander maintenant</span>
            <span className="rounded-full border border-white/50 bg-white/10 px-3 py-2 text-[10px] font-bold">Voir la carte</span>
          </div>
        </div>
      </div>

      <div className="flex gap-4 overflow-hidden whitespace-nowrap bg-accent py-2.5 text-[15px] italic text-accent-fg">
        <span className="heading pl-3">Tacos</span><span aria-hidden>✦</span>
        <span className="heading">Burgers</span><span aria-hidden>✦</span>
        <span className="heading">Sandwichs</span>
      </div>

      <div className="space-y-3 p-3.5">
        {ROWS.map(([n, d, p]) => (
          <div key={n} className="flex gap-3">
            <div className="min-w-0 flex-1">
              <p className="heading text-[14px] leading-snug">{n}</p>
              <p className="line-clamp-1 text-[11px] text-muted">{d}</p>
              <p className="mt-1 text-[13px] font-bold">{p}</p>
            </div>
            <span className="relative grid size-[58px] shrink-0 place-items-center rounded-card bg-accent-soft">
              <span className="heading text-xl text-accent-ink">{n.slice(0, 1)}</span>
              <span className="absolute -bottom-1.5 -right-1.5 grid size-6 place-items-center rounded-full bg-accent text-accent-fg shadow-pop">
                <Plus className="size-3.5" aria-hidden />
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
