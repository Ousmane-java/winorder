import { AtSign, MapPin, Phone } from 'lucide-react';
import type { Locale } from '@/i18n/config';
import { getDesignDict } from '@/i18n/design';
import type { Dict } from '@/i18n/dictionaries';
import type { PublicTenant } from '@/lib/data/tenant';
import { getDomainConfig } from '@/lib/domains/config';
import { LEGAL_LABELS } from '@/lib/legal/texts';
import { SiteLink } from './site-link';

/** Pied de page : nom de la marque en grand, navigation, coordonnées, liens légaux (dont allergènes), mention TTC et signature Winorder. */
export function MaisonFooter({ tenant, dict, locale }: { tenant: PublicTenant; dict: Dict; locale: Locale }) {
  const d = getDesignDict(locale);
  const t = d.maison;
  const bothModes = tenant.settings.acceptDineIn && tenant.settings.acceptTakeaway;
  const l = LEGAL_LABELS[locale];
  const handle = tenant.instagram?.replace(/^@/, '');
  const tel = tenant.phone?.replace(/[^\d+]/g, '');
  // adresse complète : sur le domaine propre d'un restaurant, « / » mènerait à son site et non à Winorder
  const winorderUrl = (getDomainConfig().siteOrigin ?? '') + (locale === 'en' ? '/en' : '/');
  const hasStory = Boolean(tenant.content.hero.subtitle.fr) || tenant.content.engagements.length > 0;
  const nav = [
    ['#menu', t.nav.menu],
    ...(hasStory ? [['#histoire', t.nav.story]] : []),
    ['#infos', t.nav.info],
  ] as const;
  const legal = [
    ['/allergenes', dict.footer.allergens],
    ['/mentions-legales', dict.footer.legal],
    ['/cgv', locale === 'en' ? 'Terms' : 'CGV'],
    ['/confidentialite', locale === 'en' ? 'Privacy' : 'Confidentialité'],
  ] as const;
  const linkCls = 'inline-flex min-h-9 items-center text-[15px] text-white/75 underline-offset-4 transition hover:text-white hover:underline';

  return (
    <footer className="mt-auto bg-[var(--c-deep)] text-white">
      <div className="mx-auto max-w-6xl px-5 pb-8 pt-20 md:px-6 md:pt-28">
        <p className="heading text-balance text-[clamp(2.6rem,9vw,7rem)] leading-[0.95] text-white">
          <SiteLink label={`${tenant.name} — ${t.nav.home}`} className="transition hover:opacity-80">
            {tenant.name}
          </SiteLink>
        </p>
        <p className="mt-4 max-w-md text-white/70">{t.footer.tagline}</p>

        <div className="mt-14 grid gap-10 border-t border-white/15 pt-10 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.3fr]">
          <nav aria-label={t.footer.nav}>
            <p className="mb-3 text-[0.72rem] font-bold uppercase tracking-[0.22em] text-[var(--c-accent-light)]">{t.footer.nav}</p>
            <ul>
              {nav.map(([href, label]) => (
                <li key={href}>
                  <SiteLink path={href} className={linkCls}>
                    {label}
                  </SiteLink>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label={l.notice}>
            <p className="mb-3 text-[0.72rem] font-bold uppercase tracking-[0.22em] text-[var(--c-accent-light)]">{t.footer.legal}</p>
            <ul>
              {legal.map(([href, label]) => (
                <li key={href}>
                  <SiteLink path={href} className={linkCls}>
                    {label}
                  </SiteLink>
                </li>
              ))}
            </ul>
          </nav>
          {(tenant.address || tenant.phone || handle) && (
            <div>
              <p className="mb-3 text-[0.72rem] font-bold uppercase tracking-[0.22em] text-[var(--c-accent-light)]">{dict.info.contact}</p>
              <ul className="space-y-2 text-[15px] text-white/80">
                {tenant.address && (
                  <li className="flex gap-2.5">
                    <MapPin className="mt-0.5 size-4 shrink-0 text-white/50" aria-hidden />
                    {tenant.address}
                  </li>
                )}
                {tenant.phone && tel && (
                  <li>
                    <a href={`tel:${tel}`} className="inline-flex min-h-9 items-center gap-2.5 hover:text-white">
                      <Phone className="size-4 shrink-0 text-white/50" aria-hidden />
                      {tenant.phone}
                    </a>
                  </li>
                )}
                {handle && (
                  <li>
                    <a href={`https://instagram.com/${encodeURIComponent(handle)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-2.5 hover:text-white">
                      <AtSign className="size-4 shrink-0 text-white/50" aria-hidden />@{handle}
                    </a>
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>

        <div className="mt-12 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-white/15 pt-6 text-[13px] text-white/60">
          <p>
            © {tenant.name} · {dict.footer.rights} · {bothModes ? d.footer.ttc : d.footer.ttcOnly}
          </p>
          <p lang="en">
            {tenant.isDemo ? 'Demo · ' : ''}
            Powered by{' '}
            <a href={winorderUrl} target="_blank" rel="noopener" className="font-semibold text-white/80 underline underline-offset-4 transition hover:text-white">
              Winorder
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
