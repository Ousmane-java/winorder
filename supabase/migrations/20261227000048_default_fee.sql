-- Chaque nouveau snack démarre avec 0,50 € de commission par commande payée en ligne (réglable ensuite par l'opérateur).

-- Les snacks déjà là ne changent pas : ceux qui n'ont pas encore de réglage de paiement restent à 0.
insert into public.tenant_payments (tenant_id, platform_fee_fixed_cents)
  select id, 0 from public.tenants
  on conflict (tenant_id) do nothing;

alter table public.tenant_payments alter column platform_fee_fixed_cents set default 50;

create function public.add_tenant_payments()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.tenant_payments (tenant_id) values (new.id) on conflict (tenant_id) do nothing;
  return new;
end;
$$;
revoke all on function public.add_tenant_payments() from public, anon, authenticated;

create trigger tenants_default_fee
  after insert on public.tenants
  for each row execute function public.add_tenant_payments();
