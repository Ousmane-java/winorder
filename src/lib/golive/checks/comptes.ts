import type { GoLiveCheck } from '../types';

/** Un gérant doit exister (invité) ; s'il ne s'est jamais connecté, c'est un avertissement : il peut encore être en train de recevoir son invitation. */
export const gerantCheck: GoLiveCheck = {
  key: 'manager',
  label: 'Compte du gérant',
  level: 'blocking',
  group: 'comptes',
  run: ({ tenant, managers }) => {
    if (managers.length === 0) return { ok: false, detail: 'Aucun gérant : personne ne pourra gérer ce restaurant.', href: `/console/restaurants/${tenant.slug}` };
    return { ok: true, detail: `${managers.length} gérant(s) rattaché(s).` };
  },
};

export const gerantConnecteCheck: GoLiveCheck = {
  key: 'manager_connected',
  label: 'Gérant connecté',
  level: 'warning',
  group: 'comptes',
  run: ({ tenant, managers }) => {
    if (managers.length === 0) return { ok: false, detail: 'Aucun gérant à connecter.', href: `/console/restaurants/${tenant.slug}` };
    const connected = managers.filter((m) => m.lastSignInAt).length;
    return {
      ok: connected > 0,
      detail: connected > 0 ? 'Le gérant s’est déjà connecté.' : 'Le gérant est invité mais ne s’est encore jamais connecté : relancez son invitation ou appelez-le.',
      href: connected > 0 ? undefined : `/console/restaurants/${tenant.slug}`,
    };
  },
};
