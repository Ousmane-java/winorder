-- Anti-abus des commandes, sans pénaliser les clients qui partagent le Wi-Fi du snack.
--  * ip_hash  : empreinte de l'APPAREIL (adresse + navigateur + identifiant propre au navigateur) : limites par appareil, blocage depuis la console.
--  * net_hash : empreinte du RÉSEAU seul (adresse) : plafond très large contre les envois automatiques, jamais atteint par un vrai service.
-- Les deux sont effacées avec les données personnelles (anonymize_old_orders).
alter table public.orders add column net_hash text;
create index orders_net_pending_idx on public.orders (tenant_id, net_hash, created_at) where status = 'awaiting_payment';
create index orders_device_pending_idx on public.orders (tenant_id, ip_hash, created_at) where status = 'awaiting_payment' and payment_method = 'online';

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
      payment_method, subtotal_cents, total_cents, locale, note, estimated_ready_at, ip_hash, net_hash,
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
      nullif(p_order ->> 'net_hash', ''),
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
      and (customer_name <> 'Client supprimé' or customer_phone is not null or note is not null or ip_hash is not null or net_hash is not null)
  ), upd as (
    update public.orders o
    set customer_name = 'Client supprimé', customer_phone = null, note = null, ip_hash = null, net_hash = null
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
