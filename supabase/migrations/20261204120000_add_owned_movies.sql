-- Movies a person can watch without any service they pay for: a disc on the
-- shelf, a copy bought on Apple TV or Prime Video, a free service the movie
-- data does not track yet. Marking one makes the app treat it as carried by
-- that person's "I have it" service, which sits in their ranked services like
-- any other. See output/designs/i-have-it.md.
--
-- A mark is per person and per TMDB movie, so it follows the movie into every
-- bowl and survives drawing it. Custom titles have no shared id and are never
-- marked.

begin;

create table public.user_owned_movies (
  user_id uuid not null references public.profiles(id) on delete cascade,
  tmdb_id bigint not null check (tmdb_id > 0),
  created_at timestamptz not null default now(),
  primary key (user_id, tmdb_id)
);

alter table public.user_owned_movies enable row level security;

-- Each person reads their own; writes go through the function below, which
-- also puts the service the marks count under into their list.
revoke all on table public.user_owned_movies from public, anon, authenticated, service_role;
grant select on table public.user_owned_movies to authenticated;
grant select, insert, update, delete on table public.user_owned_movies to service_role;

create policy user_owned_movies_select_own
on public.user_owned_movies
for select to authenticated
using (user_id = auth.uid());

-- Marks or unmarks a movie as one you have. The first mark appends "I have
-- it" to your services, at the end, so it changes nothing about the order you
-- already chose; taking a mark off never removes the service. Returns the
-- services list as saved, so the page can show the new row without a reload.
create function public.set_my_movie_owned(p_tmdb_id bigint, p_owned boolean)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_services text[];
begin
  if auth.uid() is null then
    raise exception 'Sign in to mark movies'
      using errcode = '42501';
  end if;

  if p_tmdb_id is null or p_tmdb_id <= 0 then
    raise exception 'Only movies from the movie database can be marked'
      using errcode = '22023';
  end if;

  if coalesce(p_owned, false) then
    insert into public.user_owned_movies (user_id, tmdb_id)
    values (auth.uid(), p_tmdb_id)
    on conflict do nothing;

    update public.profiles
    set streaming_services = coalesce(streaming_services, '{}') || array['I have it']
    where id = auth.uid()
      and not ('I have it' = any (coalesce(streaming_services, '{}')));
  else
    delete from public.user_owned_movies
    where user_id = auth.uid()
      and tmdb_id = p_tmdb_id;
  end if;

  select coalesce(streaming_services, '{}') into v_services
  from public.profiles
  where id = auth.uid();

  return coalesce(v_services, '{}');
end;
$$;

revoke all on function public.set_my_movie_owned(bigint, boolean) from public, anon;
grant execute on function public.set_my_movie_owned(bigint, boolean) to authenticated;

commit;
