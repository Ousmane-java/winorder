import 'server-only';
import type { Localized } from '@/i18n/config';
import { computePreorderSlots, preorderPayments } from '@/lib/schedule';
import { activeClosure, estimateKitchen, openStatus, type DayKey } from '@/lib/service';
import { getKitchenLoad } from './kitchen-load';
import { getPlatformSettings } from './platform';
import type { PublicTenant } from './tenant';

export type ServiceInfo = {
  state: 'open' | 'closed' | 'paused';
  /** pause décidée par le snack (ou son opérateur) ou par la plateforme entière */
  reason: 'tenant' | 'platform' | null;
  /** raison de la pause, écrite par le snack ou l'opérateur */
  message: Localized | null;
  closesAt: string | null;
  /** fermé, mais on peut commander : premier retrait possible (ISO) au prochain jour d'ouverture */
  preorder: { firstSlot: string } | null;
  /** fermeture exceptionnelle en cours (dernier jour inclus, YYYY-MM-DD) */
  closure: { until: string; reason: Localized | null } | null;
  next: { day: DayKey; time: string; dayOffset: number } | null;
  /** heure de retrait annoncée (ISO) et délai en minutes */
  readyAt: string;
  minutes: number;
  /** fourchette annoncée quand la cuisine est chargée (ISO) */
  readyFrom: string;
  readyTo: string;
  showRange: boolean;
  /** commandes en préparation devant la cuisine */
  queue: number;
};

/** État du snack à l'instant T : ouvert / fermé / en pause + délai de retrait estimé. Toujours frais. */
export async function getServiceInfo(
  tenant: Pick<PublicTenant, 'id' | 'timezone' | 'openingHours' | 'closures' | 'settings'>,
): Promise<ServiceInfo> {
  const [load, platform] = await Promise.all([getKitchenLoad(tenant.id, tenant.settings.scheduleReleaseMinutes), getPlatformSettings()]); // attend la requête → l'heure ci-dessous est celle de la requête
  const now = new Date();
  const closure = activeClosure(tenant.closures, tenant.timezone, now);
  const status = openStatus(tenant.openingHours, tenant.timezone, now);
  const { readyAt, minutes, from, to, showRange } = estimateKitchen({
    now,
    prepMinutes: tenant.settings.prepMinutes,
    extraMinutesPerOrder: tenant.settings.extraMinutesPerOrder,
    rushExtraMinutes: tenant.settings.rushExtraMinutes,
    queueCount: load.queueCount,
    observedMinutes: load.observedMinutes,
  });

  const state: ServiceInfo['state'] = platform.orderingPaused || !tenant.settings.orderingEnabled ? 'paused' : status.isOpen && !closure ? 'open' : 'closed';
  // fermé : peut-on commander pour le prochain jour d'ouverture ? (la capacité est vérifiée au choix du créneau)
  const first =
    state === 'closed' && preorderPayments(tenant.settings)
      ? computePreorderSlots({
          now,
          timeZone: tenant.timezone,
          hours: tenant.openingHours,
          closures: tenant.closures,
          slotMinutes: tenant.settings.scheduleSlotMinutes,
          minLeadMinutes: tenant.settings.scheduleMinLeadMinutes,
          capacity: 0,
          usage: {},
        })[0]
      : undefined;
  return {
    state,
    preorder: first ? { firstSlot: first.start } : null,
    reason: platform.orderingPaused ? 'platform' : !tenant.settings.orderingEnabled ? 'tenant' : null,
    message: !platform.orderingPaused && !tenant.settings.orderingEnabled ? tenant.settings.pauseMessage : null,
    closesAt: !closure && status.isOpen && status.hasHours ? status.closesAt : null,
    closure: closure ? { until: closure.to, reason: closure.reason } : null,
    next: !closure && !status.isOpen ? status.next : null,
    readyAt: readyAt.toISOString(),
    minutes,
    readyFrom: from.toISOString(),
    readyTo: to.toISOString(),
    showRange,
    queue: load.queueCount,
  };
}
