import { AtSign, MapPin, Navigation, Phone } from 'lucide-react';
import { loc, type Locale } from '@/i18n/config';
import type { Dict } from '@/i18n/dictionaries';
import type { PublicTenant } from '@/lib/data/tenant';
import { ENGAGEMENT_GLYPHS } from './engagement-icon';
import { HoursList } from './hours-list';

export function Engagements({ tenant, locale }: { tenant: PublicTenant; locale: Locale }) {
  const { engagements, engagementsTitle } = tenant.content;
  if (engagements.length === 0) return null;
  return (
    <section id="engagements" className="scroll-mt-20 border-y border-line bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-14 md:px-6 md:py-20">
        <h2 className="heading mb-8 text-3xl md:text-4xl">{loc(engagementsTitle, locale)}</h2>
        <ul className="grid gap-4 md:grid-cols-3">
          {engagements.map((e, i) => {
            const Icon = ENGAGEMENT_GLYPHS[e.icon];
            return (
              <li key={i} className="rounded-card border border-line bg-bg p-6">
                <span className="mb-4 grid size-12 place-items-center rounded-full bg-accent-soft text-accent">
                  <Icon className="size-6" aria-hidden />
                </span>
                <h3 className="heading mb-1.5 text-xl">{loc(e.title, locale)}</h3>
                <p className="text-[15px] leading-relaxed text-muted">{loc(e.text, locale)}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

export function InfoSection({ tenant, locale, dict }: { tenant: PublicTenant; locale: Locale; dict: Dict }) {
  const mapsHref =
    tenant.mapsUrl ||
    (tenant.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(tenant.address)}` : null);
  const handle = tenant.instagram?.replace(/^@/, '');
  const tel = tenant.phone?.replace(/[^\d+]/g, '');

  return (
    <section id="infos" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 md:px-6 md:py-20">
      <h2 className="heading mb-8 text-3xl md:text-4xl">{dict.info.title}</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-card border border-line bg-surface p-6">
          <h3 className="heading mb-4 text-xl">{dict.info.hours}</h3>
          <HoursList hours={tenant.openingHours} timeZone={tenant.timezone} locale={locale} dict={dict} />
        </div>
        <div className="flex flex-col gap-4">
          <div className="rounded-card border border-line bg-surface p-6">
            <h3 className="heading mb-3 text-xl">{dict.info.address}</h3>
            {tenant.address ? (
              <>
                <p className="flex items-start gap-2 text-[15px] leading-snug">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                  {tenant.address}
                </p>
                {mapsHref && (
                  <a
                    href={mapsHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-4 inline-flex items-center gap-2 rounded-btn border border-line px-4 py-2.5 text-sm font-bold transition hover:border-ink/30"
                  >
                    <Navigation className="size-4" aria-hidden />
                    {dict.info.openMaps}
                  </a>
                )}
              </>
            ) : (
              <p className="text-muted">—</p>
            )}
          </div>
          {(tenant.phone || handle) && (
            <div className="rounded-card border border-line bg-surface p-6">
              <h3 className="heading mb-3 text-xl">{dict.info.contact}</h3>
              <div className="flex flex-wrap gap-2">
                {tenant.phone && tel && (
                  <a href={`tel:${tel}`} className="inline-flex items-center gap-2 rounded-btn bg-accent px-4 py-2.5 text-sm font-bold text-accent-fg transition hover:brightness-95">
                    <Phone className="size-4" aria-hidden />
                    {tenant.phone}
                  </a>
                )}
                {handle && (
                  <a
                    href={`https://instagram.com/${encodeURIComponent(handle)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-btn border border-line px-4 py-2.5 text-sm font-bold transition hover:border-ink/30"
                  >
                    <AtSign className="size-4" aria-hidden />
                    @{handle}
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function SiteFooter({ tenant, dict }: { tenant: PublicTenant; dict: Dict }) {
  return (
    <footer className="mt-auto border-t border-line bg-surface">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm text-muted md:flex-row md:items-center md:justify-between md:px-6">
        <p>
          © {tenant.name} · {dict.footer.rights}
        </p>
        <p>
          {tenant.isDemo ? dict.common.demo + ' · ' : ''}
          {dict.footer.poweredBy} <span className="font-bold text-ink">Winorder</span>
        </p>
      </div>
    </footer>
  );
}
