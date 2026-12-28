begin;

-- Keep Postgres Changes subscriptions complete for the active workspace clients.
do $$
declare
  table_name text;
begin
  if not exists (
    select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime'
  ) then
    raise exception 'Required publication supabase_realtime is missing.';
  end if;

  foreach table_name in array array[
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
    'notifications'
  ] loop
    if pg_catalog.to_regclass(pg_catalog.format('public.%I', table_name)) is null then
      raise exception 'Required Realtime table public.% is missing.', table_name;
    end if;

    if not exists (
      select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name
    ) then
      execute pg_catalog.format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end;
$$;

-- These private topics authorize channel joins only. No INSERT policy is added;
-- Postgres Changes row visibility continues to be enforced by each source table's RLS.
drop policy if exists "Users read own team request realtime topic" on realtime.messages;
create policy "Users read own team request realtime topic" on realtime.messages
  for select to authenticated using (
    extension in ('broadcast', 'presence')
    and topic = 'team-requests:' || auth.uid()::text
    and public.is_active_account()
  );

drop policy if exists "Users read own team invitation realtime topic" on realtime.messages;
create policy "Users read own team invitation realtime topic" on realtime.messages
  for select to authenticated using (
    extension in ('broadcast', 'presence')
    and topic = 'team-invitations:' || auth.uid()::text
    and public.is_active_account()
  );

drop policy if exists "Community viewers read workspace realtime topic" on realtime.messages;
create policy "Community viewers read workspace realtime topic" on realtime.messages
  for select to authenticated using (
    extension in ('broadcast', 'presence')
    and case
      when pg_catalog.split_part(topic, ':', 1) = 'community-dashboard'
        and pg_catalog.split_part(topic, ':', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.is_active_account()
        and (
          public.can_view_community(pg_catalog.split_part(topic, ':', 2)::uuid)
          or exists (
            select 1 from public.community_join_requests request
            where request.community_id = pg_catalog.split_part(topic, ':', 2)::uuid
              and request.user_id = auth.uid()
          )
        )
      else false
    end
  );

create or replace function public.touch_community_activity_after_participant_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.activity_id is distinct from new.activity_id then
    update public.community_activities
    set updated_at = pg_catalog.clock_timestamp()
    where id = old.activity_id;
  end if;

  if tg_op = 'DELETE' then
    update public.community_activities
    set updated_at = pg_catalog.clock_timestamp()
    where id = old.activity_id;
    return old;
  end if;

  update public.community_activities
  set updated_at = pg_catalog.clock_timestamp()
  where id = new.activity_id;
  return new;
end;
$$;

drop trigger if exists touch_community_activity_after_participant_change
  on public.community_activity_participants;
create trigger touch_community_activity_after_participant_change
  after insert or update or delete on public.community_activity_participants
  for each row execute function public.touch_community_activity_after_participant_change();

revoke all on function public.touch_community_activity_after_participant_change()
  from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;
