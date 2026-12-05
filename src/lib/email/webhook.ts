import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Vérifie la signature d'un webhook Resend (format Svix) : en-têtes svix-id, svix-timestamp, svix-signature,
 * secret « whsec_… » fourni par Resend. Refuse les messages trop anciens (rejeu) ou modifiés.
 */
export function verifySvixSignature(args: { rawBody: string; id: string | null; timestamp: string | null; signature: string | null; secret: string | undefined; nowMs?: number; toleranceSeconds?: number }): boolean {
  const { rawBody, id, timestamp, signature, secret } = args;
  if (!secret || !id || !timestamp || !signature) return false;
  const ts = Number(timestamp);
  const now = (args.nowMs ?? Date.now()) / 1000;
  if (!Number.isFinite(ts) || Math.abs(now - ts) > (args.toleranceSeconds ?? 300)) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  if (key.length === 0) return false;
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${rawBody}`).digest();
  for (const part of signature.split(' ')) {
    const [version, value] = part.split(',');
    if (version !== 'v1' || !value) continue;
    const given = Buffer.from(value, 'base64');
    if (given.length === expected.length && timingSafeEqual(given, expected)) return true;
  }
  return false;
}
