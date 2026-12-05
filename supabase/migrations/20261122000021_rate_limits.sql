-- Limitation de débit PARTAGÉE entre tous les serveurs : une seule vérité, en base.
-- (La limite précédente vivait dans la mémoire d'un serveur : elle se perdait au redémarrage et ne comptait pas
--  les requêtes qui tombaient sur un autre serveur.)
--
-- Principe : « fenêtre glissante approchée » (sliding window counter). On compte les appels dans la fenêtre courante et
-- dans la fenêtre précédente (pondérée par ce qu'il en reste) : pas de rafale de 2 × la limite à la frontière de deux fenêtres.
-- L'incrément est atomique (verrou de ligne sur INSERT … ON CONFLICT), même avec 100 requêtes simultanées.
--
-- Les clés ne contiennent JAMAIS d'adresse IP ni d'e-mail en clair : l'appelant les hache avant (voir src/lib/rate-limit).

create table public.rate_limits (
  key text not null check (char_length(key) between 1 and 200),
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (key, window_start)
);
create index rate_limits_window_idx on public.rate_limits (window_start);

alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;
grant all on public.rate_limits to service_role;

-- Prend `p_cost` jeton(s) : renvoie si l'appel est AUTORISÉ, le total pondéré et, sinon, l'attente conseillée (secondes).
create or replace function public.rate_limit_take(p_key text, p_limit int, p_window_seconds int, p_cost int default 1)
returns table (allowed boolean, current_hits int, retry_after_seconds int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_win bigint := greatest(p_window_seconds, 1);
  v_cur_start timestamptz;
  v_prev_start timestamptz;
  v_cur int;
  v_prev int;
  v_elapsed numeric;
  v_weighted numeric;
  v_retry int := 0;
begin
  if p_key is null or char_length(p_key) < 1 or char_length(p_key) > 200 or p_limit < 1 or p_cost < 1 or p_cost > 1000 then
    raise exception 'appel de limitation invalide';
  end if;
  v_cur_start := to_timestamp((floor(extract(epoch from v_now))::bigint / v_win) * v_win);
  v_prev_start := v_cur_start - make_interval(secs => v_win);

  insert into public.rate_limits as r (key, window_start, hits)
  values (p_key, v_cur_start, p_cost)
  on conflict (key, window_start) do update set hits = r.hits + p_cost
  returning r.hits into v_cur;

  select r.hits into v_prev from public.rate_limits r where r.key = p_key and r.window_start = v_prev_start;
  v_elapsed := extract(epoch from (v_now - v_cur_start)) / v_win;
  v_weighted := coalesce(v_prev, 0) * (1 - v_elapsed) + v_cur;

  if v_weighted > p_limit then
    if v_cur > p_limit then
      -- la fenêtre courante est déjà pleine : il faut attendre sa fin, puis que son poids décroisse sous la limite
      v_retry := ceil((1 - v_elapsed) * v_win + (1 - p_limit::numeric / v_cur) * v_win);
    else
      -- seule la fenêtre précédente pèse encore : son poids décroît avec le temps
      v_retry := ceil(((v_weighted - p_limit) / v_prev) * v_win);
    end if;
    v_retry := greatest(1, least(v_retry, (v_win * 2)::int));
  end if;

  -- ménage opportuniste (≈ 1 appel sur 400) : la table ne grossit jamais sans fin, même sans tâche planifiée
  if random() < 0.0025 then
    delete from public.rate_limits where window_start < now() - interval '2 days';
  end if;

  return query select v_weighted <= p_limit, ceil(v_weighted)::int, v_retry;
end;
$$;

-- Même calcul SANS compter l'appel (pour « a-t-il déjà trop échoué ? » avant de consommer quoi que ce soit).
create or replace function public.rate_limit_peek(p_key text, p_limit int, p_window_seconds int)
returns table (allowed boolean, current_hits int, retry_after_seconds int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_win bigint := greatest(p_window_seconds, 1);
  v_cur_start timestamptz;
  v_prev_start timestamptz;
  v_cur int;
  v_prev int;
  v_elapsed numeric;
  v_weighted numeric;
  v_retry int := 0;
begin
  if p_key is null or char_length(p_key) < 1 or char_length(p_key) > 200 or p_limit < 1 then
    raise exception 'appel de limitation invalide';
  end if;
  v_cur_start := to_timestamp((floor(extract(epoch from v_now))::bigint / v_win) * v_win);
  v_prev_start := v_cur_start - make_interval(secs => v_win);
  select r.hits into v_cur from public.rate_limits r where r.key = p_key and r.window_start = v_cur_start;
  select r.hits into v_prev from public.rate_limits r where r.key = p_key and r.window_start = v_prev_start;
  v_cur := coalesce(v_cur, 0);
  v_elapsed := extract(epoch from (v_now - v_cur_start)) / v_win;
  v_weighted := coalesce(v_prev, 0) * (1 - v_elapsed) + v_cur;
  if v_weighted >= p_limit then
    if v_cur >= p_limit then
      v_retry := ceil((1 - v_elapsed) * v_win + (1 - p_limit::numeric / greatest(v_cur, 1)) * v_win);
    else
      v_retry := ceil(((v_weighted - p_limit + 1) / greatest(v_prev, 1)) * v_win);
    end if;
    v_retry := greatest(1, least(v_retry, (v_win * 2)::int));
  end if;
  -- « allowed » : il reste de la place pour au moins UN appel de plus
  return query select v_weighted < p_limit, ceil(v_weighted)::int, v_retry;
end;
$$;

-- Remise à zéro d'une clé (ex. après une connexion réussie : les échecs précédents ne comptent plus).
create or replace function public.rate_limit_reset(p_key text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.rate_limits where key = p_key;
$$;

-- Ménage complet : compteurs périmés et journal d'activité au-delà de la durée de conservation (RGPD : 13 mois par défaut).
-- À appeler une fois par jour (planificateur) ; le ménage opportuniste ci-dessus suffit en attendant.
create or replace function public.security_housekeeping(p_audit_days int default 400)
returns table (rate_limits_deleted int, audit_deleted int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rl int;
  v_audit int;
begin
  delete from public.rate_limits where window_start < now() - interval '2 days';
  get diagnostics v_rl = row_count;
  delete from public.audit_log where created_at < now() - make_interval(days => greatest(p_audit_days, 30));
  get diagnostics v_audit = row_count;
  return query select v_rl, v_audit;
end;
$$;

-- Seul le serveur (service_role) peut appeler ces fonctions : jamais un navigateur.
revoke all on function public.rate_limit_take(text, int, int, int) from public, anon, authenticated;
revoke all on function public.rate_limit_peek(text, int, int) from public, anon, authenticated;
revoke all on function public.rate_limit_reset(text) from public, anon, authenticated;
revoke all on function public.security_housekeeping(int) from public, anon, authenticated;
grant execute on function public.rate_limit_take(text, int, int, int) to service_role;
grant execute on function public.rate_limit_peek(text, int, int) to service_role;
grant execute on function public.rate_limit_reset(text) to service_role;
grant execute on function public.security_housekeeping(int) to service_role;
