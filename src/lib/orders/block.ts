import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

type Admin = SupabaseClient<Database>;

/**
 * Bloque (ou débloque) l'appareil qui a passé une commande : fausses commandes, abus.
 * L'empreinte contient l'identifiant du snack : le blocage ne vaut que chez lui, et ne gêne pas les autres téléphones du même Wi-Fi.
 * La commande doit appartenir au snack. Renvoie false si elle est introuvable ou sans empreinte (déjà anonymisée).
 */
export async function setOrderDeviceBlocked(admin: Admin, args: { tenantId: string; orderId: string; blocked: boolean; by: string }): Promise<boolean> {
  const { data: order } = await admin.from('orders').select('ip_hash').eq('id', args.orderId).eq('tenant_id', args.tenantId).maybeSingle();
  if (!order?.ip_hash) return false;
  const { error } = args.blocked
    ? await admin.from('blocked_clients').upsert({ ip_hash: order.ip_hash, reason: 'Bloqué par le restaurant', created_by: args.by }, { onConflict: 'ip_hash' })
    : await admin.from('blocked_clients').delete().eq('ip_hash', order.ip_hash);
  return !error;
}

/** Parmi ces commandes du snack : celles dont l'appareil peut être bloqué, et celles dont il l'est déjà. L'empreinte reste côté serveur. */
export async function deviceStates(admin: Admin, tenantId: string, orderIds: string[]): Promise<Map<string, 'free' | 'blocked'>> {
  const out = new Map<string, 'free' | 'blocked'>();
  if (orderIds.length === 0) return out;
  const { data } = await admin.from('orders').select('id, ip_hash').eq('tenant_id', tenantId).in('id', orderIds).not('ip_hash', 'is', null);
  const hashes = [...new Set((data ?? []).map((o) => o.ip_hash!))];
  if (hashes.length === 0) return out;
  const { data: blocked } = await admin.from('blocked_clients').select('ip_hash').in('ip_hash', hashes);
  const set = new Set((blocked ?? []).map((b) => b.ip_hash));
  for (const o of data ?? []) out.set(o.id, set.has(o.ip_hash!) ? 'blocked' : 'free');
  return out;
}
