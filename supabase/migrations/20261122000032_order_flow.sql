-- Parcours de commande renforcé : commander pour plus tard (créneaux et capacité), numéro de table,
-- annulation par le client, seuils d'alerte de l'écran de service.
-- Tous les réglages ont une valeur par défaut raisonnable : rien ne change tant que le gérant n'y touche pas.

alter table public.tenants
  add column schedule_enabled boolean not null default true,
  add column schedule_slot_minutes int not null default 15 check (schedule_slot_minutes between 5 and 60),
  add column schedule_min_lead_minutes int not null default 20 check (schedule_min_lead_minutes between 0 and 240),
  -- nombre maximum de commandes par créneau ; 0 = pas de limite
  add column schedule_capacity int not null default 8 check (schedule_capacity between 0 and 200),
  -- une commande « à venir » passe en préparation sur l'écran de service X minutes avant l'heure demandée
  add column schedule_release_minutes int not null default 15 check (schedule_release_minutes between 0 and 120),
  add column table_mode text not null default 'off' check (table_mode in ('off', 'optional', 'required')),
  add column table_count int not null default 10 check (table_count between 0 and 99),
  -- le client peut annuler une commande payée en ligne pendant ce délai (minutes) ; 0 = jamais
  add column customer_cancel_window_minutes int not null default 3 check (customer_cancel_window_minutes between 0 and 30),
  add column alert_orange_minutes int not null default 8 check (alert_orange_minutes between 1 and 120),
  add column alert_red_minutes int not null default 15 check (alert_red_minutes between 1 and 240),
  add constraint tenants_alert_order_check check (alert_red_minutes > alert_orange_minutes);

alter table public.orders
  add column scheduled_for timestamptz,
  add column table_label text check (table_label is null or table_label ~ '^[A-Za-z0-9 -]{1,10}$'),
  add column cancelled_by text check (cancelled_by is null or cancelled_by in ('customer', 'staff', 'system'));

-- capacité d'un créneau : on compte les commandes encore actives d'un snack à une heure donnée
create index orders_slot_idx on public.orders (tenant_id, scheduled_for) where scheduled_for is not null;
