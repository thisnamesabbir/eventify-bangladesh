begin;

-- Community announcement deletes invalidate the visible parent row instead of
-- publishing a DELETE payload that bypasses source-table RLS.
do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime'
  ) then
    raise exception 'Required publication supabase_realtime is missing.';
  end if;

  if pg_catalog.to_regclass('public.communities') is null then
    raise exception 'Required Realtime table public.communities is missing.';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'communities'
  ) then
    alter publication supabase_realtime add table public.communities;
  end if;
end;
$$;

create or replace function public.touch_community_after_announcement_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pg_catalog.pg_trigger_depth() > 1 then
    return old;
  end if;

  update public.communities
  set updated_at = pg_catalog.clock_timestamp()
  where id = old.community_id;
  return old;
end;
$$;

drop trigger if exists touch_community_after_announcement_delete
  on public.community_announcements;
create trigger touch_community_after_announcement_delete
  after delete on public.community_announcements
  for each row execute function public.touch_community_after_announcement_delete();

revoke all on function public.touch_community_after_announcement_delete()
  from public, anon, authenticated;

-- Notifications are subscribed to only on an owner-scoped private topic. FULL
-- identity is required because the user_id filter is not the notification PK.
alter table public.notifications replica identity full;

drop policy if exists "Users read own notification realtime topic" on realtime.messages;
create policy "Users read own notification realtime topic" on realtime.messages
  for select to authenticated using (
    extension in ('broadcast', 'presence')
    and topic = 'notifications:' || auth.uid()::text
    and public.is_active_account()
  );

notify pgrst, 'reload schema';

commit;
