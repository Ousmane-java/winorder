-- Fermetures exceptionnelles (congés, travaux, jour férié) décidées par le gérant :
-- [{ "from": "2026-12-24", "to": "2026-12-26", "reason": "Fêtes de fin d'année" }]
-- Pendant une fermeture, le site l'annonce dès l'arrivée et aucune commande n'est acceptée.
alter table public.tenants
  add column closures jsonb not null default '[]'::jsonb
  check (jsonb_typeof(closures) = 'array' and jsonb_array_length(closures) <= 24);
