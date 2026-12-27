-- Commission de Winorder sur les paiements en ligne : un pourcentage, un montant fixe par commande, ou les deux.

alter table public.tenant_payments
  add column platform_fee_fixed_cents int not null default 0 check (platform_fee_fixed_cents between 0 and 500);

-- La commission réellement demandée à Stripe est notée sur la commande : changer le tarif ne réécrit pas le passé.
alter table public.orders
  add column platform_fee_cents int not null default 0 check (platform_fee_cents >= 0);

drop function public.platform_tenant_activity(date, date);
create function public.platform_tenant_activity(p_from date, p_to date)
returns table (tenant_id uuid, commission_cents bigint, last_order_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select
    t.id,
    coalesce((select sum(o.platform_fee_cents) from public.orders o
      where o.tenant_id = t.id and o.business_date between p_from and p_to
        and o.payment_method = 'online' and o.payment_status = 'paid' and o.status in ('preparing', 'ready', 'completed')), 0)::bigint,
    (select max(x.created_at) from public.orders x where x.tenant_id = t.id)
  from public.tenants t;
$$;
revoke all on function public.platform_tenant_activity(date, date) from public, anon, authenticated;
grant execute on function public.platform_tenant_activity(date, date) to service_role;
