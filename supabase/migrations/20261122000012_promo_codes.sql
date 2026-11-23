-- Codes promo des snacks. Aucune lecture publique : le serveur (service_role) valide et applique le code,
-- le navigateur ne voit jamais la liste des codes.
create table public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9]{3,20}$'),
  kind text not null check (kind in ('percent', 'amount')),
  -- percent : 1 à 100 ; amount : centimes
  value int not null check (value >= 1),
  min_order_cents int not null default 0 check (min_order_cents >= 0),
  starts_on date,
  ends_on date,
  max_uses int check (max_uses is null or max_uses >= 1),
  uses_count int not null default 0 check (uses_count >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, code),
  check (kind <> 'percent' or value <= 100),
  check (kind <> 'amount' or value <= 100000),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
alter table public.promo_codes enable row level security;
-- (volontairement aucune policy : lecture et écriture réservées au service_role)

alter table public.orders
  add column promo_code text,
  add column discount_cents int not null default 0 check (discount_cents >= 0),
  add constraint orders_total_matches check (total_cents = subtotal_cents - discount_cents);

-- create_order : la version idempotente de la migration 0003 + le code promo, utilisé de façon ATOMIQUE.
-- Deux clients qui utilisent le dernier passage d'un code en même temps : un seul l'obtient.
-- Le décompte est dans le même bloc que la création : si la création échoue (double envoi simultané), il est annulé.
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
  v_promo uuid := nullif(p_order ->> 'promo_code_id', '')::uuid;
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
    if v_promo is not null then
      update public.promo_codes
        set uses_count = uses_count + 1
        where id = v_promo
          and tenant_id = p_tenant
          and active
          and (max_uses is null or uses_count < max_uses);
      if not found then
        raise exception 'promo_unavailable';
      end if;
    end if;

    insert into public.order_counters (tenant_id, business_date, last_number)
    values (p_tenant, p_business_date, 1)
    on conflict (tenant_id, business_date)
    do update set last_number = public.order_counters.last_number + 1
    returning last_number into v_number;

    insert into public.orders (
      tenant_id, business_date, number, customer_name, customer_phone, dining_mode,
      payment_method, subtotal_cents, total_cents, locale, note, estimated_ready_at, ip_hash,
      client_ref, payment_provider, promo_code, discount_cents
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
      nullif(p_order ->> 'payment_provider', ''),
      nullif(p_order ->> 'promo_code', ''),
      coalesce((p_order ->> 'discount_cents')::int, 0)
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
