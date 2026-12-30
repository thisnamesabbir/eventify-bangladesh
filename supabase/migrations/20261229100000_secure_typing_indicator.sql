begin;

drop function if exists public.set_typing_state(text, uuid, boolean);

drop policy if exists "Typing private topics authorize realtime subscriptions" on realtime.messages;
drop policy if exists "Typing private topics authorize authenticated broadcasts" on realtime.messages;
drop policy if exists "Typing broadcasts match authenticated sender" on realtime.messages;

create policy "Typing private topics authorize authenticated broadcasts" on realtime.messages
  for select to authenticated
  using (
    public.is_active_account()
    and extension in ('broadcast', 'presence', 'postgres_changes')
    and (
      (
        pg_catalog.split_part(topic, ':', 1) = 'typing'
        and pg_catalog.split_part(topic, ':', 2) = 'community'
        and pg_catalog.split_part(topic, ':', 3) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and topic = 'typing:community:' || pg_catalog.split_part(topic, ':', 3)
        and public.can_access_community_channel(pg_catalog.split_part(topic, ':', 3)::uuid)
      )
      or (
        pg_catalog.split_part(topic, ':', 1) = 'typing'
        and pg_catalog.split_part(topic, ':', 2) = 'team'
        and pg_catalog.split_part(topic, ':', 3) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and topic = 'typing:team:' || pg_catalog.split_part(topic, ':', 3)
        and public.is_team_member(pg_catalog.split_part(topic, ':', 3)::uuid)
      )
    )
  );

create policy "Typing broadcasts match authenticated sender" on realtime.messages
  for insert to authenticated
  with check (
    public.is_active_account()
    and extension = 'broadcast'
    and event = 'typing'
    and payload ->> 'userId' = (select auth.uid())::text
    and pg_catalog.jsonb_typeof(payload -> 'typing') = 'boolean'
    and (
      (
        pg_catalog.split_part(topic, ':', 1) = 'typing'
        and pg_catalog.split_part(topic, ':', 2) = 'community'
        and pg_catalog.split_part(topic, ':', 3) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and topic = 'typing:community:' || pg_catalog.split_part(topic, ':', 3)
        and public.can_access_community_channel(pg_catalog.split_part(topic, ':', 3)::uuid)
      )
      or (
        pg_catalog.split_part(topic, ':', 1) = 'typing'
        and pg_catalog.split_part(topic, ':', 2) = 'team'
        and pg_catalog.split_part(topic, ':', 3) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and topic = 'typing:team:' || pg_catalog.split_part(topic, ':', 3)
        and public.is_team_member(pg_catalog.split_part(topic, ':', 3)::uuid)
      )
    )
  );

commit;
