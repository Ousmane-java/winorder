-- Paiement en ligne (Stripe Connect) + images partout + commande idempotente.

-- ---------- paiement : données Stripe de chaque snack ----------
-- Table séparée, SANS aucune policy : seul le serveur (service_role) peut la lire ou l'écrire.
create table public.tenant_payments (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  stripe_account_id text unique,
  charges_enabled boolean not null default false,
  -- commission de la plateforme, en points de base (150 = 1,5 %)
  platform_fee_bps int not null default 0 check (platform_fee_bps between 0 and 3000),
  updated_at timestamptz not null default now()
);
alter table public.tenant_payments enable row level security;
grant all on public.tenant_payments to service_role;

alter table public.orders
  add column client_ref uuid,
  add column payment_provider text check (payment_provider in ('stripe', 'demo')),
  add column payment_intent_id text,
  add column paid_cents int;

create unique index orders_payment_intent_idx on public.orders (payment_intent_id) where payment_intent_id is not null;
-- un double clic ou une coupure réseau ne peut jamais créer deux commandes
create unique index orders_client_ref_idx on public.orders (tenant_id, client_ref) where client_ref is not null;

-- ---------- images ----------
-- image_url : photo envoyée par le snack. visual : illustration de secours (ex. "tacos", "sauce:red").
alter table public.categories add column image_url text, add column visual text;
alter table public.products add column visual text;
alter table public.options add column image_url text, add column visual text;

-- ---------- création de commande (version idempotente) ----------
create or replace function public.create_order(
  p_tenant uuid,
  p_business_date date,
  p_order jsonb,
  p_items jsonb
)
returns table (order_id uuid, order_number int, token uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_number int;
  v_id uuid;
  v_token uuid;
  v_ref uuid := nullif(p_order ->> 'client_ref', '')::uuid;
begin
  if v_ref is not null then
    select o.id, o.number, o.public_token into v_id, v_number, v_token
    from public.orders o where o.tenant_id = p_tenant and o.client_ref = v_ref;
    if found then
      return query select v_id, v_number, v_token;
      return;
    end if;
  end if;

  begin
    insert into public.order_counters (tenant_id, business_date, last_number)
    values (p_tenant, p_business_date, 1)
    on conflict (tenant_id, business_date)
    do update set last_number = public.order_counters.last_number + 1
    returning last_number into v_number;

    insert into public.orders (
      tenant_id, business_date, number, customer_name, customer_phone, dining_mode,
      payment_method, subtotal_cents, total_cents, locale, note, estimated_ready_at, ip_hash,
      client_ref, payment_provider
    ) values (
      p_tenant, p_business_date, v_number,
      p_order ->> 'customer_name',
      nullif(p_order ->> 'customer_phone', ''),
      p_order ->> 'dining_mode',
      p_order ->> 'payment_method',
      (p_order ->> 'subtotal_cents')::int,
      (p_order ->> 'total_cents')::int,
      coalesce(p_order ->> 'locale', 'fr'),
      nullif(p_order ->> 'note', ''),
      (p_order ->> 'estimated_ready_at')::timestamptz,
      p_order ->> 'ip_hash',
      v_ref,
      nullif(p_order ->> 'payment_provider', '')
    )
    returning id, public_token into v_id, v_token;

    insert into public.order_items (
      order_id, tenant_id, product_id, product_name, is_menu, quantity,
      unit_price_cents, line_total_cents, note, selections, removed
    )
    select
      v_id, p_tenant,
      nullif(i ->> 'product_id', '')::uuid,
      i -> 'product_name',
      coalesce((i ->> 'is_menu')::boolean, false),
      (i ->> 'quantity')::int,
      (i ->> 'unit_price_cents')::int,
      (i ->> 'line_total_cents')::int,
      nullif(i ->> 'note', ''),
      coalesce(i -> 'selections', '[]'::jsonb),
      coalesce(i -> 'removed', '[]'::jsonb)
    from jsonb_array_elements(p_items) as i;

    insert into public.order_events (order_id, tenant_id, type) values (v_id, p_tenant, 'created');
  exception when unique_violation then
    -- deux envois simultanés avec la même référence : on renvoie la commande déjà créée
    select o.id, o.number, o.public_token into v_id, v_number, v_token
    from public.orders o where o.tenant_id = p_tenant and o.client_ref = v_ref;
    if not found then raise; end if;
  end;

  return query select v_id, v_number, v_token;
end $$;

revoke all on function public.create_order(uuid, date, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.create_order(uuid, date, jsonb, jsonb) to service_role;

-- ---------- encaissement en ligne : une seule fois, jamais deux ----------
-- Renvoie true si CET appel a fait passer la commande en préparation (le webhook et la page de retour
-- peuvent arriver tous les deux : le second ne fait rien).
create or replace function public.mark_order_paid(p_order uuid, p_intent text, p_paid_cents int)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid;
  v_rows int;
begin
  update public.orders
  set status = 'preparing', payment_status = 'paid', paid_at = now(), payment_intent_id = p_intent, paid_cents = p_paid_cents
  where id = p_order
    and payment_method = 'online'
    and status = 'awaiting_payment'
    and payment_status = 'unpaid'
    and total_cents = p_paid_cents
  returning tenant_id into v_tenant;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then return false; end if;
  insert into public.order_events (order_id, tenant_id, type) values (p_order, v_tenant, 'paid_online');
  return true;
end $$;

revoke all on function public.mark_order_paid(uuid, text, int) from public, anon, authenticated;
grant execute on function public.mark_order_paid(uuid, text, int) to service_role;
