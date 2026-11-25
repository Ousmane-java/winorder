-- Suggestions avant paiement : nouveau mode « with_main » = proposée après un plat (tacos, burger…), seul ou en menu,
-- mais pas après une boisson ou un dessert (ex. suppléments : cheddar, fromage, sauce en plus).
alter table public.categories drop constraint if exists categories_upsell_mode_check;
alter table public.categories
  add constraint categories_upsell_mode_check check (upsell_mode in ('none', 'always', 'alone_only', 'with_main'));
