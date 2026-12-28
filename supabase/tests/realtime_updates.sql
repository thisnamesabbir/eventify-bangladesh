begin;

do $$
declare
  required_table text;
begin
  foreach required_table in array array[
    'team_messages',
    'team_announcements',
    'teams',
    'team_members',
    'team_event_links',
    'team_join_requests',
    'team_invitations',
    'team_activity',
    'team_achievements',
    'community_messages',
    'community_chat_notifications',
    'community_members',
    'community_join_requests',
    'community_announcements',
    'community_activities',
    'communities',
    'notifications'
  ] loop
    if not exists (
      select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = required_table
    ) then
      raise exception 'public.% is missing from supabase_realtime.', required_table;
    end if;
  end loop;

  foreach required_table in array array[
    'team_messages',
    'team_members',
    'team_join_requests',
    'community_messages',
    'community_members',
    'community_join_requests',
    'notifications'
  ] loop
    if not exists (
      select 1
      from pg_catalog.pg_class relation
      where relation.oid = pg_catalog.to_regclass('public.' || required_table)
        and relation.relrowsecurity
    ) then
      raise exception 'RLS is not enabled on public.%.', required_table;
    end if;
  end loop;

  if not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'realtime'
      and tablename = 'messages'
      and policyname = 'Users read own team request realtime topic'
      and cmd = 'SELECT'
      and qual like '%team-requests:%'
      and qual like '%is_active_account%'
      and qual not like '%extension%'
  ) then
    raise exception 'The user-scoped team-request policy must authorize Postgres Changes without extension filtering.';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'realtime'
      and tablename = 'messages'
      and policyname = 'Users read own team invitation realtime topic'
      and cmd = 'SELECT'
      and qual like '%team-invitations:%'
  ) then
    raise exception 'The user-scoped team-invitation private channel policy is missing.';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'realtime'
      and tablename = 'messages'
      and policyname = 'Community viewers read workspace realtime topic'
      and cmd = 'SELECT'
      and qual like '%community-dashboard%'
      and qual not like '%community_join_requests%'
  ) then
    raise exception 'The community dashboard topic must authorize viewers only, without the requester bypass.';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'realtime'
      and tablename = 'messages'
      and policyname = 'Community requesters read own request realtime topic'
      and cmd = 'SELECT'
      and qual like '%community-request%'
      and qual like '%community_join_requests%'
      and qual like '%auth.uid%'
  ) then
    raise exception 'The private community requester topic is missing its own-request check.';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'realtime'
      and tablename = 'messages'
      and policyname = 'Users read own notification realtime topic'
      and cmd = 'SELECT'
      and qual like '%notifications:%'
      and qual like '%auth.uid%'
      and qual like '%is_active_account%'
      and qual not like '%extension%'
  ) then
    raise exception 'The user-scoped notification policy must authorize Postgres Changes without extension filtering.';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_class relation
    where relation.oid = 'public.notifications'::regclass
      and relation.relreplident <> 'f'
  ) then
    raise exception 'Notifications must not use full replica identity without a DELETE subscription.';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = 'public.community_activity_participants'::regclass
      and tgname = 'touch_community_activity_after_participant_change'
      and not tgisinternal
  ) then
    raise exception 'The community activity invalidation trigger is missing.';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = 'public.community_announcements'::regclass
      and tgname = 'touch_community_after_announcement_delete'
      and not tgisinternal
  ) then
    raise exception 'The community announcement delete invalidation trigger is missing.';
  end if;
end;
$$;

rollback;
