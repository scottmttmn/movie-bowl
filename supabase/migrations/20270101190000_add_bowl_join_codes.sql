begin;

-- Join on the couch: the owner shows a code, the person next to them scans it
-- and is a member, with no address to type and no mail to wait for. A code
-- lasts ten minutes and lets one person in. Email invitations are untouched:
-- they are addressed to someone, and this is for whoever is in the room. See
-- output/designs/join-code.md.

create table public.bowl_join_codes (
  token text primary key,
  bowl_id uuid not null references public.bowls(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz
);

create index bowl_join_codes_bowl_idx on public.bowl_join_codes (bowl_id);

-- Sealed: only the two functions below read or write it.
alter table public.bowl_join_codes enable row level security;
revoke all on table public.bowl_join_codes from public, anon, authenticated, service_role;

-- The bowl's code, for its owner. One nobody has used is shown again while it
-- has five minutes left, so closing and reopening the sheet keeps the square
-- someone is pointing at, and nobody scans one about to lapse while they still
-- have to sign in. A replaced code keeps its own ten minutes, because it may
-- have been sent as a link. Answers the seconds left rather than a time, so a
-- phone whose clock is wrong still counts down correctly.
create function public.get_bowl_join_code(p_bowl_id uuid)
returns table (token text, seconds_left integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code public.bowl_join_codes%rowtype;
begin
  if auth.uid() is null or not public.is_bowl_owner(p_bowl_id) then
    raise exception 'Only the bowl''s owner can invite people.'
      using errcode = '42501';
  end if;

  delete from public.bowl_join_codes code
  where code.bowl_id = p_bowl_id
    and code.expires_at <= now();

  select * into v_code
  from public.bowl_join_codes code
  where code.bowl_id = p_bowl_id
    and code.created_by = auth.uid()
    and code.used_at is null
    and code.expires_at > now() + interval '5 minutes'
  order by code.expires_at desc
  limit 1;

  if not found then
    insert into public.bowl_join_codes (token, bowl_id, created_by, expires_at)
    values (
      pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''),
      p_bowl_id,
      auth.uid(),
      now() + interval '10 minutes'
    )
    returning * into v_code;
  end if;

  return query
  select v_code.token, floor(extract(epoch from v_code.expires_at - now()))::integer;
end;
$$;

-- Scanning it. Answers the bowl joined.
create function public.join_bowl_with_code(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code public.bowl_join_codes%rowtype;
  v_owner_id uuid;
  v_email text := lower(trim(coalesce(auth.email(), '')));
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to join a bowl.'
      using errcode = '42501';
  end if;

  -- Locked, so two people scanning at once are taken one after the other and
  -- the second finds it used.
  select * into v_code
  from public.bowl_join_codes code
  where code.token = p_token
  for update;

  if found then
    select b.owner_id into v_owner_id
    from public.bowls b
    where b.id = v_code.bowl_id
    for key share;
  end if;

  -- Someone already in the bowl just goes to it, without spending the code:
  -- the owner opening their own link, or a page that asked twice.
  if v_owner_id is not null and (
    v_owner_id = auth.uid() or exists (
      select 1 from public.bowl_members m
      where m.bowl_id = v_code.bowl_id and m.user_id = auth.uid()
    )
  ) then
    return v_code.bowl_id;
  end if;

  -- Unknown, lapsed, used, and made by someone who has since handed the bowl
  -- over all read the same. A used code never admits again, so it cannot undo
  -- a removal.
  if v_owner_id is null
    or v_code.used_at is not null
    or v_code.expires_at <= now()
    or v_code.created_by <> v_owner_id then
    raise exception 'This code has expired or was already used. Ask for a new one.'
      using errcode = 'P0001';
  end if;

  update public.bowl_join_codes
  set used_at = now()
  where token = v_code.token;

  -- An email invitation to the same bowl is answered by this, or it would
  -- stay on both people's lists. Before the membership, the order
  -- accept_bowl_invite takes them in, so the two cannot deadlock.
  if v_email <> '' then
    update public.bowl_invites
    set accepted_at = now()
    where bowl_id = v_code.bowl_id
      and accepted_at is null
      and lower(trim(invited_email)) = v_email;
  end if;

  insert into public.bowl_members (bowl_id, user_id, role)
  values (v_code.bowl_id, auth.uid(), 'Member')
  on conflict do nothing;

  return v_code.bowl_id;
end;
$$;

revoke all on function public.get_bowl_join_code(uuid) from public, anon;
revoke all on function public.join_bowl_with_code(text) from public, anon;
grant execute on function public.get_bowl_join_code(uuid) to authenticated;
grant execute on function public.join_bowl_with_code(text) to authenticated;

comment on function public.get_bowl_join_code(uuid) is
  'The code a bowl''s owner shows so one person beside them can join.';
comment on function public.join_bowl_with_code(text) is
  'Joins the caller to the bowl whose unused, unexpired code they scanned.';

commit;
