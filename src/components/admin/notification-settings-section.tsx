import { requireAccess } from '@/lib/auth';
import { emailMode, resendConfig } from '@/lib/email/config';
import { isEnabled, KINDS, OPTIONAL_KINDS } from '@/lib/email/kinds';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { NotificationSettings, type NotificationItem } from './notification-settings';

/** Charge les choix de l'utilisateur connecté et affiche la carte « E-mails automatiques » (à placer dans la page Réglages). */
export async function NotificationSettingsSection({ slug }: { slug: string }) {
  const { tenant, role, userId } = await requireAccess(slug, 'manager');
  const admin = createSupabaseAdminClient();
  const canChoose = role !== 'operator';
  const [{ data: settings }, { data: prefs }] = await Promise.all([
    admin.from('tenant_notification_settings').select('contact_email').eq('tenant_id', tenant.id).maybeSingle(),
    canChoose ? admin.from('notification_preferences').select('kind, enabled').eq('tenant_id', tenant.id).eq('user_id', userId) : Promise.resolve({ data: [] as { kind: string; enabled: boolean }[] }),
  ]);
  const chosen = new Map((prefs ?? []).map((p) => [p.kind, p.enabled]));
  const items: NotificationItem[] = OPTIONAL_KINDS.map((kind) => ({
    kind,
    group: KINDS[kind].group === 'alert' ? 'alert' : 'report',
    label: KINDS[kind].label,
    description: KINDS[kind].description,
    enabled: isEnabled(kind, chosen.get(kind)),
  }));
  return <NotificationSettings slug={slug} items={items} contactEmail={settings?.contact_email ?? ''} canChoose={canChoose} realSending={emailMode() === 'resend' && resendConfig() !== null} />;
}
