-- Commander quand le snack est fermé, pour son prochain jour d'ouverture.
-- Par défaut le paiement en ligne est obligatoire : le snack peut autoriser aussi le comptoir.

alter table public.tenants
  add column preorder_enabled boolean not null default true,
  add column preorder_counter_allowed boolean not null default false;

-- passée pendant que le snack était fermé (elle ne peut pas basculer au comptoir si le snack ne l'autorise pas)
alter table public.orders
  add column is_preorder boolean not null default false;

create or replace function public.create_order_flow(
  p_tenant uuid,
  p_business_date date,
  p_order jsonb,
  p_items jsonb,
  p_scheduled_for timestamptz,
  p_capacity int,
  p_table text
)
returns table (order_id uuid, order_number int, token uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_ref uuid := nullif(p_order ->> 'client_ref', '')::uuid;
  v_id uuid;
  v_number int;
  v_token uuid;
  v_used int;
begin
  -- même commande renvoyée deux fois : on la retrouve sans toucher au créneau
  if v_ref is not null then
    select o.id, o.number, o.public_token into v_id, v_number, v_token
    from public.orders o where o.tenant_id = p_tenant and o.client_ref = v_ref;
    if found then
      return query select v_id, v_number, v_token;
      return;
    end if;
  end if;

  if p_scheduled_for is not null and coalesce(p_capacity, 0) > 0 then
    perform pg_advisory_xact_lock(hashtextextended(p_tenant::text || '|' || p_scheduled_for::text, 0));
    select count(*) into v_used
    from public.orders o
    where o.tenant_id = p_tenant
      and o.scheduled_for = p_scheduled_for
      and o.status not in ('cancelled', 'expired');
    if v_used >= p_capacity then
      raise exception 'slot_full';
    end if;
  end if;

  select c.order_id, c.order_number, c.token into v_id, v_number, v_token
  from public.create_order(p_tenant, p_business_date, p_order, p_items) c;

  if p_scheduled_for is not null or p_table is not null then
    update public.orders
      set scheduled_for = coalesce(scheduled_for, p_scheduled_for),
          table_label = coalesce(table_label, p_table),
          -- commande à l'avance : posée dans la même transaction que la commande
          is_preorder = coalesce((p_order ->> 'preorder')::boolean, false)
      where id = v_id;
  end if;

  return query select v_id, v_number, v_token;
end $$;

revoke all on function public.create_order_flow(uuid, date, jsonb, jsonb, timestamptz, int, text) from public, anon, authenticated;
grant execute on function public.create_order_flow(uuid, date, jsonb, jsonb, timestamptz, int, text) to service_role;
