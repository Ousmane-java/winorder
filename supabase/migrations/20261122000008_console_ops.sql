-- Outils d'exploitation de l'opérateur : facturation par snack, appareils bloqués, anonymisation RGPD.
-- Réservé au serveur (service_role) : aucune policy.

-- ---------- facturation : ce que CHAQUE snack paie à Winorder ----------
create table public.tenant_billing (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  plan text check (char_length(plan) <= 40),
  status text not null default 'trial' check (status in ('trial', 'active', 'past_due', 'cancelled')),
  setup_cents int not null default 0 check (setup_cents >= 0),
  monthly_cents int not null default 0 check (monthly_cents >= 0),
  marketing_monthly_cents int not null default 0 check (marketing_monthly_cents >= 0),
  started_at date,
  next_billing_at date,
  contract_end date,
  note text check (char_length(note) <= 2000),
  updated_at timestamptz not null default now()
);
alter table public.tenant_billing enable row level security;
grant all on public.tenant_billing to service_role;

-- ---------- appareils bloqués (fausses commandes, abus) ----------
create table public.blocked_clients (
  ip_hash text primary key check (char_length(ip_hash) between 8 and 64),
  reason text check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  created_by text
);
alter table public.blocked_clients enable row level security;
grant all on public.blocked_clients to service_role;

-- ---------- RGPD : anonymiser les commandes anciennes ----------
-- Garde le chiffre d'affaires et les statistiques, supprime les données personnelles (prénom, téléphone, notes, empreinte).
create or replace function public.anonymize_old_orders(p_days int)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_count bigint;
begin
  if p_days < 30 then raise exception 'Délai minimum : 30 jours'; end if;
  with old as (
    select id from public.orders
    where created_at < now() - make_interval(days => p_days)
      and (customer_name <> 'Client supprimé' or customer_phone is not null or note is not null or ip_hash is not null)
  ), upd as (
    update public.orders o
    set customer_name = 'Client supprimé', customer_phone = null, note = null, ip_hash = null
    from old where o.id = old.id
    returning o.id
  ), items as (
    update public.order_items i set note = null
    where i.order_id in (select id from upd) and i.note is not null
    returning 1
  )
  select count(*) into v_count from upd;
  return v_count;
end $$;
revoke all on function public.anonymize_old_orders(int) from public, anon, authenticated;
grant execute on function public.anonymize_old_orders(int) to service_role;
