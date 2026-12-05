/**
 * En-têtes de sécurité HTTP de Winorder (utilisés par next.config.ts, testés par scripts/check-securite.ts).
 * Chaque choix est expliqué dans docs/SECURITE.md.
 *
 * Contrainte d'architecture à connaître : Next.js avec « Cache Components » fabrique des pages statiques pré-calculées
 * qui contiennent des scripts intégrés (données de démarrage). Une politique `script-src` avec nonce exigerait que CHAQUE
 * page soit calculée à la demande, ce qui supprimerait ce gain de performance. On garde donc `'unsafe-inline'` pour les
 * scripts, et on compense : tout le reste est strict (pas d'`eval` en production, pas de gestionnaires d'événements intégrés,
 * un seul script tiers autorisé : Stripe, formulaires et `base` verrouillés, cadres interdits), et le texte saisi par les
 * utilisateurs n'est jamais injecté comme HTML (aucun `dangerouslySetInnerHTML` sur des données utilisateur — vérifié).
 */

export type SecurityEnv = { isDev: boolean; supabaseUrl: string };

type HeaderRule = { source: string; headers: { key: string; value: string }[] };

/** Zones privées : jamais affichées dans le cadre d'un autre site, jamais mises en cache. */
export const PRIVATE_PREFIXES = ['admin', 'console', 'account', 'service', 'support', 'auth'] as const;

const STRIPE_SCRIPT = 'https://js.stripe.com';
const STRIPE_FRAMES = 'https://js.stripe.com https://hooks.stripe.com https://checkout.stripe.com';
const STRIPE_CONNECT = 'https://api.stripe.com https://m.stripe.network https://r.stripe.com https://q.stripe.com';
const STRIPE_IMG = 'https://*.stripe.com';

export function buildCsp({ isDev, supabaseUrl }: SecurityEnv, options: { frameAncestors?: string; reportOnlyStrict?: boolean } = {}): string {
  const supabase = supabaseUrl ? new URL(supabaseUrl).origin : '';
  const supabaseWs = supabase.replace(/^http/, 'ws');
  const strict = options.reportOnlyStrict === true;
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' ${STRIPE_SCRIPT}${isDev ? " 'unsafe-eval'" : ''}`,
    // aucun gestionnaire d'événement intégré (onclick="…") : React n'en utilise pas
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    // variante stricte (rapport seulement) : images du stockage de snacks uniquement, pas tout le projet Supabase
    `img-src 'self' data: blob: ${strict && supabase ? `${supabase}/storage/v1/object/public/tenant-assets/` : supabase} ${STRIPE_IMG}`,
    `media-src 'self' blob: ${strict && supabase ? `${supabase}/storage/v1/object/public/tenant-assets/` : supabase}`,
    "font-src 'self' data:",
    `connect-src 'self' ${supabase} ${supabaseWs} ${STRIPE_CONNECT}${strict ? '' : ' https://*.stripe.com'}${isDev ? ' ws://localhost:* ws://127.0.0.1:*' : ''}`,
    `frame-src 'self' ${STRIPE_FRAMES}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${options.frameAncestors ?? "'self'"}`,
    ...(isDev ? [] : ['upgrade-insecure-requests']),
    'report-uri /api/csp-report',
  ];
  return directives.map((d) => d.replace(/\s+/g, ' ').trim()).join('; ');
}

const PERMISSIONS = [
  'camera=()',
  'microphone=()',
  'geolocation=()',
  'usb=()',
  'serial=()',
  'bluetooth=()',
  'interest-cohort=()',
  // Stripe affiche ses champs de paiement dans une fenêtre intégrée : elle a besoin du droit « payment »
  `payment=(self "${STRIPE_SCRIPT}")`,
].join(', ');

export function buildSecurityHeaders(env: SecurityEnv): HeaderRule[] {
  const base = [
    { key: 'Content-Security-Policy', value: buildCsp(env) },
    // variante plus stricte observée sans rien bloquer : les violations arrivent sur /api/csp-report
    { key: 'Content-Security-Policy-Report-Only', value: buildCsp(env, { reportOnlyStrict: true }) },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: PERMISSIONS },
    // « allow-popups » : les fenêtres de paiement et d'authentification de Stripe restent possibles
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
    { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
    ...(env.isDev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]),
  ];
  // Zones privées : cadres interdits partout, pas de mise en cache (retour arrière après déconnexion, proxys partagés)
  const privateHeaders = [
    { key: 'Content-Security-Policy', value: buildCsp(env, { frameAncestors: "'none'" }) },
    { key: 'Content-Security-Policy-Report-Only', value: buildCsp(env, { frameAncestors: "'none'", reportOnlyStrict: true }) },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Cache-Control', value: 'private, no-store, max-age=0' },
    { key: 'Referrer-Policy', value: 'same-origin' },
  ];
  return [
    { source: '/:path*', headers: base },
    ...PRIVATE_PREFIXES.map((p) => ({ source: `/${p}/:path*`, headers: privateHeaders })),
    { source: '/login', headers: privateHeaders },
  ];
}
