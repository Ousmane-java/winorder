import 'server-only';
import { createHmac } from 'node:crypto';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import type { RateRule } from './rules';

/**
 * Limitation de débit PARTAGÉE entre serveurs (compteurs en base, voir migration 0021).
 *
 * - Les clés sont des empreintes HMAC : aucune adresse IP ni e-mail en clair n'est jamais écrit en base.
 * - `take` consomme un jeton (et dit si l'appel est autorisé) ; `peek` regarde sans consommer ;
 *   `reset` efface un compteur (ex. après une connexion réussie).
 * - Panne de la base : chaque appelant choisit `failOpen` (laisser passer, pour ne pas bloquer les ventes)
 *   ou `failClosed` (refuser, pour les contrôles de sécurité comme la connexion).
 */

export type RateResult = {
  ok: boolean;
  /** appels comptés dans la fenêtre (pondérée) */
  hits: number;
  /** attente conseillée avant de réessayer, en secondes (0 si autorisé) */
  retryAfterSeconds: number;
  /** la base n'a pas répondu : le résultat vient de la règle `failOpen` / `failClosed` */
  degraded?: boolean;
};

type Options = { failOpen?: boolean };

function secret(): string {
  return process.env.RATE_LIMIT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'winorder-dev-rate-limit';
}

/** Empreinte non réversible d'une identité (IP, e-mail, identifiant d'appareil…). */
export function hashIdentity(value: string): string {
  return createHmac('sha256', secret()).update(value).digest('hex').slice(0, 32);
}

/** Clé de compteur : `portée:empreinte`. */
export function rateKey(scope: string, ...identity: string[]): string {
  return `${scope}:${hashIdentity(identity.join('|'))}`;
}

/**
 * Adresse du client. Derrière Vercel, `x-vercel-forwarded-for` (puis `x-forwarded-for`) est posé par la plateforme :
 * un client ne peut pas la falsifier. Derrière un AUTRE proxy, vérifier quel en-tête il garantit (voir docs/SECURITE.md).
 */
export function clientIp(headers: Headers): string {
  const first = (v: string | null) => v?.split(',')[0]?.trim() || '';
  return first(headers.get('x-vercel-forwarded-for')) || first(headers.get('x-real-ip')) || first(headers.get('x-forwarded-for')) || 'local';
}

const fallback = (failOpen: boolean): RateResult => ({ ok: failOpen, hits: 0, retryAfterSeconds: failOpen ? 0 : 60, degraded: true });

export async function rateLimitTake(rule: RateRule, identity: string | string[], options: Options = {}): Promise<RateResult> {
  const failOpen = options.failOpen ?? true;
  try {
    const { data, error } = await createSupabaseAdminClient().rpc('rate_limit_take', {
      p_key: rateKey(rule.scope, ...[identity].flat()),
      p_limit: rule.limit,
      p_window_seconds: rule.windowSeconds,
      p_cost: 1,
    });
    const row = data?.[0];
    if (error || !row) {
      console.error('rate_limit_take', error?.message ?? 'pas de réponse');
      return fallback(failOpen);
    }
    return { ok: row.allowed, hits: row.current_hits, retryAfterSeconds: row.allowed ? 0 : row.retry_after_seconds };
  } catch (e) {
    console.error('rate_limit_take', e instanceof Error ? e.message : e);
    return fallback(failOpen);
  }
}

/** Regarde où en est un compteur SANS le faire avancer (« a-t-il déjà trop échoué ? »). */
export async function rateLimitPeek(rule: RateRule, identity: string | string[], options: Options = {}): Promise<RateResult> {
  const failOpen = options.failOpen ?? true;
  try {
    const { data, error } = await createSupabaseAdminClient().rpc('rate_limit_peek', {
      p_key: rateKey(rule.scope, ...[identity].flat()),
      p_limit: rule.limit,
      p_window_seconds: rule.windowSeconds,
    });
    const row = data?.[0];
    if (error || !row) {
      console.error('rate_limit_peek', error?.message ?? 'pas de réponse');
      return fallback(failOpen);
    }
    return { ok: row.allowed, hits: row.current_hits, retryAfterSeconds: row.allowed ? 0 : row.retry_after_seconds };
  } catch (e) {
    console.error('rate_limit_peek', e instanceof Error ? e.message : e);
    return fallback(failOpen);
  }
}

/** Efface un compteur (ex. les échecs de connexion d'un compte après une connexion réussie). */
export async function rateLimitReset(rule: RateRule, identity: string | string[]): Promise<void> {
  try {
    await createSupabaseAdminClient().rpc('rate_limit_reset', { p_key: rateKey(rule.scope, ...[identity].flat()) });
  } catch (e) {
    console.error('rate_limit_reset', e instanceof Error ? e.message : e);
  }
}

/** « 1 minute », « 12 minutes », « 2 heures » : attente lisible. */
export function waitText(seconds: number): string {
  if (seconds <= 60) return 'une minute';
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes} minutes`;
  const hours = Math.ceil(minutes / 60);
  return hours === 1 ? 'une heure' : `${hours} heures`;
}

export { RULES } from './rules';
export type { RateRule } from './rules';
