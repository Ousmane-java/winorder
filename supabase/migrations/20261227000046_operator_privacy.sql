-- L'opérateur de la plateforme (Winorder) gère la plateforme : il ne lit pas les commandes des snacks ni leurs clients,
-- ni dans ses écrans, ni directement par l'API de la base avec sa propre session.

create or replace function public.is_tenant_member(tid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.is_platform_admin()
     and exists (select 1 from public.tenant_members where tenant_id = tid and user_id = (select auth.uid()));
$$;
revoke all on function public.is_tenant_member(uuid) from public, anon;
grant execute on function public.is_tenant_member(uuid) to authenticated, service_role;

drop policy "members read orders" on public.orders;
drop policy "members read order items" on public.order_items;
drop policy "members read order events" on public.order_events;
drop policy "members read printers" on public.printers;
drop policy "members read print jobs" on public.print_jobs;

create policy "members read orders" on public.orders
  for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "members read order items" on public.order_items
  for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "members read order events" on public.order_events
  for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "members read printers" on public.printers
  for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "members read print jobs" on public.print_jobs
  for select to authenticated using (public.is_tenant_member(tenant_id));

-- La console ne reçoit plus que le strict nécessaire : la dernière activité d'un snack, et la base de la commission
-- Winorder (paiements en ligne). Ni chiffre d'affaires, ni nombre de commandes, ni détail par jour.
drop function public.platform_tenant_stats(date, date);
drop function public.platform_daily(date, date);
drop function public.platform_tenant_daily(date, date);

create function public.platform_tenant_activity(p_from date, p_to date)
returns table (tenant_id uuid, commission_base_cents bigint, last_order_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select
    t.id,
    coalesce((select sum(o.total_cents) from public.orders o
      where o.tenant_id = t.id and o.business_date between p_from and p_to
        and o.payment_method = 'online' and o.payment_status = 'paid' and o.status in ('preparing', 'ready', 'completed')), 0)::bigint,
    (select max(x.created_at) from public.orders x where x.tenant_id = t.id)
  from public.tenants t;
$$;
revoke all on function public.platform_tenant_activity(date, date) from public, anon, authenticated;
grant execute on function public.platform_tenant_activity(date, date) to service_role;
