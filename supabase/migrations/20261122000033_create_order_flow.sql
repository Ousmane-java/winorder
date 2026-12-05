-- Création d'une commande avec créneau et numéro de table.
-- Enveloppe autour de create_order (inchangée) : le créneau est RÉSERVÉ de façon atomique.
-- Un verrou par (snack, créneau) force deux commandes simultanées à passer l'une après l'autre :
-- la capacité n'est donc jamais dépassée, même avec 50 clients qui valident à la même seconde.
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
          table_label = coalesce(table_label, p_table)
      where id = v_id;
  end if;

  return query select v_id, v_number, v_token;
end $$;

revoke all on function public.create_order_flow(uuid, date, jsonb, jsonb, timestamptz, int, text) from public, anon, authenticated;
grant execute on function public.create_order_flow(uuid, date, jsonb, jsonb, timestamptz, int, text) to service_role;
