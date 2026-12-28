begin;

do $$
declare
  table_name text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    for table_name in
      select tablename
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = any (array[
          'user_follows', 'posts', 'post_attachments', 'post_likes', 'post_comments',
          'saved_posts', 'post_reports', 'community_join_requests', 'communities',
          'community_bans', 'community_members', 'community_channels',
          'community_channel_members', 'community_invitations', 'community_messages',
          'community_message_reactions', 'community_message_reports',
          'community_channel_reads', 'friend_requests', 'friendships', 'blocked_users',
          'conversations', 'conversation_members', 'direct_messages',
          'message_attachments', 'message_reactions', 'message_reports', 'user_reports',
          'platform_announcement_comments', 'platform_announcement_reactions'
        ])
    loop
      execute format('alter publication %I drop table public.%I', 'supabase_realtime', table_name);
    end loop;
  end if;
end
$$;

do $$
declare
  policy_row record;
begin
  for policy_row in
    select schemaname, tablename, policyname
    from pg_policies
    where (schemaname, tablename) = ('realtime', 'messages')
      and (
        coalesce(qual, '') ilike '%community%'
        or coalesce(qual, '') ilike '%conversation%'
        or coalesce(with_check, '') ilike '%community%'
        or coalesce(with_check, '') ilike '%conversation%'
      )
  loop
    execute format('drop policy %I on %I.%I', policy_row.policyname, policy_row.schemaname, policy_row.tablename);
  end loop;

  for policy_row in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and (
        coalesce(qual, '') ilike '%community-uploads%'
        or coalesce(with_check, '') ilike '%community-uploads%'
        or coalesce(qual, '') ilike '%post-attachments%'
        or coalesce(with_check, '') ilike '%post-attachments%'
        or coalesce(qual, '') ilike '%direct-message-uploads%'
        or coalesce(with_check, '') ilike '%direct-message-uploads%'
      )
  loop
    execute format('drop policy %I on %I.%I', policy_row.policyname, policy_row.schemaname, policy_row.tablename);
  end loop;
end
$$;

drop policy if exists "Authorized users can read profile media" on storage.objects;
drop policy if exists "Public can read profile media" on storage.objects;

drop trigger if exists add_active_user_to_open_world on public.profiles;
drop trigger if exists add_active_user_to_official_community on public.profiles;
drop trigger if exists add_reactivated_user_to_official_community on public.profiles;

delete from public.notifications
where kind in (
  'friend_request', 'friend_request_accepted', 'direct_message',
  'community_invitation', 'community_join_request', 'community_join_approved',
  'community_join_rejected', 'new_follower', 'post_like', 'post_comment', 'post_reply'
);

alter table public.notification_preferences
  drop column if exists friend_requests,
  drop column if exists messages,
  drop column if exists communities;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check check (kind in (
    'team_join_request', 'team_join_accepted', 'team_invitation',
    'event_registration', 'event_update', 'event_approved', 'event_rejected',
    'official_announcement'
  ));

update public.profiles
set profile_visibility = 'private'
where profile_visibility = 'followers';

alter table public.profiles drop constraint if exists profiles_profile_visibility_check;
alter table public.profiles
  add constraint profiles_profile_visibility_check
  check (profile_visibility in ('public', 'private'));

drop policy if exists "Users view profiles allowed by privacy" on public.profiles;
create policy "Users view profiles allowed by privacy"
  on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or (account_status = 'active' and profile_visibility = 'public')
  );

drop policy if exists "Visitors submit campus ambassador applications" on public.campus_ambassador_applications;
create policy "Visitors submit campus ambassador applications"
  on public.campus_ambassador_applications for insert to anon, authenticated
  with check (
    status = 'Submitted'
    and admin_notes = ''
    and reviewed_by is null
    and reviewed_at is null
    and assigned_reviewer is null
    and assigned_institution = ''
    and assigned_region = ''
    and char_length(btrim(phone)) >= 7
    and char_length(btrim(department)) between 2 and 160
    and char_length(btrim(study_level)) between 2 and 80
    and char_length(btrim(district)) between 2 and 100
    and char_length(btrim(city)) between 2 and 100
    and char_length(btrim(expected_contribution)) between 10 and 3000
    and char_length(btrim(availability)) between 2 and 120
    and (applicant_id is null or applicant_id = auth.uid())
    and application_reference ~ '^CA-[A-F0-9]{12}$'
    and (cv_path is null or cv_path like 'campus-ambassador-applications/' || id::text || '/%')
  );

alter table public.profiles drop column if exists social_links;
alter table public.profiles
  drop column if exists github_url,
  drop column if exists linkedin_url;
alter table public.leadership_profiles drop column if exists social_links;
alter table public.campus_ambassador_applications
  drop column if exists facebook_url,
  drop column if exists linkedin_url;
alter table public.site_pages drop column if exists social_image_url;
alter table public.website_settings drop column if exists social_image_url;

drop table if exists public.platform_announcement_comments;
drop table if exists public.platform_announcement_reactions;
drop table if exists public.post_reports;
drop table if exists public.saved_posts;
drop table if exists public.post_likes;
drop table if exists public.post_comments;
drop table if exists public.post_attachments;
drop table if exists public.posts;
drop table if exists public.user_follows;
drop table if exists public.community_join_requests;
drop table if exists public.community_message_reports;
drop table if exists public.community_message_reactions;
drop table if exists public.community_channel_reads;
drop table if exists public.community_messages;
drop table if exists public.community_invitations;
drop table if exists public.community_channel_members;
drop table if exists public.community_channels;
drop table if exists public.community_members;
drop table if exists public.community_bans;
drop table if exists public.communities;
drop table if exists public.community_categories;
drop table if exists public.message_reports;
drop table if exists public.user_reports;
drop table if exists public.message_reactions;
drop table if exists public.message_attachments;
drop table if exists public.direct_messages;
drop table if exists public.conversation_members;
drop table if exists public.conversations;
drop table if exists public.friend_requests;
drop table if exists public.friendships;
drop table if exists public.blocked_users;

drop policy if exists "Active accounts access Eventify private storage" on storage.objects;
create policy "Active accounts access Eventify private storage"
  on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'team-media' or public.is_active_account())
  with check (bucket_id <> 'team-media' or public.is_active_account());

create policy "Authorized users can read profile media"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'profile-media'
    and exists (
      select 1
      from public.profiles owner_profile
      where owner_profile.id::text = (storage.foldername(name))[1]
        and (
          owner_profile.id = auth.uid()
          or owner_profile.profile_visibility = 'public'
        )
    )
  );

delete from storage.buckets b
where b.id in ('community-uploads', 'post-attachments', 'direct-message-uploads')
  and not exists (
    select 1 from storage.objects o where o.bucket_id = b.id
  );

alter table public.notification_preferences enable row level security;
grant update (teams, events, announcements) on public.notification_preferences to authenticated;

create or replace function public.create_notification(
  target_user_id uuid,
  notification_kind text,
  notification_title text,
  notification_body text,
  notification_href text,
  notification_entity_id uuid,
  notification_actor_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  enabled boolean;
begin
  if target_user_id is null or target_user_id = notification_actor_id then
    return;
  end if;
  select case notification_kind
    when 'team_join_request' then coalesce(p.teams, true)
    when 'team_join_accepted' then coalesce(p.teams, true)
    when 'team_invitation' then coalesce(p.teams, true)
    when 'event_registration' then coalesce(p.events, true)
    when 'event_update' then coalesce(p.events, true)
    when 'event_approved' then coalesce(p.events, true)
    when 'event_rejected' then coalesce(p.events, true)
    when 'official_announcement' then coalesce(p.announcements, true)
    else false
  end into enabled
  from public.notification_preferences p where p.user_id = target_user_id;
  enabled := coalesce(enabled, true);
  if not enabled then return; end if;

  insert into public.notifications (user_id, actor_id, kind, title, body, href, entity_id)
  values (
    target_user_id, notification_actor_id, notification_kind,
    left(btrim(notification_title), 160), left(coalesce(notification_body, ''), 500),
    case when notification_href ~ '^/' and notification_href !~ '^//' then notification_href else null end,
    notification_entity_id
  );
end;
$$;

create or replace function public.initialize_notification_preferences()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notification_preferences (user_id) values (new.id)
  on conflict (user_id) do nothing;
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
  if not public.is_super_admin() or not public.is_active_account() then
    raise exception using errcode = '42501', message = 'Super administrator access is required.';
  end if;
  select jsonb_build_object(
    'months', (
      select jsonb_agg(jsonb_build_object(
        'month', to_char(month_start, 'Mon YY'),
        'users', (select count(*) from public.profiles p where p.created_at >= month_start and p.created_at < month_start + interval '1 month'),
        'events', (select count(*) from public.events e where e.created_at >= month_start and e.created_at < month_start + interval '1 month'),
        'teams', (select count(*) from public.teams t where t.created_at >= month_start and t.created_at < month_start + interval '1 month'),
        'registrations', (select count(*) from public.event_registrations r where r.created_at >= month_start and r.created_at < month_start + interval '1 month' and r.status = 'confirmed'),
        'team_messages', (select count(*) from public.team_messages tm where tm.created_at >= month_start and tm.created_at < month_start + interval '1 month')
      ) order by month_start)
      from generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') as months(month_start)
    )
  ) into result;
  return result;
end;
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
  if not public.is_super_admin() or not public.is_active_account() then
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
        union all select m.author_id from public.team_messages m where m.created_at >= now() - interval '30 days'
        union all select e.organizer_id from public.events e where e.created_at >= now() - interval '30 days'
      ) activity
      join public.profiles active_profile on active_profile.id = activity.user_id and active_profile.account_status = 'active'
    ),
    'total_events', (select count(*) from public.events),
    'pending_events', (select count(*) from public.events where status = 'Pending Approval'),
    'published_events', (select count(*) from public.events where status in ('Published', 'Ongoing')),
    'total_teams', (select count(*) from public.teams where status = 'active'),
    'total_registrations', (select count(*) from public.event_registrations where status = 'confirmed')
  ) into result;
  return result;
end;
$$;

create or replace function public.leaderboard_data(leaderboard_kind text default 'participation')
returns table (
  rank bigint,
  subject_id uuid,
  subject_name text,
  username text,
  score bigint,
  detail text,
  href text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if leaderboard_kind = 'participation' then
    return query
    select row_number() over (order by count(*) desc, p.username), p.id, p.full_name, null::text,
      count(*)::bigint, 'Confirmed event registrations', ''
    from public.event_registrations r
    join public.events e on e.id = r.event_id and e.status in ('Published', 'Ongoing', 'Completed')
    join public.profiles p on p.id = r.user_id and p.account_status = 'active'
    where r.status = 'confirmed'
    group by p.id, p.full_name, p.username
    order by count(*) desc, p.username limit 50;
  elsif leaderboard_kind = 'team-achievements' then
    return query
    select row_number() over (order by count(*) desc, t.username), t.id, t.name, t.username,
      count(*)::bigint, 'Recorded achievements', '/teams/' || t.username
    from public.team_achievements a
    join public.teams t on t.id = a.team_id and t.status = 'active' and t.visibility = 'public'
    group by t.id, t.name, t.username
    order by count(*) desc, t.username limit 50;
  elsif leaderboard_kind = 'winners' then
    return query
    select row_number() over (order by sum(101 - a.place) desc, p.username), p.id, p.full_name, null::text,
      sum(101 - a.place)::bigint, 'Competition awards · ' || count(*)::text || ' wins', ''
    from public.competition_awards a
    join public.events e on e.id = a.event_id and e.status in ('Completed', 'Published')
    join public.profiles p on p.id = a.user_id and p.account_status = 'active'
    group by p.id, p.full_name, p.username
    order by sum(101 - a.place) desc, p.username limit 50;
  else
    raise exception using errcode = '22023', message = 'Unknown leaderboard.';
  end if;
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
  if not public.is_super_admin() or not public.is_active_account() then
    raise exception using errcode = '42501', message = 'Super administrator access is required.';
  end if;
  if action_name not in (
    'verify', 'account_status', 'role', 'event_status', 'edit_event', 'feature_event',
    'delete_event', 'organizer_role', 'team_status', 'delete_team', 'team_leader',
    'publish_announcement', 'delete_announcement', 'platform_setting'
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
    update public.profiles set account_status = action_value ->> 'status' where id = target_uuid;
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
    if action_value ->> 'status' not in ('active', 'suspended') then
      raise exception using errcode = '22023', message = 'Invalid team status.';
    end if;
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

create or replace function public.admin_set_organization_setting(
  setting_key text,
  setting_value jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  text_value text;
  max_length integer;
begin
  if not public.is_super_admin() or not public.is_active_account() then
    raise exception using errcode = '42501', message = 'Super administrator access is required.';
  end if;

  if setting_key is null or setting_value is null or setting_key not in (
    'platform_name', 'organization_tagline', 'homepage_headline', 'organization_positioning',
    'organization_purpose', 'organization_vision', 'organization_mission', 'organization_focus_areas',
    'organization_objectives', 'logo_url', 'homepage_banner_url', 'favicon_url',
    'homepage_hero_image_url', 'organization_about', 'organization_contact_email',
    'organization_contact_phone', 'organization_contact_address',
    'homepage_primary_cta_label', 'homepage_primary_cta_href',
    'homepage_secondary_cta_label', 'homepage_secondary_cta_href'
  ) then
    raise exception using errcode = '22023', message = 'Unsupported organization setting.';
  end if;
  if jsonb_typeof(setting_value) is distinct from 'string' then
    raise exception using errcode = '22023', message = 'Organization settings must be text.';
  end if;

  text_value := setting_value #>> '{}';
  max_length := case setting_key
    when 'platform_name' then 120
    when 'organization_tagline' then 160
    when 'homepage_headline' then 140
    when 'organization_positioning' then 500
    when 'organization_purpose' then 1500
    when 'organization_vision' then 1500
    when 'organization_mission' then 3000
    when 'organization_focus_areas' then 2000
    when 'organization_objectives' then 4000
    when 'logo_url' then 2048
    when 'homepage_banner_url' then 2048
    when 'favicon_url' then 2048
    when 'homepage_hero_image_url' then 2048
    when 'organization_about' then 5000
    when 'organization_contact_email' then 320
    when 'organization_contact_phone' then 40
    when 'organization_contact_address' then 500
    when 'homepage_primary_cta_label' then 60
    when 'homepage_primary_cta_href' then 500
    when 'homepage_secondary_cta_label' then 60
    when 'homepage_secondary_cta_href' then 500
  end;
  if char_length(text_value) > max_length then
    raise exception using errcode = '22023', message = 'Organization setting exceeds its character limit.';
  end if;
  if setting_key = 'platform_name' and char_length(btrim(text_value)) = 0 then
    raise exception using errcode = '22023', message = 'Organization name cannot be blank.';
  end if;
  if setting_key in ('logo_url', 'homepage_banner_url', 'favicon_url', 'homepage_hero_image_url')
    and text_value <> '' and text_value !~ '^https://[^[:space:]]+$' then
    raise exception using errcode = '22023', message = 'Brand assets must use an HTTPS URL.';
  end if;

  insert into public.platform_settings (key, value, updated_by)
  values (setting_key, setting_value, auth.uid())
  on conflict (key) do update
    set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  insert into public.admin_audit_logs (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'organization_setting', 'organization', setting_key, jsonb_build_object('key', setting_key));
end;
$$;

create or replace function public.get_public_organization_identity()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'platform_name', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'platform_name'), 'EVENTIFY'),
    'organization_tagline', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_tagline'), 'Connect. Create. Compete. Grow.'),
    'homepage_headline', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'homepage_headline'), 'A home for Bangladesh’s next generation of makers.'),
    'organization_positioning', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_positioning'), 'A student-focused organization building opportunities, communities and platforms for the next generation of Bangladesh.'),
    'organization_purpose', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_purpose'), 'Eventify exists to support students, young innovators, creators, developers, gamers and future entrepreneurs across Bangladesh.'),
    'organization_vision', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_vision'), 'To build a connected ecosystem where every student in Bangladesh gets the opportunity, resources and support to innovate, create, compete and grow.'),
    'organization_mission', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_mission'), 'Support students through technology and ICT, robotics and engineering, gaming and esports, cybersecurity, artificial intelligence, programming, science and innovation, entrepreneurship, game development, creative technology, student collaboration, competitions and events, mentorship and industry connections.'),
    'organization_focus_areas', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_focus_areas'), E'Technology and ICT\nRobotics and Engineering\nGaming and Esports\nCybersecurity\nArtificial Intelligence\nProgramming\nScience and Innovation\nEntrepreneurship\nGame Development\nCreative Technology\nStudent Collaboration\nCompetitions and Events\nMentorship and Industry Connections'),
    'organization_objectives', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_objectives'), E'Discover talented students across Bangladesh.\nGive students opportunities to showcase inventions.\nSupport student-led innovation projects.\nHelp students find teammates.\nOrganize technology and gaming events.\nConnect students with companies and sponsors.\nBuild communities in schools, colleges and universities.\nCreate opportunities for student leadership.\nSupport young developers and creators.\nBuild a nationwide student network.'),
    'logo_url', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'logo_url'), ''),
    'homepage_banner_url', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'homepage_banner_url'), ''),
    'favicon_url', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'favicon_url'), ''),
    'homepage_hero_image_url', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'homepage_hero_image_url'), ''),
    'organization_about', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_about'), ''),
    'organization_contact_email', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_contact_email'), ''),
    'organization_contact_phone', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_contact_phone'), ''),
    'organization_contact_address', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'organization_contact_address'), ''),
    'homepage_primary_cta_label', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'homepage_primary_cta_label'), 'Explore opportunities'),
    'homepage_primary_cta_href', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'homepage_primary_cta_href'), '/events'),
    'homepage_secondary_cta_label', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'homepage_secondary_cta_label'), 'Browse events'),
    'homepage_secondary_cta_href', coalesce((select ps.value #>> '{}' from public.platform_settings ps where ps.key = 'homepage_secondary_cta_href'), '/events')
  );
$$;

create or replace function public.admin_cms_list(
  module_key text,
  search_text text default '',
  page_offset integer default 0,
  page_size integer default 25
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  table_name text;
  search_expression text;
  sort_column text;
  sort_direction text;
  result jsonb;
begin
  if not public.is_super_admin() or not public.is_active_account() then
    raise exception using errcode = '42501', message = 'Active Super Admin access is required.';
  end if;
  if page_offset < 0 or page_offset > 1000000 or page_size not between 1 and 100 then
    raise exception using errcode = '22023', message = 'Invalid page range.';
  end if;

  case module_key
    when 'homepage' then table_name := 'homepage_sections'; search_expression := 'concat_ws('' '', t.section_key, t.title, t.description)'; sort_column := 'position'; sort_direction := 'asc';
    when 'pages' then table_name := 'site_pages'; search_expression := 'concat_ws('' '', t.slug, t.title, t.summary, t.body)'; sort_column := 'updated_at'; sort_direction := 'desc';
    when 'website' then table_name := 'website_settings'; search_expression := 'concat_ws('' '', t.seo_title, t.meta_description)'; sort_column := 'updated_at'; sort_direction := 'desc';
    when 'values' then table_name := 'organization_values'; search_expression := 'concat_ws('' '', t.title, t.body)'; sort_column := 'position'; sort_direction := 'asc';
    when 'leadership' then table_name := 'leadership_profiles'; search_expression := 'concat_ws('' '', t.name, t.title, t.biography)'; sort_column := 'position'; sort_direction := 'asc';
    when 'milestones' then table_name := 'organization_milestones'; search_expression := 'concat_ws('' '', t.title, t.description)'; sort_column := 'position'; sort_direction := 'asc';
    when 'opportunities' then table_name := 'opportunities'; search_expression := 'concat_ws('' '', t.title, t.slug, t.summary, t.description, t.requirements)'; sort_column := 'created_at'; sort_direction := 'desc';
    when 'opportunity-categories' then table_name := 'opportunity_categories'; search_expression := 'concat_ws('' '', t.name, t.slug)'; sort_column := 'name'; sort_direction := 'asc';
    when 'team-categories' then table_name := 'team_categories'; search_expression := 'concat_ws('' '', t.name, t.slug)'; sort_column := 'name'; sort_direction := 'asc';
    when 'sponsors' then table_name := 'sponsors'; search_expression := 'concat_ws('' '', t.name, t.slug, t.description, t.partnership_details)'; sort_column := 'position'; sort_direction := 'asc';
    when 'packages' then table_name := 'sponsorship_packages'; search_expression := 'concat_ws('' '', t.name, t.description, t.benefits)'; sort_column := 'position'; sort_direction := 'asc';
    when 'sponsor-applications' then table_name := 'sponsor_applications'; search_expression := 'concat_ws('' '', t.organization_name, t.contact_name, t.email, t.message)'; sort_column := 'created_at'; sort_direction := 'desc';
    when 'ambassador-applications' then table_name := 'campus_ambassador_applications'; search_expression := 'concat_ws('' '', t.full_name, t.email, t.institution, t.motivation)'; sort_column := 'created_at'; sort_direction := 'desc';
    when 'ambassadors' then table_name := 'campus_ambassadors'; search_expression := 'concat_ws('' '', t.full_name, t.institution, t.biography)'; sort_column := 'created_at'; sort_direction := 'desc';
    when 'contacts' then table_name := 'contact_submissions'; search_expression := 'concat_ws('' '', t.name, t.email, t.subject, t.message)'; sort_column := 'created_at'; sort_direction := 'desc';
    when 'support' then table_name := 'support_requests'; search_expression := 'concat_ws('' '', t.name, t.email, t.subject, t.message)'; sort_column := 'created_at'; sort_direction := 'desc';
    when 'event-results' then table_name := 'event_results'; search_expression := 'concat_ws('' '', t.participant_name, t.placement, t.achievement)'; sort_column := 'position'; sort_direction := 'asc';
    when 'event-categories' then table_name := 'event_categories'; search_expression := 'concat_ws('' '', t.name, t.slug, t.description)'; sort_column := 'position'; sort_direction := 'asc';
    when 'event-registration-fields' then table_name := 'event_registration_fields'; search_expression := 'concat_ws('' '', t.event_id::text, t.field_key, t.label)'; sort_column := 'position'; sort_direction := 'asc';
    when 'event-registrations' then table_name := 'event_registrations'; search_expression := 'concat_ws('' '', t.event_id::text, t.user_id::text, t.status)'; sort_column := 'created_at'; sort_direction := 'desc';
    when 'event-sponsors' then table_name := 'event_sponsors'; search_expression := 'concat_ws('' '', t.event_id::text, t.sponsor_id::text, t.sponsorship_tier)'; sort_column := 'position'; sort_direction := 'asc';
    else raise exception using errcode = '22023', message = 'Unknown CMS module.';
  end case;

  execute format(
    'select jsonb_build_object(
      ''items'', coalesce((
        select jsonb_agg(to_jsonb(page_rows))
        from (
          select t.* from public.%1$I t
          where ($1 = '''' or (%2$s) ilike ''%%'' || $1 || ''%%'')
          order by t.%3$I %4$s nulls last
          limit $2 offset $3
        ) page_rows
      ), ''[]''::jsonb),
      ''total'', (
        select count(*) from public.%1$I t
        where ($1 = '''' or (%2$s) ilike ''%%'' || $1 || ''%%'')
      )
    )',
    table_name, search_expression, sort_column, sort_direction
  ) into result using coalesce(btrim(search_text), ''), page_size, page_offset;
  return result;
end;
$$;

revoke all on function public.admin_cms_list(text, text, integer, integer) from public, anon;
grant execute on function public.admin_cms_list(text, text, integer, integer) to authenticated;

update public.platform_settings
set value = to_jsonb('Browse events'::text), updated_at = now()
where key = 'homepage_secondary_cta_label'
  and value #>> '{}' in ('Find your community', 'Find a community', 'Join a community');
update public.platform_settings
set value = to_jsonb('/events'::text), updated_at = now()
where key = 'homepage_secondary_cta_href'
  and value #>> '{}' in ('/community', '/communities');
delete from public.platform_settings where key = 'organization_social_links';

do $$
declare
  routine_signature text;
begin
  for routine_signature in
    select p.oid::regprocedure::text
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and p.proname not in (
        'admin_analytics', 'admin_dashboard_stats', 'admin_manage', 'admin_cms_list',
        'admin_set_organization_setting', 'get_public_organization_identity',
        'create_notification', 'initialize_notification_preferences', 'leaderboard_data'
      )
      and (
        p.proname like 'community%'
        or p.proname like 'is_community%'
        or p.proname like 'friend%'
        or p.proname like 'direct_message%'
        or p.proname like 'post%'
        or p.proname like 'social%'
        or p.proname like 'notify_community%'
        or p.proname like 'notify_friend%'
        or p.proname like 'notify_direct_message%'
        or p.proname in (
          'are_friends', 'is_conversation_member', 'is_conversation_blocked',
          'send_friend_request', 'respond_to_friend_request', 'cancel_friend_request',
          'remove_friend', 'block_user', 'create_direct_conversation',
          'create_group_conversation', 'suggested_connections', 'send_direct_message',
          'set_direct_message_edited_at', 'can_access_message_storage',
          'can_access_social_post', 'protect_social_content_updates',
          'moderate_social_content', 'search_public_people',
          'get_community_directory_member_counts', 'search_community_directory',
          'request_private_community_membership', 'respond_private_community_membership',
          'ensure_eventify_official_community', 'guard_official_community_flag',
          'create_community_defaults', 'set_community_updated_at',
          'set_community_message_edited_at', 'can_access_storage_channel',
          'can_access_community_channel', 'can_moderate_community_channel',
          'join_public_community', 'leave_community', 'create_community_invitation',
          'create_community_user_invitation',
          'accept_community_invitation', 'set_community_member_role',
          'moderate_community_member', 'grant_community_channel_access',
          'revoke_community_channel_access', 'send_community_message',
          'guard_banned_community_membership', 'add_active_user_to_open_world',
          'add_active_user_to_official_community', 'guard_official_community_flag',
          'notify_social_activity', 'notify_friend_request', 'notify_direct_message',
          'notify_community_invitation', 'notify_community_message',
          'notify_follow', 'notify_post_interaction', 'is_active_account_for'
        )
      );
  loop
    execute 'drop function if exists ' || routine_signature;
  end loop;
end
$$;

revoke all on function public.create_notification(uuid, text, text, text, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.admin_analytics() from public, anon;
revoke all on function public.admin_dashboard_stats() from public, anon;
revoke all on function public.admin_manage(text, text, text, jsonb) from public, anon;
revoke all on function public.leaderboard_data(text) from public, anon;
grant execute on function public.admin_analytics() to authenticated;
grant execute on function public.admin_dashboard_stats() to authenticated;
grant execute on function public.admin_manage(text, text, text, jsonb) to authenticated;
grant execute on function public.leaderboard_data(text) to authenticated;

commit;
