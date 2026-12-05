import { connection } from 'next/server';
import { audit } from '@/lib/audit';
import { RULES, clientIp, hashIdentity, rateLimitTake } from '@/lib/rate-limit';

/**
 * Le navigateur signale ici une ressource que la politique de sécurité (CSP) a bloquée, ou bloquerait si elle était appliquée.
 * Public par nature (le navigateur ne peut pas s'authentifier ici) : donc prudent.
 *  - corps limité à 16 Ko, JSON uniquement ;
 *  - limite par adresse, puis UNE ligne par type de violation et par heure dans le journal (jamais d'inondation) ;
 *  - on ne garde que la directive, l'ORIGINE de la ressource et le chemin de la page (jamais la requête ni un jeton).
 */
export async function POST(request: Request) {
  await connection();
  const type = request.headers.get('content-type') ?? '';
  // report-uri envoie « application/csp-report », report-to « application/reports+json » (les deux sont acceptés)
  if (!/json|csp-report/i.test(type)) return new Response(null, { status: 415 });
  const length = Number(request.headers.get('content-length') ?? 0);
  if (length > 16_384) return new Response(null, { status: 413 });

  const ip = clientIp(request.headers);
  const gate = await rateLimitTake(RULES.cspReportIp, ip, { failOpen: false });
  if (!gate.ok) return new Response(null, { status: 429 });

  let payload: unknown;
  try {
    const text = await request.text();
    if (text.length > 16_384) return new Response(null, { status: 413 });
    payload = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }

  // formats : « csp-report » (report-uri) ou liste « reports+json » (report-to)
  const list = Array.isArray(payload) ? payload : [payload];
  for (const item of list.slice(0, 5)) {
    const r = ((item as Record<string, unknown>)?.['csp-report'] ?? (item as Record<string, unknown>)?.body ?? item) as Record<string, unknown> | undefined;
    if (!r || typeof r !== 'object') continue;
    const directive = String(r['effective-directive'] ?? r['violated-directive'] ?? r.effectiveDirective ?? '').slice(0, 60);
    const blocked = origin(String(r['blocked-uri'] ?? r.blockedURL ?? ''));
    const page = path(String(r['document-uri'] ?? r.documentURL ?? ''));
    if (!directive) continue;
    const signature = hashIdentity(`${directive}|${blocked}|${page}`);
    const first = await rateLimitTake(RULES.cspReport, signature, { failOpen: false });
    if (first.ok) await audit({ action: 'csp.violation', details: { directive, blocked, page, disposition: String(r.disposition ?? '').slice(0, 10) } });
  }
  return new Response(null, { status: 204 });
}

function origin(value: string): string {
  if (!value || value === 'inline' || value === 'eval' || value === 'data' || value === 'blob' || value === 'self') return value;
  try {
    return new URL(value).origin;
  } catch {
    return value.slice(0, 40);
  }
}

function path(value: string): string {
  try {
    return new URL(value).pathname.slice(0, 120);
  } catch {
    return '';
  }
}
