-- Recommend one movie to one person: a link that carries the movie and a line
-- about why. Whoever opens it can look without an account, and adding it makes
-- it their own slip in their own bowl. There is no inbox, no reply and no word
-- back to the sender -- see output/designs/recommend-a-movie.md.
--
-- Only the TMDB id is kept, never a copy of TMDB's title or poster: the page
-- asks TMDB when it is opened, so nothing here ages past TMDB's cache limit
-- and a link cannot claim to be a movie it is not.

begin;

create table public.movie_recommendations (
  token text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  tmdb_id bigint not null check (tmdb_id > 0),
  note text check (note is null or char_length(note) between 1 and 300),
  created_at timestamptz not null default now()
);

-- Sharing the same words about the same movie again is the same link.
create unique index movie_recommendations_same_idx
  on public.movie_recommendations (user_id, tmdb_id, md5(coalesce(note, '')));

-- Sealed: only the two functions below read or write it.
alter table public.movie_recommendations enable row level security;
revoke all on table public.movie_recommendations from public, anon, authenticated, service_role;

create function public.create_movie_recommendation(p_tmdb_id bigint, p_note text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := nullif(pg_catalog.btrim(coalesce(p_note, ''), E' \t\r\n'), '');
  v_token text;
begin
  if auth.uid() is null then
    raise exception 'Sign in to recommend a movie'
      using errcode = '42501';
  end if;
  if p_tmdb_id is null or p_tmdb_id <= 0 then
    raise exception 'Only a movie from the movie database can be recommended'
      using errcode = '22023';
  end if;
  if pg_catalog.char_length(v_note) > 300 then
    raise exception 'Keep it to 300 characters'
      using errcode = '22023';
  end if;

  -- One at a time per person, so the daily count below holds and a double tap
  -- finds the first tap's link.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('movie_recommendations:' || auth.uid()::text, 0)
  );

  select recommendation.token into v_token
  from public.movie_recommendations recommendation
  where recommendation.user_id = auth.uid()
    and recommendation.tmdb_id = p_tmdb_id
    and recommendation.note is not distinct from v_note;
  if found then
    return v_token;
  end if;

  -- Far more than anyone recommends, and an end to a script.
  if (
    select count(*)
    from public.movie_recommendations recommendation
    where recommendation.user_id = auth.uid()
      and recommendation.created_at > pg_catalog.now() - interval '1 day'
  ) >= 50 then
    raise exception 'That is a lot of recommendations for one day. Try again tomorrow.'
      using errcode = 'P0001';
  end if;

  insert into public.movie_recommendations (token, user_id, tmdb_id, note)
  values (
    pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''),
    auth.uid(),
    p_tmdb_id,
    v_note
  )
  returning token into v_token;
  return v_token;
end;
$$;

-- The one public read: which movie, why, and the name the sender goes by. The
-- server reads it too, to put the movie in the message's preview.
create function public.get_movie_recommendation(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'tmdb_id', recommendation.tmdb_id,
    'note', recommendation.note,
    'from_name', profile.display_name
  )
  from public.movie_recommendations recommendation
  left join public.profiles profile on profile.id = recommendation.user_id
  where p_token is not null
    and recommendation.token = p_token;
$$;

revoke all on function public.create_movie_recommendation(bigint, text) from public, anon;
revoke all on function public.get_movie_recommendation(text) from public;
grant execute on function public.create_movie_recommendation(bigint, text) to authenticated;
grant execute on function public.get_movie_recommendation(text) to anon, authenticated, service_role;

commit;
