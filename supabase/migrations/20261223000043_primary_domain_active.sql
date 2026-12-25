-- Un domaine vérifié (DNS) n'est donné aux clients (partage, QR code, e-mails, balise canonique) qu'une fois ACTIF chez
-- l'hébergeur : avant, il ne répond pas encore, et un QR code imprimé avec lui ne mènerait nulle part.
create or replace function public.primary_domain(p_slug text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select d.domain
  from public.tenant_domains d
  join public.tenants t on t.id = d.tenant_id
  where t.slug = p_slug and d.status = 'verified' and d.kind = 'custom' and d.hosting_state = 'ok'
  order by d.is_primary desc, d.verified_at asc nulls last
  limit 1;
$$;
