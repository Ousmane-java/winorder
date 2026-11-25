-- Répétition d'un même choix (ex. la même sauce deux fois) réglable PRODUIT PAR PRODUIT, comme min / max / offerts.
-- null = règle du groupe.
alter table public.product_option_groups add column if not exists allow_repeat boolean;
