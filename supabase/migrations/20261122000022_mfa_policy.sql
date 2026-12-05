-- Double authentification : réglage par snack, décidé par l'opérateur de la plateforme.
--   off      : recommandée aux gérants (bandeau), jamais imposée
--   managers : OBLIGATOIRE pour les gérants de ce snack
--   all      : OBLIGATOIRE pour tous les comptes de ce snack (gérants et équipe)
-- Les comptes opérateur de la plateforme sont toujours soumis à la double authentification en production
-- (réglage MFA_POLICY de l'environnement, voir docs/SECURITE.md).
alter table public.tenants
  add column if not exists mfa_policy text not null default 'off'
  check (mfa_policy in ('off', 'managers', 'all'));
