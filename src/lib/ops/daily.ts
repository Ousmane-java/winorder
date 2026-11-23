import 'server-only';
import { audit } from '@/lib/audit';
import { expireStaleOrders } from '@/lib/data/board';
import { businessDate } from '@/lib/service';
import { expireStaleOnlineOrders } from '@/lib/payments/orders';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

/** Durée de conservation des données personnelles des commandes (RGPD) ; réglable par ORDER_RETENTION_DAYS (minimum 30). */
const retentionDays = () => Math.max(30, Number(process.env.ORDER_RETENTION_DAYS) || 365);

/**
 * Maintenance quotidienne, sûre à relancer à tout moment :
 * 1. fait expirer les commandes oubliées de tous les snacks ;
 * 2. passe en « impayé » les abonnements dont l'échéance est dépassée ;
 * 3. envoie un rappel (message dans l'espace du snack) 3 jours avant l'échéance puis tous les 5 jours de retard ;
 * 4. anonymise les données personnelles des commandes anciennes.
 */
export async function runDailyMaintenance(opts: { by: string }): Promise<{ summary: string }> {
  const admin = createSupabaseAdminClient();
  const today = businessDate(new Date(), 'Europe/Paris');

  const { data: tenants } = await admin.from('tenants').select('id, slug, counter_expiry_minutes').eq('status', 'live');
  for (const t of tenants ?? []) {
    await expireStaleOrders(t.id, t.counter_expiry_minutes);
    await expireStaleOnlineOrders(t.id);
  }

  let pastDue = 0;
  let reminders = 0;
  const { data: bills } = await admin.from('tenant_billing').select('*, tenants(name, is_demo)').in('status', ['active', 'past_due']).not('next_billing_at', 'is', null);
  for (const b of bills ?? []) {
    const tenant = b.tenants as unknown as { name: string; is_demo: boolean } | null;
    if (!tenant || tenant.is_demo || !b.next_billing_at) continue;
    const due = b.monthly_cents + b.marketing_monthly_cents;
    if (due === 0) continue;
    const days = Math.round((Date.parse(b.next_billing_at) - Date.parse(today)) / 86_400_000);
    if (days < 0 && b.status === 'active') {
      await admin.from('tenant_billing').update({ status: 'past_due', updated_at: new Date().toISOString() }).eq('tenant_id', b.tenant_id);
      pastDue++;
    }
    const lastMs = b.last_reminder_at ? Date.parse(b.last_reminder_at) : 0;
    const quietFor = (Date.now() - lastMs) / 86_400_000;
    if ((days <= 3 && days >= 0 && quietFor > 5) || (days < 0 && quietFor > 5)) {
      const overdue = days < 0;
      const amount = (due / 100).toFixed(2).replace('.', ',');
      const date = new Date(b.next_billing_at).toLocaleDateString('fr-FR');
      await admin.from('announcements').insert({
        tenant_id: b.tenant_id,
        level: overdue ? 'critical' : 'warning',
        title: overdue ? 'Votre échéance Winorder est en retard' : 'Rappel : échéance Winorder à venir',
        body: overdue ? `Votre règlement de ${amount} € était attendu le ${date}. Merci de le régulariser ou de nous contacter via la page Support.` : `Votre prochaine échéance de ${amount} € est prévue le ${date}.`,
        expires_at: new Date(Date.now() + 14 * 86_400_000).toISOString(),
        created_by: 'maintenance automatique',
      });
      await admin.from('tenant_billing').update({ last_reminder_at: new Date().toISOString() }).eq('tenant_id', b.tenant_id);
      reminders++;
    }
  }

  const days = retentionDays();
  const { data: anonymized } = await admin.rpc('anonymize_old_orders', { p_days: days });
  const summary = `${tenants?.length ?? 0} snack(s) vérifié(s), ${pastDue} passé(s) en impayé, ${reminders} rappel(s) envoyé(s), ${Number(anonymized ?? 0)} commande(s) anonymisée(s) (> ${days} j).`;
  await audit({ action: 'maintenance.daily', details: { by: opts.by, summary } });
  return { summary };
}
