-- Where a marked movie's copy is: a disc, Apple TV, Prime Video, or somewhere
-- else. A drawn movie bought from one of the two stores then opens there
-- instead of only saying "You have it". Unsaid is null, which is every mark
-- made before this and any mark someone leaves at one tap. See
-- output/designs/i-have-it.md.

begin;

alter table public.user_owned_movies
  add column place text check (place in ('disc', 'apple_tv', 'prime_video', 'other'));

-- Says where your copy is; null takes the answer back. Naming a place says you
-- have the movie, so it goes through set_my_movie_owned: if the mark came off
-- on another screen in the meantime, this puts it back whole, service
-- included. Returns the services list as saved, as that function does.
create function public.set_my_movie_copy_place(p_tmdb_id bigint, p_place text)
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

  if p_place is not null then
    v_services := public.set_my_movie_owned(p_tmdb_id, true);
  else
    select streaming_services into v_services
    from public.profiles
    where id = auth.uid();
  end if;

  update public.user_owned_movies
  set place = p_place
  where user_id = auth.uid()
    and tmdb_id = p_tmdb_id;

  return coalesce(v_services, '{}');
end;
$$;

revoke all on function public.set_my_movie_copy_place(bigint, text) from public, anon;
grant execute on function public.set_my_movie_copy_place(bigint, text) to authenticated;

commit;
