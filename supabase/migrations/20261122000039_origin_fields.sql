-- Origine des viandes (obligation d'information en restauration, y compris à emporter) :
-- texte libre court, FR/EN, facultatif ({ "fr": "Bœuf : France", "en": "Beef: France" }).
-- products.origin peut déjà exister (import de carte) : même forme, `if not exists`.
alter table public.products add column if not exists origin jsonb not null default '{}'::jsonb;
alter table public.options add column if not exists origin jsonb not null default '{}'::jsonb check (jsonb_typeof(origin) = 'object');
