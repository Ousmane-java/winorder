-- Paiement en ligne : chaque snack encaisse sur SON compte Stripe ; on retient sur quel compte chaque paiement a été créé,
-- pour le retrouver, le rembourser et refuser un événement venu d'un autre compte.
alter table public.orders add column payment_account text;
