begin;

-- Keep community member/workspace events limited to users who can view the
-- community. Applicants receive only their own join-request status events.
drop policy if exists "Community viewers read workspace realtime topic" on realtime.messages;
create policy "Community viewers read workspace realtime topic" on realtime.messages
  for select to authenticated using (
    extension in ('broadcast', 'presence')
    and case
      when pg_catalog.split_part(topic, ':', 1) = 'community-dashboard'
        and pg_catalog.split_part(topic, ':', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and topic = 'community-dashboard:' || pg_catalog.split_part(topic, ':', 2)
      then public.is_active_account()
        and public.can_view_community(pg_catalog.split_part(topic, ':', 2)::uuid)
      else false
    end
  );

drop policy if exists "Community requesters read own request realtime topic" on realtime.messages;
create policy "Community requesters read own request realtime topic" on realtime.messages
  for select to authenticated using (
    extension in ('broadcast', 'presence')
    and case
      when pg_catalog.split_part(topic, ':', 1) = 'community-request'
        and pg_catalog.split_part(topic, ':', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and pg_catalog.split_part(topic, ':', 3) = auth.uid()::text
        and topic = 'community-request:' || pg_catalog.split_part(topic, ':', 2) || ':' || auth.uid()::text
      then public.is_active_account()
        and exists (
          select 1 from public.community_join_requests request
          where request.community_id = pg_catalog.split_part(topic, ':', 2)::uuid
            and request.user_id = auth.uid()
        )
      else false
    end
  );

notify pgrst, 'reload schema';

commit;
