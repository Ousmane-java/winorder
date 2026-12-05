import { connection } from 'next/server';
import { audit } from '@/lib/audit';
import { parseEmail } from '@/lib/email/address';
import { verifySvixSignature } from '@/lib/email/webhook';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

/**
 * Resend prévient ici quand un e-mail rebondit ou est signalé comme abus (à brancher dans Resend > Webhooks,
 * événements email.bounced et email.complained). Chaque appel est vérifié par signature (RESEND_WEBHOOK_SECRET).
 * Un rebond définitif ou un signalement bloque l'adresse : on n'y écrit plus.
 */
export async function POST(request: Request) {
  await connection();
  const raw = await request.text();
  const ok = verifySvixSignature({
    rawBody: raw,
    id: request.headers.get('svix-id'),
    timestamp: request.headers.get('svix-timestamp'),
    signature: request.headers.get('svix-signature'),
    secret: process.env.RESEND_WEBHOOK_SECRET,
  });
  if (!ok) return Response.json({ error: 'signature' }, { status: 400 });

  let event: { type?: string; data?: { email_id?: string; to?: string[]; bounce?: { type?: string; message?: string } } };
  try {
    event = JSON.parse(raw);
  } catch {
    return Response.json({ error: 'json' }, { status: 400 });
  }
  const type = event.type ?? '';
  if (type !== 'email.bounced' && type !== 'email.complained') return Response.json({ received: true });

  const admin = createSupabaseAdminClient();
  const emailId = event.data?.email_id;
  const hard = type === 'email.complained' || (event.data?.bounce?.type ?? 'Permanent').toLowerCase() === 'permanent';
  if (emailId) {
    await admin
      .from('email_outbox')
      .update({ status: type === 'email.complained' ? 'complained' : 'bounced', last_error: type === 'email.complained' ? 'signalé comme indésirable' : `rebond ${hard ? 'définitif' : 'temporaire'}`, updated_at: new Date().toISOString() })
      .eq('provider_id', emailId);
  }
  if (hard) {
    for (const raw of event.data?.to ?? []) {
      const address = parseEmail(raw);
      if (address) await admin.from('email_suppressions').upsert({ email: address, reason: type === 'email.complained' ? 'complained' : 'bounced' }, { onConflict: 'email' });
    }
  }
  await audit({ action: 'email.bounce', details: { type, hard } });
  return Response.json({ received: true });
}
