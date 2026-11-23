-- Livraison : le snack indique la ou les plateformes (Uber Eats, Deliveroo…) vers lesquelles son site renvoie.
-- [{ "platform": "uber_eats", "url": "https://…", "label": "nom affiché si platform = other" }]
alter table public.tenants
  add column delivery_links jsonb not null default '[]'::jsonb
  check (jsonb_typeof(delivery_links) = 'array' and jsonb_array_length(delivery_links) <= 6);
