-- Nos sorties — installation de la synchronisation en direct (à coller une seule fois dans Supabase :
-- menu « SQL Editor », « New query », coller tout ce fichier, puis « Run »).
-- Chaque couple a son « espace » ; seules les deux personnes de l'espace peuvent lire ou modifier ses sorties et ses photos.

create table if not exists public.couples (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  created_at timestamptz default now()
);

create table if not exists public.members (
  couple_id uuid references public.couples(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  joined_at timestamptz default now(),
  primary key (couple_id, user_id)
);

-- Sorties, idées et réglages : une ligne par élément. « updated » (millisecondes) départage deux modifications :
-- la plus récente gagne. Une suppression garde la ligne avec deleted = true, pour qu'elle passe sur l'autre téléphone.
create sequence if not exists public.items_rev;
create table if not exists public.items (
  couple_id uuid references public.couples(id) on delete cascade,
  id text not null,
  kind text not null check (kind in ('sortie', 'idee', 'settings')),
  data jsonb,
  updated bigint not null,
  deleted boolean not null default false,
  rev bigint not null default nextval('public.items_rev'),  -- numéro donné par le serveur à chaque modification
  primary key (couple_id, id)
);
create index if not exists items_rev_idx on public.items (couple_id, rev);

alter table public.couples enable row level security;
alter table public.members enable row level security;
alter table public.items enable row level security;

create or replace function public.my_couple() returns uuid
language sql stable security definer set search_path = public as $$
  select couple_id from public.members where user_id = auth.uid() limit 1
$$;

drop policy if exists "voir son espace" on public.couples;
create policy "voir son espace" on public.couples for select using (id = public.my_couple());
drop policy if exists "voir les membres" on public.members;
create policy "voir les membres" on public.members for select using (couple_id = public.my_couple());
drop policy if exists "lire les sorties" on public.items;
create policy "lire les sorties" on public.items for select using (couple_id = public.my_couple());

-- Créer son espace : renvoie le code à donner à l'autre.
create or replace function public.create_couple() returns text
language plpgsql security definer set search_path = public as $$
declare c uuid; k text;
begin
  if auth.uid() is null then raise exception 'Connectez-vous d''abord.'; end if;
  select couple_id into c from members where user_id = auth.uid() limit 1;
  if c is not null then select code into k from couples where id = c; return k; end if;
  loop
    k := upper(substr(translate(md5(random()::text || clock_timestamp()::text), '01', ''), 1, 6));
    exit when length(k) = 6 and not exists (select 1 from couples where code = k);
  end loop;
  insert into couples (code) values (k) returning id into c;
  insert into members (couple_id, user_id) values (c, auth.uid());
  return k;
end $$;

-- Rejoindre l'espace de l'autre avec son code (deux personnes au plus).
create or replace function public.join_couple(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare c uuid; n int;
begin
  if auth.uid() is null then raise exception 'Connectez-vous d''abord.'; end if;
  select id into c from couples where code = upper(trim(p_code));
  if c is null then raise exception 'Code inconnu. Vérifiez-le.'; end if;
  if exists (select 1 from members where user_id = auth.uid() and couple_id = c) then return upper(trim(p_code)); end if;
  if exists (select 1 from members where user_id = auth.uid()) then raise exception 'Ce compte est déjà dans un autre espace.'; end if;
  select count(*) into n from members where couple_id = c;
  if n >= 2 then raise exception 'Cet espace a déjà deux personnes.'; end if;
  insert into members (couple_id, user_id) values (c, auth.uid());
  return upper(trim(p_code));
end $$;

-- Enregistrer un élément : n'écrase jamais une version plus récente.
create or replace function public.put_item(p_id text, p_kind text, p_data jsonb, p_updated bigint, p_deleted boolean) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid := public.my_couple();
begin
  if c is null then raise exception 'Aucun espace partagé.'; end if;
  insert into items (couple_id, id, kind, data, updated, deleted)
  values (c, p_id, p_kind, case when p_deleted then null else p_data end, p_updated, p_deleted)
  on conflict (couple_id, id) do update
    set kind = excluded.kind, data = excluded.data, updated = excluded.updated, deleted = excluded.deleted,
        rev = nextval('public.items_rev')
    where items.updated < excluded.updated;
end $$;

revoke all on function public.create_couple() from anon;
revoke all on function public.join_couple(text) from anon;
revoke all on function public.put_item(text, text, jsonb, bigint, boolean) from anon;

-- Mises à jour en direct.
do $$ begin
  alter publication supabase_realtime add table public.items;
exception when duplicate_object then null; end $$;

-- Photos et vidéos : dossier « media/<espace>/ », privé.
insert into storage.buckets (id, name, public) values ('media', 'media', false) on conflict (id) do nothing;

drop policy if exists "media lire" on storage.objects;
create policy "media lire" on storage.objects for select to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = public.my_couple()::text);
drop policy if exists "media ajouter" on storage.objects;
create policy "media ajouter" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = public.my_couple()::text);
drop policy if exists "media modifier" on storage.objects;
create policy "media modifier" on storage.objects for update to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = public.my_couple()::text);
drop policy if exists "media supprimer" on storage.objects;
create policy "media supprimer" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = public.my_couple()::text);
