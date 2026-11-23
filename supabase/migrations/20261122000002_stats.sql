-- Statistiques calculées dans la base (rapides même avec beaucoup de commandes).
-- Une commande compte dans le chiffre d'affaires quand elle est PAYÉE et pas annulée.
-- Ces fonctions ne sont appelables que par le serveur (service_role), après contrôle des droits.

create or replace function public.stats_daily(p_tenant uuid, p_from date, p_to date)
returns table (day date, revenue bigint, orders bigint)
language sql stable security definer set search_path = '' as $$
  select o.business_date, coalesce(sum(o.total_cents), 0)::bigint, count(*)::bigint
  from public.orders o
  where o.tenant_id = p_tenant
    and o.business_date between p_from and p_to
    and o.payment_status = 'paid'
    and o.status in ('preparing', 'ready', 'completed')
  group by o.business_date
  order by o.business_date;
$$;

create or replace function public.stats_hourly(p_tenant uuid, p_from date, p_to date, p_tz text)
returns table (hour int, revenue bigint, orders bigint)
language sql stable security definer set search_path = '' as $$
  select extract(hour from (o.created_at at time zone p_tz))::int,
         coalesce(sum(o.total_cents), 0)::bigint,
         count(*)::bigint
  from public.orders o
  where o.tenant_id = p_tenant
    and o.business_date between p_from and p_to
    and o.payment_status = 'paid'
    and o.status in ('preparing', 'ready', 'completed')
  group by 1
  order by 1;
$$;

create or replace function public.stats_breakdown(p_tenant uuid, p_from date, p_to date)
returns table (dining_mode text, payment_method text, revenue bigint, orders bigint)
language sql stable security definer set search_path = '' as $$
  select o.dining_mode, o.payment_method, coalesce(sum(o.total_cents), 0)::bigint, count(*)::bigint
  from public.orders o
  where o.tenant_id = p_tenant
    and o.business_date between p_from and p_to
    and o.payment_status = 'paid'
    and o.status in ('preparing', 'ready', 'completed')
  group by 1, 2;
$$;

create or replace function public.stats_top_products(p_tenant uuid, p_from date, p_to date, p_limit int default 10)
returns table (name jsonb, quantity bigint, revenue bigint)
language sql stable security definer set search_path = '' as $$
  select (array_agg(oi.product_name order by o.created_at desc))[1],
         sum(oi.quantity)::bigint,
         sum(oi.line_total_cents)::bigint
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where o.tenant_id = p_tenant
    and o.business_date between p_from and p_to
    and o.payment_status = 'paid'
    and o.status in ('preparing', 'ready', 'completed')
  group by coalesce(oi.product_id::text, oi.product_name ->> 'fr')
  order by 3 desc
  limit p_limit;
$$;

revoke all on function public.stats_daily(uuid, date, date) from public, anon, authenticated;
revoke all on function public.stats_hourly(uuid, date, date, text) from public, anon, authenticated;
revoke all on function public.stats_breakdown(uuid, date, date) from public, anon, authenticated;
revoke all on function public.stats_top_products(uuid, date, date, int) from public, anon, authenticated;
grant execute on function public.stats_daily(uuid, date, date) to service_role;
grant execute on function public.stats_hourly(uuid, date, date, text) to service_role;
grant execute on function public.stats_breakdown(uuid, date, date) to service_role;
grant execute on function public.stats_top_products(uuid, date, date, int) to service_role;
