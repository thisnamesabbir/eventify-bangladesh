alter table public.user_roles drop constraint if exists user_roles_role_check;
alter table public.user_roles add constraint user_roles_role_check
  check (role in ('admin', 'super_admin', 'organizer', 'moderator'));

alter table public.profiles
  add column if not exists account_status text not null default 'active'
    check (account_status in ('active', 'suspended', 'banned')),
  add column if not exists is_verified boolean not null default false;

alter table public.events
  add column if not exists is_featured boolean not null default false;

alter table public.teams
  add column if not exists status text not null default 'active'
    check (status in ('active', 'suspended'));

alter table public.communities
  add column if not exists status text not null default 'active'
    check (status in ('active', 'suspended'));

create table if not exists public.message_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users (id) on delete cascade,
  message_id uuid not null references public.direct_messages (id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 1000),
  status text not null default 'pending' check (status in ('pending', 'reviewed', 'dismissed')),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (reporter_id, message_id)
);

create index if not exists message_reports_pending_idx on public.message_reports (created_at desc) where status = 'pending';

create table if not exists public.user_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reported_user_id uuid not null references auth.users (id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 1000),
  status text not null default 'pending' check (status in ('pending', 'reviewed', 'dismissed')),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (reporter_id <> reported_user_id)
);

create index if not exists user_reports_pending_idx on public.user_reports (created_at desc) where status = 'pending';

create table if not exists public.platform_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 140),
  body text not null check (char_length(btrim(body)) between 5 and 5000),
  is_published boolean not null default false,
  published_at timestamptz,
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists platform_announcements_published_idx
  on public.platform_announcements (published_at desc) where is_published;

create table if not exists public.platform_settings (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{1,60}$'),
  value jsonb not null default '{}'::jsonb,
  updated_by uuid not null references auth.users (id) on delete restrict,
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid not null references auth.users (id) on delete restrict,
  action text not null check (char_length(action) between 2 and 100),
  entity text not null check (char_length(entity) between 2 and 80),
  entity_id text,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_created_idx on public.admin_audit_logs (created_at desc);
create index if not exists admin_audit_entity_idx on public.admin_audit_logs (entity, entity_id, created_at desc);

create or replace function public.platform_runtime_flags()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'maintenance_mode', coalesce((
      select (ps.value #>> '{}')::boolean from public.platform_settings ps where ps.key = 'maintenance_mode'
    ), false),
    'registration_enabled', coalesce((
      select (ps.value #>> '{}')::boolean from public.platform_settings ps where ps.key = 'registration_enabled'
    ), true)
  );
$$;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_username text;
  registrations_enabled boolean;
begin
  select coalesce((ps.value #>> '{}')::boolean, true) into registrations_enabled
  from public.platform_settings ps where ps.key = 'registration_enabled';
  if registrations_enabled is false then
    raise exception using errcode = '42501', message = 'New registrations are currently disabled.';
  end if;
  if new.raw_user_meta_data ->> 'terms_accepted' is distinct from 'true' then
    raise exception using errcode = '23514', message = 'Terms acceptance is required';
  end if;
  requested_username := pg_catalog.lower(coalesce(
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'username'), ''),
    'student_' || pg_catalog.substr(pg_catalog.replace(new.id::text, '-', ''), 1, 16)
  ));
  insert into public.profiles (id, username, full_name, institution)
  values (
    new.id,
    requested_username,
    coalesce(nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'full_name'), ''), requested_username),
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'institution'), '')
  );
  return new;
end;
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1 from public.user_roles ur
    where ur.user_id = auth.uid() and ur.role = 'super_admin'
  );
$$;

create or replace function public.is_active_account()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.account_status = 'active'
  );
$$;

create or replace function public.enforce_active_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_active_account() and not public.is_super_admin() then
    raise exception using errcode = '42501', message = 'This account is suspended or banned.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create or replace function public.admin_analytics()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.is_super_admin() then
    raise exception using errcode = '42501', message = 'Super administrator access is required.';
  end if;
  select jsonb_build_object(
    'months', (
      select jsonb_agg(jsonb_build_object(
        'month', to_char(month_start, 'Mon YY'),
        'users', (select count(*) from public.profiles p where p.created_at >= month_start and p.created_at < month_start + interval '1 month'),
        'events', (select count(*) from public.events e where e.created_at >= month_start and e.created_at < month_start + interval '1 month'),
        'teams', (select count(*) from public.teams t where t.created_at >= month_start and t.created_at < month_start + interval '1 month'),
        'communities', (select count(*) from public.communities c where c.created_at >= month_start and c.created_at < month_start + interval '1 month'),
        'registrations', (select count(*) from public.event_registrations r where r.created_at >= month_start and r.created_at < month_start + interval '1 month' and r.status = 'confirmed'),
        'community_messages', (select count(*) from public.community_messages m where m.created_at >= month_start and m.created_at < month_start + interval '1 month'),
        'team_messages', (select count(*) from public.team_messages tm where tm.created_at >= month_start and tm.created_at < month_start + interval '1 month')
      ) order by month_start)
      from generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') as months(month_start)
    )
  ) into result;
  return result;
end;
$$;

create or replace function public.is_community_member(target_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.community_members cm
    join public.communities c on c.id = cm.community_id and c.status = 'active'
    where cm.community_id = target_community_id and cm.user_id = auth.uid()
  );
$$;

create or replace function public.is_community_moderator(target_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.community_members cm
    join public.communities c on c.id = cm.community_id and c.status = 'active'
    where cm.community_id = target_community_id and cm.user_id = auth.uid()
      and cm.role in ('owner', 'moderator')
  );
$$;

create or replace function public.is_team_member(target_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members tm
    join public.teams t on t.id = tm.team_id and t.status = 'active'
    where tm.team_id = target_team_id and tm.user_id = auth.uid()
  );
$$;

create or replace function public.is_team_manager(target_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members tm
    join public.teams t on t.id = tm.team_id and t.status = 'active'
    where tm.team_id = target_team_id and tm.user_id = auth.uid()
      and tm.role in ('leader', 'admin')
  );
$$;

create or replace function public.is_team_leader(target_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members tm
    join public.teams t on t.id = tm.team_id and t.status = 'active'
    where tm.team_id = target_team_id and tm.user_id = auth.uid() and tm.role = 'leader'
  );
$$;

create or replace function public.admin_dashboard_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.is_super_admin() then
    raise exception using errcode = '42501', message = 'Super administrator access is required.';
  end if;
  select jsonb_build_object(
    'total_users', (select count(*) from public.profiles),
    'active_users', (
      select count(distinct activity.user_id)
      from (
        select p.id as user_id from public.profiles p
        where p.account_status = 'active' and p.created_at >= now() - interval '30 days'
        union all select r.user_id from public.event_registrations r where r.created_at >= now() - interval '30 days'
        union all select m.sender_id from public.direct_messages m where m.created_at >= now() - interval '30 days'
        union all select m.author_id from public.community_messages m where m.created_at >= now() - interval '30 days'
        union all select m.author_id from public.team_messages m where m.created_at >= now() - interval '30 days'
        union all select e.organizer_id from public.events e where e.created_at >= now() - interval '30 days'
      ) activity
      join public.profiles active_profile on active_profile.id = activity.user_id and active_profile.account_status = 'active'
    ),
    'total_events', (select count(*) from public.events),
    'pending_events', (select count(*) from public.events where status = 'Pending Approval'),
    'published_events', (select count(*) from public.events where status in ('Published', 'Ongoing')),
    'total_teams', (select count(*) from public.teams where status = 'active'),
    'total_communities', (select count(*) from public.communities where status = 'active'),
    'total_registrations', (select count(*) from public.event_registrations where status = 'confirmed'),
    'pending_reports', (
      (select count(*) from public.message_reports where status = 'pending')
      + (select count(*) from public.user_reports where status = 'pending')
      + (select count(*) from public.community_message_reports where status = 'open')
    )
  ) into result;
  return result;
end;
$$;

create or replace function public.admin_search_users(search_text text default '', result_limit integer default 100)
returns table (
  id uuid,
  username text,
  full_name text,
  avatar_url text,
  institution text,
  account_status text,
  is_verified boolean,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_super_admin() then
    raise exception using errcode = '42501', message = 'Super administrator access is required.';
  end if;
  return query
  select p.id, p.username, p.full_name, p.avatar_url, p.institution, p.account_status, p.is_verified, p.created_at
  from public.profiles p
  where coalesce(btrim(search_text), '') = ''
    or lower(p.username) like '%' || lower(left(btrim(search_text), 160)) || '%'
    or lower(p.full_name) like '%' || lower(left(btrim(search_text), 160)) || '%'
    or lower(coalesce(p.institution, '')) like '%' || lower(left(btrim(search_text), 160)) || '%'
    or p.id::text = btrim(search_text)
  order by p.created_at desc
  limit greatest(1, least(coalesce(result_limit, 100), 100));
end;
$$;

create or replace function public.admin_manage(
  action_name text,
  entity_name text,
  target_id text default null,
  action_value jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_uuid uuid;
  result jsonb := '{}'::jsonb;
  new_announcement_id uuid;
  setting_key text;
begin
  if not public.is_super_admin() then
    raise exception using errcode = '42501', message = 'Super administrator access is required.';
  end if;
  if action_name not in (
    'verify', 'account_status', 'role', 'event_status', 'edit_event', 'feature_event', 'delete_event',
    'organizer_role',
    'team_status', 'delete_team', 'team_leader', 'community_status', 'community_owner',
    'community_moderator', 'message_report_status', 'user_report_status',
    'community_report_status', 'delete_reported_message', 'publish_announcement', 'delete_announcement',
    'platform_setting'
  ) then
    raise exception using errcode = '22023', message = 'Unsupported administrative action.';
  end if;

  if action_name not in ('publish_announcement', 'platform_setting') then
    begin
      target_uuid := target_id::uuid;
    exception when invalid_text_representation then
      raise exception using errcode = '22023', message = 'A valid target ID is required.';
    end;
  end if;

  if action_name = 'verify' and entity_name = 'user' then
    update public.profiles set is_verified = coalesce((action_value ->> 'verified')::boolean, false)
    where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'User not found.'; end if;
  elsif action_name = 'account_status' and entity_name = 'user' then
    if action_value ->> 'status' not in ('active', 'suspended', 'banned') then
      raise exception using errcode = '22023', message = 'Invalid account status.';
    end if;
    update public.profiles set account_status = action_value ->> 'status'
    where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'User not found.'; end if;
  elsif action_name = 'role' and entity_name = 'user' then
    if action_value ->> 'role' not in ('admin', 'super_admin', 'organizer', 'moderator')
      or target_uuid = auth.uid() then
      raise exception using errcode = '22023', message = 'Invalid role or self-role changes are not allowed.';
    end if;
    if coalesce((action_value ->> 'enabled')::boolean, true) then
      insert into public.user_roles (user_id, role) values (target_uuid, action_value ->> 'role') on conflict do nothing;
    else
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('eventify-super-admin-roles', 0));
      if action_value ->> 'role' = 'super_admin' and (
        select count(*) from public.user_roles where role = 'super_admin'
      ) <= 1 then
        raise exception using errcode = '23514', message = 'At least one super administrator must remain.';
      end if;
      delete from public.user_roles where user_id = target_uuid and role = action_value ->> 'role';
    end if;
  elsif action_name = 'event_status' and entity_name = 'event' then
    if action_value ->> 'status' not in ('Approved', 'Rejected', 'Published', 'Cancelled') then
      raise exception using errcode = '22023', message = 'Invalid event status.';
    end if;
    update public.events
    set status = action_value ->> 'status',
        rejection_reason = case when action_value ->> 'status' = 'Rejected' then left(coalesce(action_value ->> 'reason', 'Not approved by platform administration.'), 1000) else null end,
        reviewed_by = auth.uid(),
        reviewed_at = now(),
        published_at = case when action_value ->> 'status' = 'Published' then now() else published_at end
    where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Event not found.'; end if;
  elsif action_name = 'edit_event' and entity_name = 'event' then
    update public.events
    set title = case when action_value ? 'title' then left(btrim(action_value ->> 'title'), 140) else title end,
        description = case when action_value ? 'description' then left(btrim(action_value ->> 'description'), 10000) else description end,
        starts_at = case when action_value ? 'starts_at' then (action_value ->> 'starts_at')::timestamptz else starts_at end,
        ends_at = case when action_value ? 'ends_at' then (action_value ->> 'ends_at')::timestamptz else ends_at end,
        registration_deadline = case when action_value ? 'registration_deadline' then (action_value ->> 'registration_deadline')::timestamptz else registration_deadline end,
        max_participants = case when action_value ? 'max_participants' then (action_value ->> 'max_participants')::integer else max_participants end,
        venue = case when action_value ? 'venue' then nullif(btrim(action_value ->> 'venue'), '') else venue end,
        entry_fee = case when action_value ? 'entry_fee' then nullif(action_value ->> 'entry_fee', '')::numeric else entry_fee end
    where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Event not found.'; end if;
  elsif action_name = 'organizer_role' and entity_name = 'event_organizer' then
    if action_value ->> 'role' not in ('owner', 'manager') then
      raise exception using errcode = '22023', message = 'Invalid organizer role.';
    end if;
    update public.event_organizers set organizer_role = action_value ->> 'role'
    where event_id = target_uuid and user_id = (action_value ->> 'user_id')::uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Event organizer not found.'; end if;
  elsif action_name = 'feature_event' and entity_name = 'event' then
    update public.events set is_featured = coalesce((action_value ->> 'featured')::boolean, false) where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Event not found.'; end if;
  elsif action_name = 'delete_event' and entity_name = 'event' then
    delete from public.events where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Event not found.'; end if;
  elsif action_name = 'team_status' and entity_name = 'team' then
    if action_value ->> 'status' not in ('active', 'suspended') then raise exception using errcode = '22023', message = 'Invalid team status.'; end if;
    update public.teams set status = action_value ->> 'status' where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Team not found.'; end if;
  elsif action_name = 'delete_team' and entity_name = 'team' then
    delete from storage.objects where bucket_id = 'team-media' and split_part(name, '/', 1) = target_uuid::text;
    delete from public.teams where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Team not found.'; end if;
  elsif action_name = 'team_leader' and entity_name = 'team' then
    perform 1 from public.teams where id = target_uuid for update;
    if not found then raise exception using errcode = 'P0002', message = 'Team not found.'; end if;
    if not exists (select 1 from public.team_members where team_id = target_uuid and user_id = (action_value ->> 'user_id')::uuid) then
      raise exception using errcode = '23514', message = 'The new leader must be a team member.';
    end if;
    update public.team_members set role = 'admin' where team_id = target_uuid and role = 'leader';
    update public.team_members set role = 'leader' where team_id = target_uuid and user_id = (action_value ->> 'user_id')::uuid;
    update public.teams set leader_id = (action_value ->> 'user_id')::uuid where id = target_uuid;
  elsif action_name = 'community_status' and entity_name = 'community' then
    if action_value ->> 'status' not in ('active', 'suspended') then raise exception using errcode = '22023', message = 'Invalid community status.'; end if;
    update public.communities set status = action_value ->> 'status' where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Community not found.'; end if;
  elsif action_name = 'community_owner' and entity_name = 'community' then
    if not exists (select 1 from public.community_members where community_id = target_uuid and user_id = (action_value ->> 'user_id')::uuid) then
      raise exception using errcode = '23514', message = 'The new owner must be a community member.';
    end if;
    update public.community_members set role = 'moderator' where community_id = target_uuid and role = 'owner';
    update public.community_members set role = 'owner' where community_id = target_uuid and user_id = (action_value ->> 'user_id')::uuid;
    update public.communities set owner_id = (action_value ->> 'user_id')::uuid where id = target_uuid;
  elsif action_name = 'community_moderator' and entity_name = 'community' then
    if action_value ->> 'role' not in ('moderator', 'member') then raise exception using errcode = '22023', message = 'Invalid community role.'; end if;
    update public.community_members set role = action_value ->> 'role'
    where community_id = target_uuid and user_id = (action_value ->> 'user_id')::uuid and role <> 'owner';
    if not found then raise exception using errcode = 'P0002', message = 'Community member not found or is the owner.'; end if;
  elsif action_name = 'message_report_status' and entity_name = 'message_report' then
    if action_value ->> 'status' not in ('reviewed', 'dismissed') then raise exception using errcode = '22023', message = 'Invalid report status.'; end if;
    update public.message_reports set status = action_value ->> 'status', reviewed_by = auth.uid(), reviewed_at = now() where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Message report not found.'; end if;
  elsif action_name = 'user_report_status' and entity_name = 'user_report' then
    if action_value ->> 'status' not in ('reviewed', 'dismissed') then raise exception using errcode = '22023', message = 'Invalid report status.'; end if;
    update public.user_reports set status = action_value ->> 'status', reviewed_by = auth.uid(), reviewed_at = now() where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'User report not found.'; end if;
  elsif action_name = 'community_report_status' and entity_name = 'community_report' then
    if action_value ->> 'status' not in ('reviewed', 'dismissed') then raise exception using errcode = '22023', message = 'Invalid report status.'; end if;
    update public.community_message_reports set status = action_value ->> 'status' where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Community report not found.'; end if;
  elsif action_name = 'delete_reported_message' and entity_name = 'direct_message' then
    delete from storage.objects o
    using public.message_attachments a
    where a.message_id = target_uuid and o.bucket_id = 'direct-message-uploads' and o.name = a.storage_path;
    update public.direct_messages set body = '[Message removed by platform administration]', edited_at = now()
    where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Direct message not found.'; end if;
    delete from public.message_attachments where message_id = target_uuid;
  elsif action_name = 'delete_reported_message' and entity_name = 'community_message' then
    delete from storage.objects o
    using public.community_messages m
    where m.id = target_uuid and o.bucket_id = 'community-uploads' and o.name = m.attachment_path;
    update public.community_messages set body = '[Message removed by platform administration]',
      attachment_path = null, attachment_name = null, attachment_mime = null, attachment_size = null
    where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Community message not found.'; end if;
  elsif action_name = 'publish_announcement' then
    insert into public.platform_announcements (title, body, is_published, published_at, created_by)
    values (
      left(btrim(action_value ->> 'title'), 140),
      left(btrim(action_value ->> 'body'), 5000),
      coalesce((action_value ->> 'published')::boolean, true),
      case when coalesce((action_value ->> 'published')::boolean, true) then now() else null end,
      auth.uid()
    ) returning id into new_announcement_id;
    result := jsonb_build_object('id', new_announcement_id);
  elsif action_name = 'delete_announcement' then
    delete from public.platform_announcements where id = target_uuid;
    if not found then raise exception using errcode = 'P0002', message = 'Announcement not found.'; end if;
  elsif action_name = 'platform_setting' then
    setting_key := action_value ->> 'key';
    if setting_key not in ('platform_name', 'logo_url', 'homepage_announcement', 'maintenance_mode', 'registration_enabled', 'platform_policies') then
      raise exception using errcode = '22023', message = 'Unsupported platform setting.';
    end if;
    if setting_key in ('maintenance_mode', 'registration_enabled')
      and jsonb_typeof(action_value -> 'value') <> 'boolean' then
      raise exception using errcode = '22023', message = 'Boolean platform settings require a boolean value.';
    end if;
    if setting_key in ('platform_name', 'logo_url', 'homepage_announcement', 'platform_policies')
      and jsonb_typeof(action_value -> 'value') <> 'string' then
      raise exception using errcode = '22023', message = 'Text platform settings require a string value.';
    end if;
    if setting_key = 'platform_name' and char_length(btrim(action_value ->> 'value')) not between 1 and 120 then
      raise exception using errcode = '22023', message = 'Platform name must be between 1 and 120 characters.';
    end if;
    if setting_key = 'logo_url' and char_length(action_value ->> 'value') > 2048 then
      raise exception using errcode = '22023', message = 'Logo URL exceeds the 2048 character limit.';
    end if;
    if setting_key = 'homepage_announcement' and char_length(action_value ->> 'value') > 2000 then
      raise exception using errcode = '22023', message = 'Homepage announcement exceeds the 2000 character limit.';
    end if;
    if setting_key = 'platform_policies' and char_length(action_value ->> 'value') > 8000 then
      raise exception using errcode = '22023', message = 'Platform policies exceed the 8000 character limit.';
    end if;
    insert into public.platform_settings (key, value, updated_by)
    values (setting_key, action_value -> 'value', auth.uid())
    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  else
    raise exception using errcode = '22023', message = 'Action does not match an administrative entity.';
  end if;

  insert into public.admin_audit_logs (actor_id, action, entity, entity_id, details)
  values (auth.uid(), action_name, entity_name, coalesce(target_id, result ->> 'id'), action_value);
  return result;
end;
$$;

alter table public.message_reports enable row level security;
alter table public.user_reports enable row level security;
alter table public.platform_announcements enable row level security;
alter table public.platform_settings enable row level security;
alter table public.admin_audit_logs enable row level security;

revoke all on public.message_reports, public.user_reports, public.platform_announcements,
  public.platform_settings, public.admin_audit_logs from anon, authenticated;
grant select on public.message_reports, public.user_reports, public.platform_announcements,
  public.platform_settings, public.admin_audit_logs to authenticated;
grant insert (reporter_id, message_id, reason) on public.message_reports to authenticated;
grant insert (reporter_id, reported_user_id, reason) on public.user_reports to authenticated;

drop policy if exists "Super admins view all profiles" on public.profiles;
create policy "Super admins view all profiles" on public.profiles
  for select to authenticated using (public.is_super_admin());
drop policy if exists "Super admins view and manage user roles" on public.user_roles;
create policy "Super admins view and manage user roles" on public.user_roles
  for select to authenticated using (public.is_super_admin());
drop policy if exists "Super admins view all events" on public.events;
create policy "Super admins view all events" on public.events
  for select to authenticated using (public.is_super_admin());
drop policy if exists "Super admins view event organizers" on public.event_organizers;
create policy "Super admins view event organizers" on public.event_organizers
  for select to authenticated using (public.is_super_admin());
drop policy if exists "Super admins view teams" on public.teams;
create policy "Super admins view teams" on public.teams
  for select to authenticated using (public.is_super_admin());
drop policy if exists "Super admins view team members" on public.team_members;
create policy "Super admins view team members" on public.team_members
  for select to authenticated using (public.is_super_admin());
drop policy if exists "Super admins view communities" on public.communities;
create policy "Super admins view communities" on public.communities
  for select to authenticated using (public.is_super_admin());
drop policy if exists "Super admins view community members" on public.community_members;
create policy "Super admins view community members" on public.community_members
  for select to authenticated using (public.is_super_admin());
drop policy if exists "Super admins view community reports" on public.community_message_reports;
create policy "Super admins view community reports" on public.community_message_reports
  for select to authenticated using (public.is_super_admin());
drop policy if exists "Super admins update community reports" on public.community_message_reports;
create policy "Super admins update community reports" on public.community_message_reports
  for update to authenticated using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists "Super admins view direct message reports" on public.message_reports;
create policy "Super admins view direct message reports" on public.message_reports
  for select to authenticated using (public.is_super_admin());
drop policy if exists "Super admins view user reports" on public.user_reports;
create policy "Super admins view user reports" on public.user_reports
  for select to authenticated using (public.is_super_admin());
drop policy if exists "Super admins view announcements" on public.platform_announcements;
create policy "Super admins view announcements" on public.platform_announcements
  for select to authenticated using (public.is_super_admin());
drop policy if exists "Authenticated users view published platform announcements" on public.platform_announcements;
create policy "Authenticated users view published platform announcements" on public.platform_announcements
  for select to authenticated using (is_published);
drop policy if exists "Super admins view platform settings" on public.platform_settings;
create policy "Super admins view platform settings" on public.platform_settings
  for select to authenticated using (public.is_super_admin());
drop policy if exists "Super admins view audit logs" on public.admin_audit_logs;
create policy "Super admins view audit logs" on public.admin_audit_logs
  for select to authenticated using (public.is_super_admin());

drop policy if exists "Super admins view all team messages" on public.team_messages;
create policy "Super admins view all team messages" on public.team_messages
  for select to authenticated using (public.is_super_admin());
drop policy if exists "Super admins view all team join requests" on public.team_join_requests;
create policy "Super admins view all team join requests" on public.team_join_requests
  for select to authenticated using (public.is_super_admin());
drop policy if exists "Super admins view team announcements" on public.team_announcements;
create policy "Super admins view team announcements" on public.team_announcements
  for select to authenticated using (public.is_super_admin());
drop policy if exists "Super admins view team activity" on public.team_activity;
create policy "Super admins view team activity" on public.team_activity
  for select to authenticated using (public.is_super_admin());
drop policy if exists "Super admins view community messages" on public.community_messages;
drop policy if exists "Super admins view reported community messages" on public.community_messages;
create policy "Super admins view reported community messages" on public.community_messages
  for select to authenticated using (
    public.is_super_admin() and exists (
      select 1 from public.community_message_reports r where r.message_id = community_messages.id
    )
  );
drop policy if exists "Super admins view community channels" on public.community_channels;
create policy "Super admins view community channels" on public.community_channels
  for select to authenticated using (public.is_super_admin());
drop policy if exists "Super admins view direct messages" on public.direct_messages;
drop policy if exists "Super admins view reported direct messages" on public.direct_messages;
create policy "Super admins view reported direct messages" on public.direct_messages
  for select to authenticated using (
    public.is_super_admin() and exists (
      select 1 from public.message_reports r where r.message_id = direct_messages.id
    )
  );
drop policy if exists "Super admins view message reactions" on public.message_reactions;
create policy "Super admins view message reactions" on public.message_reactions
  for select to authenticated using (public.is_super_admin());

create or replace function public.is_event_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role in ('admin', 'super_admin')
  );
$$;

revoke all on function public.is_super_admin() from public, anon;
revoke all on function public.is_active_account() from public, anon;
revoke all on function public.enforce_active_account() from public, anon, authenticated;
revoke all on function public.admin_dashboard_stats() from public, anon;
revoke all on function public.admin_search_users(text, integer) from public, anon;
revoke all on function public.admin_analytics() from public, anon;
revoke all on function public.platform_runtime_flags() from public;
revoke all on function public.admin_manage(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.is_super_admin() to authenticated;
grant execute on function public.is_active_account() to authenticated;
grant execute on function public.admin_dashboard_stats() to authenticated;
grant execute on function public.admin_search_users(text, integer) to authenticated;
grant execute on function public.admin_analytics() to authenticated;
grant execute on function public.admin_manage(text, text, text, jsonb) to authenticated;
grant execute on function public.platform_runtime_flags() to anon, authenticated;

drop policy if exists "Super admin can report direct messages" on public.message_reports;
create policy "Users report direct messages" on public.message_reports
  for insert to authenticated with check (
    reporter_id = auth.uid()
    and exists (
      select 1 from public.direct_messages m
      where m.id = message_id and public.is_conversation_member(m.conversation_id)
    )
  );
drop policy if exists "Users report other users" on public.user_reports;
create policy "Users report other users" on public.user_reports
  for insert to authenticated with check (reporter_id = auth.uid() and reporter_id <> reported_user_id);

drop policy if exists "Active teams are visible to users" on public.teams;
create policy "Active teams are visible to users" on public.teams as restrictive
  for select to authenticated using (status = 'active' or public.is_super_admin());
drop policy if exists "Active communities are visible to users" on public.communities;
create policy "Active communities are visible to users" on public.communities as restrictive
  for select to authenticated using (status = 'active' or public.is_super_admin());

drop policy if exists "Super admins view team event links" on public.team_event_links;
create policy "Super admins view team event links" on public.team_event_links
  for select to authenticated using (public.is_super_admin());

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'events', 'event_organizers', 'event_registrations', 'event_bookmarks', 'event_announcements',
    'friend_requests', 'friendships', 'blocked_users', 'conversations', 'conversation_members',
    'direct_messages', 'message_attachments', 'message_reactions',
    'communities', 'community_members', 'community_channels', 'community_channel_members',
    'community_invitations', 'community_messages', 'community_message_reactions',
    'community_channel_reads', 'community_message_reports', 'community_bans',
    'message_reports', 'user_reports',
    'platform_announcements', 'platform_settings',
    'teams', 'team_members', 'team_join_requests', 'team_messages', 'team_announcements',
    'team_activity', 'team_event_links'
  ] loop
    execute format(
      'drop policy if exists %I on public.%I',
      'Active accounts required',
      table_name
    );
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated using (public.is_active_account() or public.is_super_admin()) with check (public.is_active_account() or public.is_super_admin())',
      'Active accounts required',
      table_name
    );
    execute format('drop trigger if exists active_account_guard on public.%I', table_name);
    execute format(
      'create trigger active_account_guard before insert or update or delete on public.%I for each row execute function public.enforce_active_account()',
      table_name
    );
  end loop;
end
$$;
