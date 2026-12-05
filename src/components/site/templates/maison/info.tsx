import type { CSSProperties } from 'react';
import { AtSign, Bike, ExternalLink, MapPin, Navigation, Phone } from 'lucide-react';
import type { Locale } from '@/i18n/config';
import { getDesignDict } from '@/i18n/design';
import type { Dict } from '@/i18n/dictionaries';
import { platformName } from '@/lib/data/delivery';
import type { PublicTenant } from '@/lib/data/tenant';
import { HoursList } from '../../hours-list';
import { btn } from './button-styles';
import { SectionHead } from './ui';

/** Infos pratiques : horaires, adresse avec itinéraire, téléphone, réseau social et plateformes de livraison. */
export function MaisonInfo({ tenant, locale, dict }: { tenant: PublicTenant; locale: Locale; dict: Dict }) {
  const t = getDesignDict(locale).maison;
  const mapsHref = tenant.mapsUrl || (tenant.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(tenant.address)}` : null);
  const handle = tenant.instagram?.replace(/^@/, '');
  const tel = tenant.phone?.replace(/[^\d+]/g, '');
  const hasHours = Object.values(tenant.openingHours).some((r) => r && r.length > 0);
  const hasContact = Boolean(tenant.address || tenant.phone || handle);
  const hasDelivery = tenant.deliveryLinks.length > 0;
  if (!hasHours && !hasContact && !hasDelivery) return null;

  return (
    <section id="infos" aria-labelledby="infos-title" className="scroll-mt-24 py-24 md:py-32">
      <div className="mx-auto max-w-6xl px-5 md:px-6">
        <div className="mz-rv">
          <SectionHead id="infos-title" eyebrow={t.info.eyebrow} title={t.info.title} />
        </div>
        <div className="mt-12 grid gap-5 lg:grid-cols-2 lg:gap-6">
          {hasHours && (
            <div className="mz-rv rounded-[var(--radius)] border border-line bg-surface p-7 shadow-card md:p-9">
              <h3 className="heading mb-4 text-2xl">{dict.info.hours}</h3>
              <HoursList hours={tenant.openingHours} timeZone={tenant.timezone} locale={locale} dict={dict} />
            </div>
          )}
          <div className="flex flex-col gap-5 lg:gap-6">
            {hasContact && (
              <div className="mz-rv rounded-[var(--radius)] border border-line bg-surface p-7 shadow-card md:p-9" style={{ '--d': '100ms' } as CSSProperties}>
                {tenant.address && (
                  <>
                    <h3 className="heading mb-3 flex items-center gap-2.5 text-2xl">
                      <MapPin className="size-5 text-accent-ink" aria-hidden />
                      {dict.info.address}
                    </h3>
                    <p className="text-[17px] leading-snug">{tenant.address}</p>
                  </>
                )}
                <div className="mt-5 flex flex-wrap gap-2.5">
                  {mapsHref && (
                    <a href={mapsHref} target="_blank" rel="noopener noreferrer" className={btn('primary', '!min-h-11 !px-5 !text-[14px]')}>
                      <Navigation className="size-4" aria-hidden />
                      {dict.info.openMaps}
                    </a>
                  )}
                  {tenant.phone && tel && (
                    <a href={`tel:${tel}`} className={btn('outline', '!min-h-11 !px-5 !text-[14px]')}>
                      <Phone className="size-4" aria-hidden />
                      {tenant.phone}
                    </a>
                  )}
                  {handle && (
                    <a href={`https://instagram.com/${encodeURIComponent(handle)}`} target="_blank" rel="noopener noreferrer" className={btn('outline', '!min-h-11 !px-5 !text-[14px]')}>
                      <AtSign className="size-4" aria-hidden />@{handle}
                    </a>
                  )}
                </div>
              </div>
            )}
            {hasDelivery && (
              <div className="mz-rv rounded-[var(--radius)] border border-line bg-surface p-7 shadow-card md:p-9" style={{ '--d': '180ms' } as CSSProperties}>
                <h3 className="heading mb-1.5 flex items-center gap-2.5 text-2xl">
                  <Bike className="size-5 text-accent-ink" aria-hidden />
                  {t.info.delivery}
                </h3>
                <p className="text-[15px] text-muted">{t.info.deliveryText}</p>
                <div className="mt-4 flex flex-wrap gap-2.5">
                  {tenant.deliveryLinks.map((l) => (
                    <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className={btn('outline', '!min-h-11 !px-5 !text-[14px]')}>
                      {platformName(l)}
                      <ExternalLink className="size-3.5 opacity-60" aria-hidden />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
