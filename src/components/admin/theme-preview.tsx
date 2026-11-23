import { themeToStyle, type Theme } from '@/lib/theme';
import { cn } from '@/lib/utils';

/**
 * Aperçu instantané du site avec le thème en cours d'édition. Il utilise les MÊMES variables CSS que le vrai
 * site : ce que tu vois ici est ce que le client verra.
 */
export function ThemePreview({
  theme,
  name,
  title,
  subtitle,
  eyebrow,
  cta = 'Je passe ma commande',
}: {
  theme: Theme;
  name: string;
  title: string;
  subtitle: string;
  eyebrow: string;
  cta?: string;
}) {
  const v = theme.heroVariant;
  const button = (
    <span
      className={cn(
        'inline-flex h-11 items-center rounded-btn px-6 text-[15px] font-bold',
        v === 'poster' ? 'bg-ink text-bg' : 'bg-accent text-accent-fg',
      )}
    >
      {cta}
    </span>
  );

  return (
    <div style={themeToStyle(theme)} className="overflow-hidden rounded-card border border-line bg-bg font-body text-ink shadow-sm">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <span className="flex items-center gap-2">
          {theme.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- logo en cours d'édition
            <img src={theme.logoUrl} alt="" className="size-8 rounded-[calc(var(--radius)*0.6)] object-cover" />
          ) : (
            <span className="heading grid size-8 place-items-center rounded-[calc(var(--radius)*0.6)] bg-accent text-base text-accent-fg">{name.slice(0, 1)}</span>
          )}
          <span className="heading text-lg">{name}</span>
        </span>
        <span className="hidden gap-4 text-sm font-semibold text-ink/70 sm:flex">
          <span>La carte</span>
          <span>Nos engagements</span>
          <span>Infos</span>
        </span>
        <span className="inline-flex h-9 items-center rounded-btn bg-accent px-4 text-sm font-bold text-accent-fg">Commander</span>
      </div>

      {v === 'poster' && (
        <div className="bg-accent px-5 py-9 text-accent-fg">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.16em] opacity-80">{eyebrow}</p>
          <p className="heading max-w-lg whitespace-pre-line text-[2.6rem] leading-[0.95]">{title}</p>
          <p className="mt-3 max-w-sm text-sm opacity-90">{subtitle}</p>
          <div className="mt-5">{button}</div>
        </div>
      )}
      {v === 'center' && (
        <>
          <div className="flex flex-col items-center px-5 py-9 text-center">
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.16em] text-accent">{eyebrow}</p>
            <p className="heading max-w-md whitespace-pre-line text-[2.4rem] leading-[1]">{title}</p>
            <p className="mt-3 max-w-sm text-sm text-muted">{subtitle}</p>
            <div className="mt-5">{button}</div>
          </div>
          <div className="bg-accent py-2.5 text-center text-xs font-bold uppercase tracking-[0.18em] text-accent-fg">Tacos · Burgers · Sandwichs</div>
        </>
      )}
      {v === 'split' && (
        <div className="grid grid-cols-2 items-center gap-5 px-5 py-8">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-accent">{eyebrow}</p>
            <p className="heading whitespace-pre-line text-[2rem] leading-[1]">{title}</p>
            <p className="mt-2 text-sm text-muted">{subtitle}</p>
            <div className="mt-4">{button}</div>
          </div>
          <div className="grid aspect-[5/4] place-items-center overflow-hidden rounded-card bg-accent-soft">
            {theme.heroImageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- visuel en cours d'édition
              <img src={theme.heroImageUrl} alt="" className="size-full object-cover" />
            ) : (
              <span className="heading text-8xl leading-none text-accent/80">{name.slice(0, 1)}</span>
            )}
          </div>
        </div>
      )}

      <div className="border-t border-line px-5 py-5">
        <div className="mb-4 flex gap-2">
          <span className="rounded-full bg-accent px-3.5 py-1.5 text-sm font-bold text-accent-fg">Tacos</span>
          <span className="rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm font-bold">Burgers</span>
          <span className="rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm font-bold">Boissons</span>
        </div>
        {theme.menuVariant === 'grid' ? (
          <div className="grid grid-cols-2 gap-3">
            {[
              ['Tacos 2 viandes', '8,00 €'],
              ['Burger Kebab', '8,50 €'],
            ].map(([n, p]) => (
              <div key={n} className="rounded-card border border-line bg-surface p-3.5">
                <p className="heading text-lg">{n}</p>
                <p className="mt-0.5 line-clamp-1 text-xs text-muted">Crudités, sauces, cheddar</p>
                <div className="mt-3 flex items-center justify-between">
                  <span className="font-extrabold">{p}</span>
                  <span className="grid size-8 place-items-center rounded-full bg-accent text-lg leading-none text-accent-fg">+</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid gap-x-8 sm:grid-cols-2">
            {[
              ['Tacos 2 viandes', '8,00 €'],
              ['Burger Kebab', '8,50 €'],
              ['Big Burger', '7,50 €'],
              ['Kebab', '6,50 €'],
            ].map(([n, p]) => (
              <div key={n} className="flex items-baseline gap-2 py-2">
                <span className="font-bold">{n}</span>
                <span className="mb-1 min-w-4 flex-1 self-end border-b-2 border-dotted border-line" />
                <span className="font-extrabold text-accent">{p}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
