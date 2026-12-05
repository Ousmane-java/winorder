/**
 * Fichier de vérification d'Apple Pay : https://<domaine>/.well-known/apple-developer-merchantid-domain-association
 * Le proxy réécrit cette adresse vers cette route, sur la plateforme comme sur chaque domaine de snack.
 *
 * Contenu : variable APPLE_PAY_DOMAIN_ASSOCIATION (le texte du fichier), sinon le fichier public fourni par Stripe, relu au plus une fois par jour.
 */
const STRIPE_FILE = 'https://stripe.com/files/apple-pay/apple-developer-merchantid-domain-association';
const DAY = 24 * 3600 * 1000;
let cached: { text: string; at: number } | null = null;

async function content(): Promise<string | null> {
  const fromEnv = process.env.APPLE_PAY_DOMAIN_ASSOCIATION?.trim();
  if (fromEnv) return fromEnv;
  if (cached && Date.now() - cached.at < DAY) return cached.text;
  try {
    const res = await fetch(STRIPE_FILE, { signal: AbortSignal.timeout(5000), cache: 'no-store' });
    if (!res.ok) return cached?.text ?? null;
    const text = (await res.text()).trim();
    // le fichier est une longue chaîne hexadécimale : on refuse tout autre contenu
    if (!/^[0-9a-fA-F]{40,}$/.test(text)) return cached?.text ?? null;
    cached = { text, at: Date.now() };
    return text;
  } catch {
    return cached?.text ?? null;
  }
}

export async function GET() {
  const text = await content();
  if (!text) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  return new Response(text, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}
