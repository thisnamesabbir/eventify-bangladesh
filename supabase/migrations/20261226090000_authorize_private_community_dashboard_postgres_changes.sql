begin;

-- Private community dashboard topics carry Postgres Changes only. Source-table
-- RLS continues to control which rows each subscriber can receive.
drop policy if exists "Community viewers read workspace realtime topic" on realtime.messages;
create policy "Community viewers read workspace realtime topic" on realtime.messages
  for select to authenticated using (
    case
      when pg_catalog.split_part(topic, ':', 1) = 'community-dashboard'
        and pg_catalog.split_part(topic, ':', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and topic = 'community-dashboard:' || pg_catalog.split_part(topic, ':', 2)
      then public.is_active_account()
        and public.can_view_community(pg_catalog.split_part(topic, ':', 2)::uuid)
      else false
    end
  );

notify pgrst, 'reload schema';

commit;