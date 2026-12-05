/** Client d'envoi via l'API REST de Resend (fetch, aucune dépendance). */
export type SendInput = {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string | null;
  /** identifiant de notre ligne de journal : Resend ne renvoie jamais deux fois le même e-mail pour la même clé */
  idempotencyKey: string;
};

export type SendResult = { ok: true; id: string } | { ok: false; retry: boolean; status: number | null; message: string };

const ENDPOINT = 'https://api.resend.com/emails';

/** Retire d'un message d'erreur tout ce qui ressemble à une clé ou à un jeton, et borne sa longueur. */
export function sanitizeError(message: unknown, secrets: (string | undefined)[] = []): string {
  let s = String(message ?? 'erreur inconnue');
  for (const secret of secrets) if (secret && secret.length >= 6) s = s.split(secret).join('[masqué]');
  s = s.replace(/\bre_[A-Za-z0-9_]{8,}\b/g, '[masqué]').replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [masqué]').replace(/\s+/g, ' ').trim();
  return s.slice(0, 300);
}

export async function sendViaResend(input: SendInput, fetchImpl: typeof fetch = fetch): Promise<SendResult> {
  const body: Record<string, unknown> = { from: input.from, to: [input.to], subject: input.subject, html: input.html, text: input.text };
  if (input.replyTo) body.reply_to = input.replyTo;
  let res: Response;
  try {
    res = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${input.apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': input.idempotencyKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    // réseau coupé, délai dépassé : on réessaiera
    return { ok: false, retry: true, status: null, message: sanitizeError(e instanceof Error ? e.message : e, [input.apiKey]) };
  }
  let json: Record<string, unknown> = {};
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    /* corps vide ou illisible */
  }
  if (res.ok && typeof json.id === 'string') return { ok: true, id: json.id };
  const message = sanitizeError(typeof json.message === 'string' ? json.message : `HTTP ${res.status}`, [input.apiKey]);
  // 429 (trop de demandes), 408 et 5xx : temporaire ; le reste (adresse refusée, domaine non vérifié, clé invalide…) : inutile de réessayer
  const retry = res.status === 429 || res.status === 408 || res.status >= 500;
  return { ok: false, retry, status: res.status, message };
}
