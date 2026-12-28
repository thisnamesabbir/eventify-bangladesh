begin;

-- These owner-scoped topics carry Postgres Changes only. The source-table RLS
-- policies continue to control which rows each subscriber can receive.
drop policy if exists "Users read own team request realtime topic" on realtime.messages;
create policy "Users read own team request realtime topic" on realtime.messages
  for select to authenticated using (
    topic = 'team-requests:' || auth.uid()::text
    and public.is_active_account()
  );

drop policy if exists "Users read own notification realtime topic" on realtime.messages;
create policy "Users read own notification realtime topic" on realtime.messages
  for select to authenticated using (
    topic = 'notifications:' || auth.uid()::text
    and public.is_active_account()
  );

notify pgrst, 'reload schema';

commit;
