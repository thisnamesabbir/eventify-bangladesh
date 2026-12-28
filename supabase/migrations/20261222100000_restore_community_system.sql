begin;

create table public.communities (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 3 and 100),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 60),
  short_description text not null check (char_length(btrim(short_description)) between 10 and 240),
  description text not null check (char_length(btrim(description)) between 20 and 8000),
  logo_url text check (logo_url is null or char_length(logo_url) <= 2048),
  cover_image_url text check (cover_image_url is null or char_length(cover_image_url) <= 2048),
  category text not null check (category in (
    'Technology', 'Programming', 'AI & Machine Learning', 'Cybersecurity',
    'Robotics', 'Entrepreneurship', 'Design', 'Gaming', 'Education',
    'Science', 'Other'
  )),
  rules text not null default '' check (char_length(rules) <= 6000),
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  location text check (location is null or char_length(location) <= 160),
  website_url text check (website_url is null or char_length(website_url) <= 2048),
  discord_url text check (discord_url is null or char_length(discord_url) <= 2048),
  owner_id uuid not null references auth.users (id) on delete restrict,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index communities_discovery_idx
  on public.communities (category, name) where is_active and visibility = 'public';
create index communities_owner_idx
  on public.communities (owner_id, created_at desc);

create table public.community_members (
  community_id uuid not null references public.communities (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'moderator', 'member')),
  joined_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (community_id, user_id)
);

create index community_members_user_idx
  on public.community_members (user_id, joined_at desc);
create index community_members_directory_idx
  on public.community_members (community_id, role, joined_at);

create table public.community_join_requests (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  message text not null default '' check (char_length(message) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (community_id, user_id)
);

create index community_join_requests_queue_idx
  on public.community_join_requests (community_id, status, created_at);

create table public.community_announcements (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 3 and 140),
  body text not null check (char_length(btrim(body)) between 5 and 5000),
  is_pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index community_announcements_feed_idx
  on public.community_announcements (community_id, is_pinned desc, created_at desc);

create table public.community_activities (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  organizer_id uuid not null references auth.users (id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 3 and 140),
  description text not null check (char_length(btrim(description)) between 10 and 5000),
  category text not null check (category in (
    'Coding challenge', 'Hackathon', 'Workshop', 'Study group', 'Team project',
    'Learning session', 'Competition', 'Community meetup', 'Other'
  )),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  registration_information text not null default '' check (char_length(registration_information) <= 2000),
  status text not null default 'open' check (status in ('planned', 'open', 'in_progress', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create index community_activities_schedule_idx
  on public.community_activities (community_id, starts_at desc);

create table public.community_activity_participants (
  activity_id uuid not null references public.community_activities (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'registered' check (status in ('registered', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (activity_id, user_id)
);

create index community_activity_participants_user_idx
  on public.community_activity_participants (user_id, created_at desc);

alter table public.events
  add column community_id uuid references public.communities (id) on delete set null;
create index events_community_schedule_idx
  on public.events (community_id, starts_at desc) where community_id is not null;
grant insert (community_id) on public.events to authenticated;

create or replace function public.set_community_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create trigger set_community_updated_at
  before update on public.communities
  for each row execute function public.set_community_updated_at();
create trigger set_community_join_request_updated_at
  before update on public.community_join_requests
  for each row execute function public.set_community_updated_at();
create trigger set_community_member_updated_at
  before update on public.community_members
  for each row execute function public.set_community_updated_at();
create trigger set_community_announcement_updated_at
  before update on public.community_announcements
  for each row execute function public.set_community_updated_at();
create trigger set_community_activity_updated_at
  before update on public.community_activities
  for each row execute function public.set_community_updated_at();
create trigger set_community_activity_participant_updated_at
  before update on public.community_activity_participants
  for each row execute function public.set_community_updated_at();

create or replace function public.is_community_member(target_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and public.is_active_account()
    and exists (
      select 1 from public.community_members m
      where m.community_id = target_community_id and m.user_id = auth.uid()
    );
$$;

create or replace function public.is_community_admin(target_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and public.is_active_account()
    and exists (
      select 1 from public.community_members m
      where m.community_id = target_community_id
        and m.user_id = auth.uid()
        and m.role in ('owner', 'admin')
    );
$$;

create or replace function public.is_community_moderator(target_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and public.is_active_account()
    and exists (
      select 1 from public.community_members m
      where m.community_id = target_community_id
        and m.user_id = auth.uid()
        and m.role in ('owner', 'admin', 'moderator')
    );
$$;

create or replace function public.can_view_community(target_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.communities c
    where c.id = target_community_id and c.is_active
      and (
        c.visibility = 'public'
        or (auth.uid() is not null and public.is_community_member(c.id))
      )
  );
$$;

create or replace function public.add_community_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.community_members (community_id, user_id, role)
  values (new.id, new.owner_id, 'owner');
  return new;
end;
$$;

create trigger add_community_owner
  after insert on public.communities
  for each row execute function public.add_community_owner();

create or replace function public.join_community(target_community_id uuid, request_message text default '')
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_visibility text;
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '28000', message = 'An active account is required.';
  end if;
  select c.visibility into target_visibility
  from public.communities c
  where c.id = target_community_id and c.is_active
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Community not found.';
  end if;
  if exists (
    select 1 from public.community_members m
    where m.community_id = target_community_id and m.user_id = auth.uid()
  ) then
    return 'member';
  end if;
  if target_visibility = 'public' then
    insert into public.community_members (community_id, user_id)
    values (target_community_id, auth.uid())
    on conflict (community_id, user_id) do nothing;
    return 'joined';
  end if;
  insert into public.community_join_requests (community_id, user_id, message, status)
  values (target_community_id, auth.uid(), left(btrim(coalesce(request_message, '')), 1000), 'pending')
  on conflict (community_id, user_id) do update
    set message = excluded.message, status = 'pending', reviewed_by = null,
        reviewed_at = null, updated_at = pg_catalog.now()
    where public.community_join_requests.status in ('rejected', 'approved', 'withdrawn');
  return 'requested';
end;
$$;

create or replace function public.leave_community(target_community_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '28000', message = 'An active account is required.';
  end if;
  if exists (
    select 1 from public.community_members m
    where m.community_id = target_community_id and m.user_id = auth.uid() and m.role = 'owner'
  ) then
    raise exception using errcode = '23514', message = 'Transfer ownership before leaving this community.';
  end if;
  delete from public.community_members
  where community_id = target_community_id and user_id = auth.uid();
  if not found then
    raise exception using errcode = 'P0002', message = 'Community membership not found.';
  end if;
end;
$$;

create or replace function public.review_community_join_request(target_request_id uuid, approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_row public.community_join_requests%rowtype;
begin
  select * into request_row
  from public.community_join_requests
  where id = target_request_id
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Join request not found.';
  end if;
  if not public.is_community_admin(request_row.community_id) then
    raise exception using errcode = '42501', message = 'Community administrator access is required.';
  end if;
  if request_row.status <> 'pending' then
    raise exception using errcode = '23514', message = 'This request has already been reviewed.';
  end if;
  update public.community_join_requests
  set status = case when approve then 'approved' else 'rejected' end,
      reviewed_by = auth.uid(), reviewed_at = pg_catalog.now()
  where id = target_request_id;
  if approve then
    insert into public.community_members (community_id, user_id, role)
    values (request_row.community_id, request_row.user_id, 'member')
    on conflict (community_id, user_id) do nothing;
  end if;
end;
$$;

create or replace function public.manage_community_member(
  target_community_id uuid,
  target_user_id uuid,
  requested_role text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_role text;
  target_role text;
begin
  select m.role into actor_role from public.community_members m
  where m.community_id = target_community_id and m.user_id = auth.uid();
  select m.role into target_role from public.community_members m
  where m.community_id = target_community_id and m.user_id = target_user_id;
  if actor_role is null or actor_role not in ('owner', 'admin') or not public.is_active_account() then
    raise exception using errcode = '42501', message = 'Community administrator access is required.';
  end if;
  if target_role is null then
    raise exception using errcode = 'P0002', message = 'Community member not found.';
  end if;
  if target_role = 'owner' or target_user_id = auth.uid() then
    raise exception using errcode = '23514', message = 'The owner or your own membership cannot be changed here.';
  end if;
  if requested_role = 'remove' then
    if actor_role <> 'owner' and target_role <> 'member' then
      raise exception using errcode = '42501', message = 'Only the owner can remove an administrator or moderator.';
    end if;
    delete from public.community_members
    where community_id = target_community_id and user_id = target_user_id;
  elsif requested_role in ('member', 'moderator', 'admin') then
    if actor_role <> 'owner' and (
      target_role <> 'member'
      or requested_role not in ('member', 'moderator')
    ) then
      raise exception using errcode = '42501', message = 'Only the owner can change administrator roles.';
    end if;
    update public.community_members set role = requested_role
    where community_id = target_community_id and user_id = target_user_id;
  else
    raise exception using errcode = '22023', message = 'Invalid community role.';
  end if;
end;
$$;

create or replace function public.transfer_community_ownership(
  target_community_id uuid,
  target_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_active_account() or not exists (
    select 1 from public.communities c
    where c.id = target_community_id and c.owner_id = auth.uid()
  ) then
    raise exception using errcode = '42501', message = 'Only the community owner can transfer ownership.';
  end if;
  if target_user_id = auth.uid() or not exists (
    select 1 from public.community_members m
    where m.community_id = target_community_id and m.user_id = target_user_id
  ) then
    raise exception using errcode = '23514', message = 'The new owner must be another community member.';
  end if;
  update public.community_members set role = 'admin'
  where community_id = target_community_id and user_id = auth.uid();
  update public.community_members set role = 'owner'
  where community_id = target_community_id and user_id = target_user_id;
  update public.communities set owner_id = target_user_id where id = target_community_id;
end;
$$;

create or replace function public.join_community_activity(target_activity_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  activity_row public.community_activities%rowtype;
begin
  select * into activity_row from public.community_activities
  where id = target_activity_id and status = 'open' and starts_at > pg_catalog.now();
  if not found or not public.is_community_member(activity_row.community_id) then
    raise exception using errcode = '42501', message = 'An active community membership is required to join this activity.';
  end if;
  insert into public.community_activity_participants (activity_id, user_id, status)
  values (target_activity_id, auth.uid(), 'registered')
  on conflict (activity_id, user_id) do update set status = 'registered', updated_at = pg_catalog.now();
end;
$$;

create or replace function public.is_community_admin_for_event(target_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.events e
    where e.id = target_event_id and e.community_id is not null
      and public.is_community_admin(e.community_id)
  );
$$;

create or replace function public.is_event_manager(target_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and public.is_active_account()
    and (
      exists (
        select 1 from public.event_organizers eo
        where eo.event_id = target_event_id and eo.user_id = auth.uid()
      )
      or public.is_community_admin_for_event(target_event_id)
    );
$$;

alter table public.communities enable row level security;
alter table public.community_members enable row level security;
alter table public.community_join_requests enable row level security;
alter table public.community_announcements enable row level security;
alter table public.community_activities enable row level security;
alter table public.community_activity_participants enable row level security;

grant select on public.communities, public.community_members, public.community_join_requests,
  public.community_announcements, public.community_activities,
  public.community_activity_participants to anon, authenticated;
grant insert (name, slug, short_description, description, logo_url, cover_image_url, category,
  rules, visibility, location, website_url, discord_url, owner_id)
  on public.communities to authenticated;
grant update (name, short_description, description, logo_url, cover_image_url, category,
  rules, visibility, location, website_url, discord_url, is_active)
  on public.communities to authenticated;
grant insert, update, delete on public.community_announcements to authenticated;
grant insert, update, delete on public.community_activities to authenticated;
grant insert, update, delete on public.community_activity_participants to authenticated;

create policy "Public can discover active communities"
  on public.communities for select to anon, authenticated
  using (is_active and visibility = 'public');
create policy "Members can view their private communities"
  on public.communities for select to authenticated
  using (public.is_community_member(id));
create policy "Active users can create communities"
  on public.communities for insert to authenticated
  with check (owner_id = auth.uid() and public.is_active_account());
create policy "Community admins update their communities"
  on public.communities for update to authenticated
  using (public.is_community_admin(id))
  with check (public.is_community_admin(id));

create policy "Community viewers can see member directory"
  on public.community_members for select to authenticated
  using (public.can_view_community(community_id));
create policy "Requesters and admins can view join requests"
  on public.community_join_requests for select to authenticated
  using (user_id = auth.uid() or public.is_community_admin(community_id));
create policy "Community members view official announcements"
  on public.community_announcements for select to authenticated
  using (public.can_view_community(community_id));
create policy "Community moderators manage official announcements"
  on public.community_announcements for insert to authenticated
  with check (
    public.is_community_moderator(community_id)
    and author_id = auth.uid()
  );
create policy "Community moderators update official announcements"
  on public.community_announcements for update to authenticated
  using (public.is_community_moderator(community_id))
  with check (public.is_community_moderator(community_id));
create policy "Community moderators delete official announcements"
  on public.community_announcements for delete to authenticated
  using (public.is_community_moderator(community_id));
create policy "Community viewers can browse activities"
  on public.community_activities for select to authenticated
  using (public.can_view_community(community_id));
create policy "Community moderators create activities"
  on public.community_activities for insert to authenticated
  with check (public.is_community_moderator(community_id) and organizer_id = auth.uid());
create policy "Community moderators update activities"
  on public.community_activities for update to authenticated
  using (public.is_community_moderator(community_id))
  with check (public.is_community_moderator(community_id));
create policy "Community moderators delete activities"
  on public.community_activities for delete to authenticated
  using (public.is_community_moderator(community_id));
create policy "Community members view activity participation"
  on public.community_activity_participants for select to authenticated
  using (
    exists (
      select 1 from public.community_activities a
      where a.id = activity_id and public.can_view_community(a.community_id)
    )
  );
create policy "Participants leave their activities"
  on public.community_activity_participants for delete to authenticated
  using (user_id = auth.uid());

revoke all on function public.is_community_member(uuid) from public, anon;
revoke all on function public.is_community_admin(uuid) from public, anon;
revoke all on function public.is_community_moderator(uuid) from public, anon;
revoke all on function public.can_view_community(uuid) from public, anon;
revoke all on function public.join_community(uuid, text) from public, anon;
revoke all on function public.leave_community(uuid) from public, anon;
revoke all on function public.review_community_join_request(uuid, boolean) from public, anon;
revoke all on function public.manage_community_member(uuid, uuid, text) from public, anon;
revoke all on function public.transfer_community_ownership(uuid, uuid) from public, anon;
revoke all on function public.join_community_activity(uuid) from public, anon;
revoke all on function public.is_community_admin_for_event(uuid) from public, anon;
grant execute on function public.is_community_member(uuid) to authenticated;
grant execute on function public.is_community_admin(uuid) to authenticated;
grant execute on function public.is_community_moderator(uuid) to authenticated;
grant execute on function public.can_view_community(uuid) to authenticated;
grant execute on function public.join_community(uuid, text) to authenticated;
grant execute on function public.leave_community(uuid) to authenticated;
grant execute on function public.review_community_join_request(uuid, boolean) to authenticated;
grant execute on function public.manage_community_member(uuid, uuid, text) to authenticated;
grant execute on function public.transfer_community_ownership(uuid, uuid) to authenticated;
grant execute on function public.join_community_activity(uuid) to authenticated;
grant execute on function public.is_community_admin_for_event(uuid) to authenticated;

drop policy if exists "Event administrators create events" on public.events;
drop policy if exists "Event administrators may create events" on public.events;
create policy "Community or event administrators create events"
  on public.events as restrictive for insert to authenticated
  with check (
    public.is_event_admin()
    or (community_id is not null and public.is_community_admin(community_id))
  );
create policy "Community or event administrators may create events"
  on public.events for insert to authenticated
  with check (
    organizer_id = auth.uid()
    and registration_count = 0
    and (
      public.is_event_admin()
      or (
        community_id is not null
        and public.is_community_admin(community_id)
        and rejection_reason is null
        and reviewed_by is null
        and reviewed_at is null
        and published_at is null
        and status in ('Draft', 'Pending Approval')
      )
    )
  );
create policy "Community administrators view community events"
  on public.events for select to authenticated
  using (community_id is not null and public.is_community_admin(community_id));
create policy "Community administrators manage community events"
  on public.events for update to authenticated
  using (community_id is not null and public.is_community_admin(community_id))
  with check (
    community_id is not null
    and public.is_community_admin(community_id)
    and status in ('Draft', 'Pending Approval', 'Ongoing', 'Completed', 'Cancelled')
  );
create policy "Community administrators view event organizers"
  on public.event_organizers for select to authenticated
  using (public.is_community_admin_for_event(event_id));
create policy "Community administrators view event registrations"
  on public.event_registrations for select to authenticated
  using (public.is_community_admin_for_event(event_id));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'community-assets', 'community-assets', true, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "Public reads community assets"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'community-assets');
create policy "Users upload community assets to their own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'community-assets'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_active_account()
  );
create policy "Users update community assets in their own folder"
  on storage.objects for update to authenticated
  using (bucket_id = 'community-assets' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'community-assets' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users delete community assets in their own folder"
  on storage.objects for delete to authenticated
  using (bucket_id = 'community-assets' and (storage.foldername(name))[1] = auth.uid()::text);

commit;
