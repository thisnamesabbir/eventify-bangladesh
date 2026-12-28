-- Open World and community usability repair.
-- Additive migration: creates no duplicate communities and preserves existing data.

alter table public.communities
  add column if not exists is_official boolean not null default false,
  add column if not exists status text not null default 'active',
  add column if not exists profile_image_url text,
  add column if not exists cover_image_url text,
  add column if not exists category text not null default 'Other',
  add column if not exists tags text[] not null default '{}',
  add column if not exists rules text[] not null default '{}',
  add column if not exists is_discoverable boolean not null default true;

alter table public.platform_announcements
  add column if not exists is_pinned boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists communities_single_official_idx
  on public.communities (is_official)
  where is_official;

alter table public.communities drop constraint if exists communities_official_slug_reserved;
alter table public.communities drop constraint if exists communities_official_name_reserved;

alter table public.communities
  add constraint communities_open_world_slug_reserved
  check (slug <> 'open-world' or is_official) not valid,
  add constraint communities_open_world_name_reserved
  check (lower(btrim(name)) <> 'open world' or is_official) not valid;

create or replace function public.guard_official_community_flag()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_official and (
    new.slug <> 'open-world'
    or lower(btrim(new.name)) <> 'open world'
  ) then
    raise exception using errcode = '23514', message = 'Open World must use the reserved name and slug.';
  end if;

  if tg_op = 'UPDATE' and old.is_official and (
    not new.is_official
    or new.slug <> 'open-world'
    or lower(btrim(new.name)) <> 'open world'
  ) then
    raise exception using errcode = '42501', message = 'The Open World community identity cannot be changed.';
  end if;

  if new.is_official and not public.is_super_admin() then
    raise exception using errcode = '42501', message = 'Only an active Super Admin can manage Open World.';
  end if;
  return new;
end;
$$;

create or replace function public.ensure_open_world_community()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  world_id uuid;
  official_count integer;
begin
  if not public.is_super_admin() then
    raise exception using errcode = '42501', message = 'Active Super Admin access is required.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('eventify-open-world-community', 0)
  );

  select count(*) into official_count
  from public.communities
  where is_official;

  if official_count > 1 then
    raise exception using errcode = '23505', message = 'Multiple official communities exist. Resolve the duplicate official identity before provisioning Open World.';
  end if;

  select id into world_id
  from public.communities
  where is_official
  limit 1
  for update;

  if world_id is null then
    select id into world_id
    from public.communities
    where lower(name) = 'open world'
       or slug = 'open-world'
    limit 1;

    if world_id is not null then
      update public.communities
      set name = 'Open World',
          slug = 'open-world',
          is_official = true,
          is_private = false,
          status = 'active'
      where id = world_id;
    else
      insert into public.communities (
        name, slug, description, is_private, owner_id, is_official, status
      )
      values (
        'Open World',
        'open-world',
        'The permanent official EVENTIFY community for every registered member.',
        false,
        auth.uid(),
        true,
        'active'
      )
      returning id into world_id;
    end if;
  else
    update public.communities
    set name = 'Open World',
        slug = 'open-world',
        is_official = true,
        is_private = false,
        status = 'active'
    where id = world_id;
  end if;

  insert into public.community_members (community_id, user_id, role)
  select world_id, p.id,
         case when p.id = c.owner_id then 'owner' else 'member' end
  from public.profiles p
  cross join public.communities c
  where c.id = world_id
    and p.account_status = 'active'
    and not exists (
      select 1 from public.community_bans b
      where b.community_id = world_id and b.user_id = p.id
    )
  on conflict (community_id, user_id) do nothing;

  insert into public.admin_audit_logs (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'ensure_open_world',
    'community',
    world_id::text,
    jsonb_build_object('is_official', true, 'name', 'Open World')
  );

  return world_id;
end;
$$;

revoke all on function public.ensure_open_world_community() from public, anon;
grant execute on function public.ensure_open_world_community() to authenticated;

create or replace function public.ensure_eventify_official_community()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  return public.ensure_open_world_community();
end;
$$;

revoke all on function public.ensure_eventify_official_community() from public, anon;
grant execute on function public.ensure_eventify_official_community() to authenticated;

create or replace function public.create_community(
  name text,
  slug text,
  description text default '',
  is_private boolean default false,
  profile_image_url text default null,
  cover_image_url text default null,
  category text default 'Other',
  tags text[] default '{}',
  rules text[] default '{}',
  is_discoverable boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  community_id uuid;
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '28000', message = 'An active account is required.';
  end if;

  name := btrim(name);
  slug := pg_catalog.lower(btrim(slug));
  description := btrim(coalesce(description, ''));
  category := btrim(coalesce(category, 'Other'));

  if char_length(name) not between 3 and 80 then
    raise exception using errcode = '23514', message = 'Community name must be between 3 and 80 characters.';
  end if;
  if slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(slug) > 90 then
    raise exception using errcode = '23514', message = 'Community URL name is invalid.';
  end if;
  if char_length(description) > 1000 then
    raise exception using errcode = '22023', message = 'Community description is too long.';
  end if;
  if slug in ('open-world', 'eventify-official') or lower(name) in ('open world', 'eventify official') then
    raise exception using errcode = '42501', message = 'The official community identity is reserved.';
  end if;

  if cardinality(coalesce(tags, '{}')) > 20 or cardinality(coalesce(rules, '{}')) > 20 then
    raise exception using errcode = '22023', message = 'Community tags and rules support at most 20 entries each.';
  end if;

  insert into public.communities (
    name, slug, description, is_private, owner_id,
    profile_image_url, cover_image_url, category, tags, rules,
    is_discoverable, status, is_official
  )
  values (
    name, slug, description, coalesce(is_private, false), auth.uid(),
    nullif(profile_image_url, ''), nullif(cover_image_url, ''),
    category, coalesce(tags, '{}'), coalesce(rules, '{}'),
    coalesce(is_discoverable, true), 'active', false
  )
  returning id into community_id;

  return community_id;
end;
$$;

revoke all on function public.create_community(text, text, text, boolean, text, text, text, text[], text[], boolean) from public, anon;
grant execute on function public.create_community(text, text, text, boolean, text, text, text, text[], text[], boolean) to authenticated;

create or replace function public.add_active_user_to_open_world()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  world_id uuid;
begin
  if new.account_status = 'active' then
    select id into world_id
    from public.communities
    where is_official
    limit 1;

    if world_id is not null then
      insert into public.community_members (community_id, user_id, role)
      values (world_id, new.id, 'member')
      on conflict (community_id, user_id) do nothing;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.add_active_user_to_open_world() from public, anon, authenticated;

drop trigger if exists add_active_user_to_open_world on public.profiles;
create trigger add_active_user_to_open_world
after insert or update of account_status on public.profiles
for each row execute function public.add_active_user_to_open_world();

create or replace function public.leave_community(target_community_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  comm record;
begin
  if caller_id is null or not public.is_active_account() then
    raise exception using errcode = '28000', message = 'An active account is required.';
  end if;

  select id, owner_id, is_official into comm
  from public.communities
  where id = target_community_id;

  if comm.id is null then
    raise exception using errcode = 'P0002', message = 'Community not found.';
  end if;

  if comm.is_official or coalesce(comm.owner_id, '00000000-0000-0000-0000-000000000000') = caller_id then
    raise exception using errcode = '42501', message = 'You cannot leave Open World or leave before transferring ownership.';
  end if;

  delete from public.community_members
  where community_id = target_community_id and user_id = caller_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'Community membership not found.';
  end if;
end;
$$;

revoke all on function public.leave_community(uuid) from public, anon;
grant execute on function public.leave_community(uuid) to authenticated;

create or replace function public.search_community_directory(
  search_term text default '',
  category_filter text default null,
  tag_filter text default null,
  visibility_filter text default 'all',
  sort_by text default 'latest',
  page_size integer default 12,
  page_offset integer default 0
)
returns table (
  id uuid,
  name text,
  slug text,
  description text,
  is_private boolean,
  profile_image_url text,
  cover_image_url text,
  category text,
  tags text[],
  rules text[],
  created_at timestamptz,
  owner_id uuid,
  member_count bigint,
  is_member boolean,
  has_pending_request boolean,
  is_official boolean,
  total_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with visible_communities as (
    select c.*
    from public.communities c
    where auth.uid() is not null
      and public.is_active_account()
      and c.status = 'active'
      and (not c.is_private or c.is_discoverable or public.is_community_member(c.id))
      and (
        coalesce(visibility_filter, 'all') not in ('public', 'private')
        or (visibility_filter = 'private' and c.is_private)
        or (visibility_filter = 'public' and not c.is_private)
      )
      and (coalesce(btrim(search_term), '') = '' or c.name ilike '%' || left(btrim(search_term), 80) || '%' or c.slug ilike '%' || left(btrim(search_term), 80) || '%')
      and (category_filter is null or c.category = category_filter)
      and (tag_filter is null or exists (select 1 from unnest(c.tags) tag where lower(tag) = lower(tag_filter)))
  ), counted as (
    select c.*,
      (select count(*) from public.community_members cm where cm.community_id = c.id) as member_count,
      exists (select 1 from public.community_members cm where cm.community_id = c.id and cm.user_id = auth.uid()) as is_member,
      exists (select 1 from public.community_join_requests r where r.community_id = c.id and r.user_id = auth.uid() and r.status = 'pending') as has_pending_request,
      count(*) over () as total_count
    from visible_communities c
  )
  select c.id, c.name, c.slug, c.description, c.is_private,
    c.profile_image_url, c.cover_image_url, c.category, c.tags, c.rules,
    c.created_at, c.owner_id, c.member_count, c.is_member,
    c.has_pending_request, c.is_official, c.total_count
  from counted c
  order by c.is_official desc,
    case when sort_by = 'members' then c.member_count end desc nulls last,
    c.created_at desc
  limit greatest(1, least(coalesce(page_size, 12), 50))
  offset greatest(0, coalesce(page_offset, 0));
$$;

revoke all on function public.search_community_directory(text, text, text, text, text, integer, integer) from public, anon;
grant execute on function public.search_community_directory(text, text, text, text, text, integer, integer) to authenticated;
