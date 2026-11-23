import { Suspense } from 'react';
import { ArrowDown } from 'lucide-react';
import { loc, type Locale } from '@/i18n/config';
import type { Dict } from '@/i18n/dictionaries';
import type { PublicTenant } from '@/lib/data/tenant';
import type { Catalog } from '@/lib/catalog/types';
import { buttonClasses } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { OrderCta } from './order-cta';
import { ServiceBadge, ServiceBadgeFallback } from './service-badge';

/**
 * Le héros : un seul but, faire cliquer sur "Je passe ma commande".
 * Trois variantes (affiche, centré, dédoublé) — choisies dans l'admin, jamais dans le code.
 */
export function Hero({
  tenant,
  catalog,
  locale,
  dict,
}: {
  tenant: PublicTenant;
  catalog: Catalog;
  locale: Locale;
  dict: Dict;
}) {
  const { hero } = tenant.content;
  const variant = tenant.theme.heroVariant;
  const cta = (
    <OrderCta className={cn(buttonClasses(variant === 'poster' ? 'dark' : 'primary', 'lg'), 'group px-8 text-[17px]')}>
      {dict.hero.cta}
      <ArrowDown className="size-5 transition-transform group-hover:translate-y-0.5" aria-hidden />
    </OrderCta>
  );
  const badge = (
    <Suspense fallback={<ServiceBadgeFallback tone={variant === 'poster' ? 'onAccent' : 'surface'} />}>
      <ServiceBadge tenant={tenant} locale={locale} dict={dict} tone={variant === 'poster' ? 'onAccent' : 'surface'} />
    </Suspense>
  );
  const eyebrow = loc(hero.eyebrow, locale);
  const title = loc(hero.title, locale) || tenant.name;
  const subtitle = loc(hero.subtitle, locale);

  if (variant === 'poster') {
    return (
      <section className="bg-accent text-accent-fg">
        <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-14 md:px-6 md:py-24">
          {eyebrow && <p className="text-sm font-bold uppercase tracking-[0.16em] text-accent-fg/80">{eyebrow}</p>}
          <h1 className="heading max-w-4xl whitespace-pre-line text-[clamp(3rem,10vw,7.5rem)] leading-[0.92]">{title}</h1>
          {subtitle && <p className="max-w-xl text-lg leading-snug text-accent-fg/90 md:text-xl">{subtitle}</p>}
          <div className="flex flex-wrap items-center gap-4">
            {cta}
            {badge}
          </div>
        </div>
      </section>
    );
  }

  if (variant === 'center') {
    const names = catalog.categories.map((c) => loc(c.name, locale)).join('  ·  ');
    return (
      <section>
        <div className="mx-auto flex max-w-4xl flex-col items-center gap-7 px-4 pb-14 pt-14 text-center md:px-6 md:pb-20 md:pt-24">
          {eyebrow && <p className="text-sm font-bold uppercase tracking-[0.16em] text-accent">{eyebrow}</p>}
          <h1 className="heading whitespace-pre-line text-[clamp(2.75rem,8.5vw,6rem)] leading-[0.98]">{title}</h1>
          {subtitle && <p className="max-w-xl text-lg leading-snug text-muted md:text-xl">{subtitle}</p>}
          <div className="flex flex-wrap items-center justify-center gap-4">
            {cta}
            {badge}
          </div>
        </div>
        {names && (
          <div className="overflow-hidden bg-accent py-3.5 text-center text-sm font-bold uppercase tracking-[0.18em] text-accent-fg">
            <p className="mx-auto max-w-6xl truncate px-4">{names}</p>
          </div>
        )}
      </section>
    );
  }

  // split
  return (
    <section>
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 md:grid-cols-2 md:gap-14 md:px-6 md:py-20">
        <div className="flex flex-col items-start gap-6">
          {eyebrow && <p className="text-sm font-bold uppercase tracking-[0.16em] text-accent">{eyebrow}</p>}
          <h1 className="heading whitespace-pre-line text-[clamp(2.75rem,7vw,5.25rem)] leading-[1]">{title}</h1>
          {subtitle && <p className="max-w-md text-lg leading-snug text-muted">{subtitle}</p>}
          <div className="flex flex-wrap items-center gap-4">
            {cta}
            {badge}
          </div>
        </div>
        <div className="relative aspect-[5/4] overflow-hidden rounded-card bg-accent-soft">
          {tenant.theme.heroImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- visuel fourni par le snack
            <img src={tenant.theme.heroImageUrl} alt="" className="size-full object-cover" />
          ) : (
            <div className="grid size-full place-items-center">
              <span className="heading select-none text-[clamp(8rem,22vw,16rem)] leading-none text-accent/80">
                {tenant.name.slice(0, 1)}
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
