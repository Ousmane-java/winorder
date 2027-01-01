/**
 * Ajout d'un domaine à l'hébergeur (Vercel) par son API REST, avec `fetch` (aucune dépendance).
 *
 *   VERCEL_API_TOKEN, VERCEL_PROJECT_ID, VERCEL_TEAM_ID (facultatif)
 *
 * SANS ces variables : « mode manuel ». Rien ne casse : le domaine reste « à ajouter à l'hébergeur » et l'opérateur le fait
 * à la main (voir docs/DOMAINES.md), puis le marque comme ajouté dans la console.
 *
 * Remarque : les réponses de l'API sont lues avec prudence (champs absents tolérés). Ce code n'a PAS été exécuté contre l'API
 * réelle dans cet environnement (aucune clé) : il est couvert par des tests avec de fausses réponses.
 */

export type HostingState = 'manual' | 'pending' | 'ok' | 'error';
export type HostingResult = { state: HostingState; message: string };

type Env = Record<string, string | undefined>;

export type HostingConfig = { mode: 'vercel'; token: string; projectId: string; teamId: string | null } | { mode: 'manual' };

export function hostingConfig(env: Env = process.env): HostingConfig {
  const token = env.VERCEL_API_TOKEN?.trim();
  const projectId = env.VERCEL_PROJECT_ID?.trim();
  if (!token || !projectId) return { mode: 'manual' };
  return { mode: 'vercel', token, projectId, teamId: env.VERCEL_TEAM_ID?.trim() || null };
}

type Deps = { fetchImpl?: typeof fetch; env?: Env };

const MANUAL: HostingResult = { state: 'manual', message: 'À ajouter à l’hébergeur par l’équipe Winorder (mode manuel).' };

function url(cfg: Extract<HostingConfig, { mode: 'vercel' }>, path: string): string {
  const u = new URL(`https://api.vercel.com${path}`);
  if (cfg.teamId) u.searchParams.set('teamId', cfg.teamId);
  return u.toString();
}

async function call(cfg: Extract<HostingConfig, { mode: 'vercel' }>, path: string, init: RequestInit, deps: Deps): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await (deps.fetchImpl ?? fetch)(url(cfg, path), {
    ...init,
    headers: { authorization: `Bearer ${cfg.token}`, 'content-type': 'application/json', ...(init.headers ?? {}) },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    /* corps vide */
  }
  return { status: res.status, body };
}

const errorOf = (body: Record<string, unknown>): { code: string; message: string } => {
  const e = (body.error ?? {}) as Record<string, unknown>;
  return { code: typeof e.code === 'string' ? e.code : '', message: typeof e.message === 'string' ? e.message.slice(0, 300) : '' };
};

/** Vérifie la configuration réseau du domaine chez l'hébergeur (pointe-t-il bien vers le projet ?). */
async function readState(cfg: Extract<HostingConfig, { mode: 'vercel' }>, domain: string, deps: Deps): Promise<HostingResult> {
  const project = await call(cfg, `/v9/projects/${encodeURIComponent(cfg.projectId)}/domains/${encodeURIComponent(domain)}`, { method: 'GET' }, deps);
  if (project.status === 404) return { state: 'error', message: 'Le domaine n’est pas encore ajouté chez l’hébergeur.' };
  if (project.status >= 400) return { state: 'error', message: errorOf(project.body).message || 'L’hébergeur a refusé la lecture du domaine.' };
  const verified = project.body.verified === true;
  const config = await call(cfg, `/v6/domains/${encodeURIComponent(domain)}/config`, { method: 'GET' }, deps);
  const misconfigured = config.status < 400 ? config.body.misconfigured === true : false;
  if (verified && !misconfigured) return { state: 'ok', message: 'Le domaine est actif chez l’hébergeur (certificat de sécurité inclus).' };
  return { state: 'pending', message: 'Le domaine est ajouté chez l’hébergeur ; il attend que le DNS pointe correctement (cela peut prendre quelques minutes).' };
}

/** Ajoute le domaine au projet (sans erreur s'il y est déjà) puis lit son état. */
export async function hostingAdd(domain: string, deps: Deps = {}): Promise<HostingResult> {
  const cfg = hostingConfig(deps.env);
  if (cfg.mode === 'manual') return MANUAL;
  try {
    const added = await call(cfg, `/v10/projects/${encodeURIComponent(cfg.projectId)}/domains`, { method: 'POST', body: JSON.stringify({ name: domain }) }, deps);
    if (added.status >= 400) {
      const { code, message } = errorOf(added.body);
      // déjà présent sur CE projet : ce n'est pas une erreur
      if (code === 'domain_already_in_use' && message.toLowerCase().includes('this project')) return readState(cfg, domain, deps);
      if (added.status === 409 && (code === 'domain_already_exists' || code === 'domain_already_in_use_by_you')) return readState(cfg, domain, deps);
      if (code === 'domain_already_in_use') return { state: 'error', message: 'Ce domaine est déjà utilisé chez l’hébergeur par un autre projet.' };
      if (added.status === 401 || added.status === 403) return { state: 'error', message: 'L’hébergeur refuse la clé d’accès : vérifiez VERCEL_API_TOKEN.' };
      return { state: 'error', message: message || `L’hébergeur a refusé l’ajout (code ${added.status}).` };
    }
    return readState(cfg, domain, deps);
  } catch (e) {
    return { state: 'error', message: e instanceof Error && e.name === 'TimeoutError' ? 'L’hébergeur ne répond pas : réessayez dans un instant.' : 'Impossible de joindre l’hébergeur.' };
  }
}

/** État actuel d'un domaine déjà ajouté. */
export async function hostingStatus(domain: string, deps: Deps = {}): Promise<HostingResult> {
  const cfg = hostingConfig(deps.env);
  if (cfg.mode === 'manual') return MANUAL;
  try {
    return await readState(cfg, domain, deps);
  } catch {
    return { state: 'error', message: 'Impossible de joindre l’hébergeur.' };
  }
}

/** Retire le domaine du projet (sans erreur s'il n'y est plus). Renvoie true si c'est fait ou inutile. */
export async function hostingRemove(domain: string, deps: Deps = {}): Promise<boolean> {
  const cfg = hostingConfig(deps.env);
  if (cfg.mode === 'manual') return true;
  try {
    const res = await call(cfg, `/v9/projects/${encodeURIComponent(cfg.projectId)}/domains/${encodeURIComponent(domain)}`, { method: 'DELETE' }, deps);
    return res.status < 400 || res.status === 404;
  } catch {
    return false;
  }
}
