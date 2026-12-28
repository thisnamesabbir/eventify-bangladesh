alter table public.communities
  add column if not exists is_official boolean not null default false;

revoke insert on public.communities from authenticated;
grant insert (name, slug, description, is_private, owner_id)
  on public.communities to authenticated;

alter table public.platform_announcements
  add column if not exists is_pinned boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists communities_single_official_idx
  on public.communities (is_official)
  where is_official;

do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.communities'::regclass
      and conname = 'communities_official_slug_reserved'
  ) then
    alter table public.communities
      add constraint communities_official_slug_reserved
      check (slug <> 'eventify-official' or is_official)
      not valid;
  end if;
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conrelid = 'public.communities'::regclass
      and conname = 'communities_official_name_reserved'
  ) then
    alter table public.communities
      add constraint communities_official_name_reserved
      check (pg_catalog.lower(pg_catalog.btrim(name)) <> 'eventify official' or is_official)
      not valid;
  end if;
end
$$;

create index if not exists platform_announcements_pinned_idx
  on public.platform_announcements (published_at desc)
  where is_published and is_pinned;

create table if not exists public.platform_announcement_comments (
  id uuid primary key default gen_random_uuid(),
  announcement_id uuid not null references public.platform_announcements (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists platform_announcement_comments_feed_idx
  on public.platform_announcement_comments (announcement_id, created_at);

create table if not exists public.platform_announcement_reactions (
  announcement_id uuid not null references public.platform_announcements (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reaction text not null check (reaction in ('👍', '❤️', '😂', '🎉', '👀', '🔥')),
  created_at timestamptz not null default now(),
  primary key (announcement_id, user_id, reaction)
);

alter table public.platform_announcement_comments enable row level security;
alter table public.platform_announcement_reactions enable row level security;

revoke all on public.platform_announcement_comments, public.platform_announcement_reactions
  from anon, authenticated;
grant select, insert, delete on public.platform_announcement_comments to authenticated;
grant select, insert, delete on public.platform_announcement_reactions to authenticated;

drop policy if exists "Active users read published announcement comments" on public.platform_announcement_comments;
create policy "Active users read published announcement comments"
  on public.platform_announcement_comments for select to authenticated
  using (
    public.is_active_account()
    and exists (
      select 1 from public.platform_announcements a
      where a.id = announcement_id and a.is_published
    )
  );

drop policy if exists "Active users comment on published announcements" on public.platform_announcement_comments;
create policy "Active users comment on published announcements"
  on public.platform_announcement_comments for insert to authenticated
  with check (
    author_id = auth.uid()
    and public.is_active_account()
    and exists (
      select 1 from public.platform_announcements a
      where a.id = announcement_id and a.is_published
    )
  );

drop policy if exists "Authors and super admins delete announcement comments" on public.platform_announcement_comments;
create policy "Authors and super admins delete announcement comments"
  on public.platform_announcement_comments for delete to authenticated
  using ((author_id = auth.uid() and public.is_active_account()) or public.is_super_admin());

drop policy if exists "Active users read published announcement reactions" on public.platform_announcement_reactions;
create policy "Active users read published announcement reactions"
  on public.platform_announcement_reactions for select to authenticated
  using (
    public.is_active_account()
    and exists (
      select 1 from public.platform_announcements a
      where a.id = announcement_id and a.is_published
    )
  );

drop policy if exists "Active users react to published announcements" on public.platform_announcement_reactions;
create policy "Active users react to published announcements"
  on public.platform_announcement_reactions for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.is_active_account()
    and exists (
      select 1 from public.platform_announcements a
      where a.id = announcement_id and a.is_published
    )
  );

drop policy if exists "Users remove their announcement reactions" on public.platform_announcement_reactions;
create policy "Users remove their announcement reactions"
  on public.platform_announcement_reactions for delete to authenticated
  using (user_id = auth.uid() and public.is_active_account());

drop policy if exists "Only super admins update official communities" on public.communities;
create policy "Only super admins update official communities"
  on public.communities as restrictive for update to authenticated
  using (not is_official or public.is_super_admin())
  with check (not is_official or public.is_super_admin());

drop policy if exists "Only super admins delete official communities" on public.communities;
drop policy if exists "Official communities cannot be deleted" on public.communities;
create policy "Official communities cannot be deleted"
  on public.communities as restrictive for delete to authenticated
  using (not is_official);

drop policy if exists "Authenticated users view published platform announcements" on public.platform_announcements;
create policy "Authenticated users view published platform announcements"
  on public.platform_announcements for select to authenticated
  using (is_published and public.is_active_account());

drop policy if exists "Members send messages to accessible channels" on public.community_messages;
create policy "Members send messages to accessible channels"
  on public.community_messages for insert to authenticated
  with check (
    author_id = auth.uid()
    and public.can_access_community_channel(channel_id)
    and not exists (
      select 1
      from public.community_channels ch
      join public.communities c on c.id = ch.community_id
      where ch.id = channel_id
        and ch.name = 'announcements'
        and c.is_official
        and not public.is_super_admin()
    )
    and not exists (
      select 1
      from public.community_channels ch
      join public.community_members cm on cm.community_id = ch.community_id
      where ch.id = channel_id
        and cm.user_id = auth.uid()
        and cm.muted_until > pg_catalog.now()
    )
  );

create or replace function public.prevent_official_identity_impersonation()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  identity_changed boolean;
begin
  if tg_op = 'INSERT' then
    identity_changed := true;
  else
    identity_changed :=
      new.full_name is distinct from old.full_name
      or new.username is distinct from old.username;
  end if;

  if identity_changed and (
    pg_catalog.lower(pg_catalog.btrim(new.full_name)) = 'eventify official'
    or new.username = 'eventifyofficial'
  ) and not public.is_super_admin() then
    raise exception using errcode = '42501', message = 'The Eventify Official identity is reserved.';
  end if;
  return new;
end;
$$;

create or replace function public.guard_official_community_flag()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.is_official and (
    not new.is_official
    or new.slug <> 'eventify-official'
    or pg_catalog.lower(pg_catalog.btrim(new.name)) <> 'eventify official'
  ) then
    raise exception using errcode = '42501', message = 'The official community identity cannot be changed.';
  end if;

  if new.is_official and not public.is_super_admin() then
    raise exception using errcode = '42501', message = 'Only an active Super Admin can manage the official community.';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_official_community_flag on public.communities;
create trigger guard_official_community_flag
  before insert or update on public.communities
  for each row execute function public.guard_official_community_flag();

drop trigger if exists prevent_official_identity_impersonation on public.profiles;
create trigger prevent_official_identity_impersonation
  before insert or update of full_name, username on public.profiles
  for each row execute function public.prevent_official_identity_impersonation();

create or replace function public.set_platform_announcement_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists set_platform_announcement_updated_at on public.platform_announcements;
create trigger set_platform_announcement_updated_at
  before update on public.platform_announcements
  for each row execute function public.set_platform_announcement_updated_at();

create or replace function public.ensure_eventify_official_community()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  official_community_id uuid;
begin
  if not public.is_super_admin() then
    raise exception using errcode = '42501', message = 'Active Super Admin access is required.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('eventify-official-community', 0)
  );

  select c.id into official_community_id
  from public.communities c
  where c.is_official
  limit 1
  for update;

  if official_community_id is not null then
    insert into public.admin_audit_logs (actor_id, action, entity, entity_id, details)
    values (
      auth.uid(),
      'ensure_official_community',
      'community',
      official_community_id::text,
      '{"is_official":true}'::jsonb
    );
    return official_community_id;
  end if;

  if exists (
    select 1 from public.communities c
    where (c.slug = 'eventify-official' or pg_catalog.lower(pg_catalog.btrim(c.name)) = 'eventify official')
      and not c.is_official
  ) then
    raise exception using
      errcode = '23505',
      message = 'The reserved Eventify official community slug is already in use. Review that existing community before provisioning the official space.';
  end if;

  insert into public.communities (name, slug, description, is_private, owner_id, is_official)
  values (
    'EVENTIFY OFFICIAL',
    'eventify-official',
    'Official Eventify updates, announcements, and community discussion.',
    false,
    auth.uid(),
    true
  )
  returning id into official_community_id;

  insert into public.admin_audit_logs (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'ensure_official_community',
    'community',
    official_community_id::text,
    '{"is_official":true}'::jsonb
  );

  return official_community_id;
end;
$$;

create or replace function public.manage_eventify_announcement(
  action_name text,
  target_announcement_id uuid default null,
  action_value jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  announcement_id uuid;
  announcement_title text;
  announcement_body text;
  should_publish boolean;
  should_pin boolean;
  existing_published_at timestamptz;
  result jsonb := '{}'::jsonb;
begin
  if not public.is_super_admin() then
    raise exception using errcode = '42501', message = 'Active Super Admin access is required.';
  end if;

  if action_name = 'save' then
    if jsonb_typeof(action_value -> 'is_published') is distinct from 'boolean' then
      raise exception using errcode = '22023', message = 'Choose whether the announcement should be published.';
    end if;

    announcement_title := btrim(coalesce(action_value ->> 'title', ''));
    announcement_body := btrim(coalesce(action_value ->> 'body', ''));
    should_publish := (action_value ->> 'is_published')::boolean;

    if char_length(announcement_title) not between 3 and 140
      or char_length(announcement_body) not between 5 and 5000 then
      raise exception using errcode = '22023', message = 'Announcement titles must be 3–140 characters and bodies 5–5,000 characters.';
    end if;

    if target_announcement_id is null then
      insert into public.platform_announcements (
        title, body, is_published, published_at, created_by
      )
      values (
        announcement_title,
        announcement_body,
        should_publish,
        case when should_publish then pg_catalog.now() else null end,
        auth.uid()
      )
      returning id into announcement_id;
    else
      select a.published_at into existing_published_at
      from public.platform_announcements a
      where a.id = target_announcement_id
      for update;

      if not found then
        raise exception using errcode = 'P0002', message = 'Announcement not found.';
      end if;

      update public.platform_announcements
      set title = announcement_title,
          body = announcement_body,
          is_published = should_publish,
          published_at = case
            when should_publish then coalesce(existing_published_at, pg_catalog.now())
            else null
          end
      where id = target_announcement_id
      returning id into announcement_id;
    end if;

  elsif action_name = 'publish' then
    if jsonb_typeof(action_value -> 'is_published') is distinct from 'boolean' then
      raise exception using errcode = '22023', message = 'A publication status is required.';
    end if;

    should_publish := (action_value ->> 'is_published')::boolean;
    update public.platform_announcements
    set is_published = should_publish,
        published_at = case when should_publish then coalesce(published_at, pg_catalog.now()) else null end
    where id = target_announcement_id
    returning id into announcement_id;

    if not found then
      raise exception using errcode = 'P0002', message = 'Announcement not found.';
    end if;

  elsif action_name = 'pin' then
    if jsonb_typeof(action_value -> 'is_pinned') is distinct from 'boolean' then
      raise exception using errcode = '22023', message = 'A pin status is required.';
    end if;

    should_pin := (action_value ->> 'is_pinned')::boolean;
    update public.platform_announcements
    set is_pinned = should_pin
    where id = target_announcement_id
    returning id into announcement_id;

    if not found then
      raise exception using errcode = 'P0002', message = 'Announcement not found.';
    end if;

  elsif action_name = 'delete' then
    delete from public.platform_announcements
    where id = target_announcement_id
    returning id into announcement_id;

    if not found then
      raise exception using errcode = 'P0002', message = 'Announcement not found.';
    end if;
  else
    raise exception using errcode = '22023', message = 'Unsupported official announcement action.';
  end if;

  result := jsonb_build_object('id', announcement_id);
  insert into public.admin_audit_logs (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    action_name,
    'platform_announcement',
    announcement_id::text,
    action_value
  );
  return result;
end;
$$;

revoke all on function public.set_platform_announcement_updated_at() from public, anon, authenticated;
revoke all on function public.guard_official_community_flag() from public, anon, authenticated;
revoke all on function public.prevent_official_identity_impersonation() from public, anon, authenticated;
revoke all on function public.ensure_eventify_official_community() from public, anon;
revoke all on function public.manage_eventify_announcement(text, uuid, jsonb) from public, anon;
grant execute on function public.ensure_eventify_official_community() to authenticated;
grant execute on function public.manage_eventify_announcement(text, uuid, jsonb) to authenticated;
