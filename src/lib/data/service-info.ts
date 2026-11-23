import 'server-only';
import type { Localized } from '@/i18n/config';
import { activeClosure, estimateReady, openStatus, type DayKey } from '@/lib/service';
import { getPlatformSettings } from './platform';
import { getQueueCount } from './site';
import type { PublicTenant } from './tenant';

export type ServiceInfo = {
  state: 'open' | 'closed' | 'paused';
  /** pause décidée par le snack (ou son opérateur) ou par la plateforme entière */
  reason: 'tenant' | 'platform' | null;
  /** raison de la pause, écrite par le snack ou l'opérateur */
  message: Localized | null;
  closesAt: string | null;
  /** fermeture exceptionnelle en cours (dernier jour inclus, YYYY-MM-DD) */
  closure: { until: string; reason: Localized | null } | null;
  next: { day: DayKey; time: string; dayOffset: number } | null;
  /** heure de retrait annoncée (ISO) et délai en minutes */
  readyAt: string;
  minutes: number;
};

/** État du snack à l'instant T : ouvert / fermé / en pause + délai de retrait estimé. Toujours frais. */
export async function getServiceInfo(
  tenant: Pick<PublicTenant, 'id' | 'timezone' | 'openingHours' | 'closures' | 'settings'>,
): Promise<ServiceInfo> {
  const [queueCount, platform] = await Promise.all([getQueueCount(tenant.id), getPlatformSettings()]); // attend le requête → l'heure ci-dessous est celle de la requête
  const now = new Date();
  const closure = activeClosure(tenant.closures, tenant.timezone, now);
  const status = openStatus(tenant.openingHours, tenant.timezone, now);
  const { readyAt, minutes } = estimateReady({
    now,
    prepMinutes: tenant.settings.prepMinutes,
    extraMinutesPerOrder: tenant.settings.extraMinutesPerOrder,
    rushExtraMinutes: tenant.settings.rushExtraMinutes,
    queueCount,
  });

  const state: ServiceInfo['state'] = platform.orderingPaused || !tenant.settings.orderingEnabled ? 'paused' : status.isOpen && !closure ? 'open' : 'closed';
  return {
    state,
    reason: platform.orderingPaused ? 'platform' : !tenant.settings.orderingEnabled ? 'tenant' : null,
    message: !platform.orderingPaused && !tenant.settings.orderingEnabled ? tenant.settings.pauseMessage : null,
    closesAt: !closure && status.isOpen && status.hasHours ? status.closesAt : null,
    closure: closure ? { until: closure.to, reason: closure.reason } : null,
    next: !closure && !status.isOpen ? status.next : null,
    readyAt: readyAt.toISOString(),
    minutes,
  };
}
