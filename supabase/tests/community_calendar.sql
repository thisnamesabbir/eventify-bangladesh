begin;

select set_config('eventify.calendar.owner', gen_random_uuid()::text, true);
select set_config('eventify.calendar.admin', gen_random_uuid()::text, true);
select set_config('eventify.calendar.moderator', gen_random_uuid()::text, true);
select set_config('eventify.calendar.member', gen_random_uuid()::text, true);
select set_config('eventify.calendar.outsider', gen_random_uuid()::text, true);
select set_config('eventify.calendar.super_admin', gen_random_uuid()::text, true);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select user_id, 'authenticated', 'authenticated',
  'community-calendar-' || left(user_id::text, 8) || '@example.test',
  '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object(
    'username', 'calendar_' || replace(left(user_id::text, 11), '-', ''),
    'full_name', 'Community Calendar Test User',
    'terms_accepted', true
  ),
  now(), now()
from unnest(array[
  current_setting('eventify.calendar.owner')::uuid,
  current_setting('eventify.calendar.admin')::uuid,
  current_setting('eventify.calendar.moderator')::uuid,
  current_setting('eventify.calendar.member')::uuid,
  current_setting('eventify.calendar.outsider')::uuid,
  current_setting('eventify.calendar.super_admin')::uuid
]) as users(user_id);

insert into public.user_roles (user_id, role)
values (current_setting('eventify.calendar.super_admin')::uuid, 'super_admin');

insert into public.communities (
  name, slug, description, short_description, category, owner_id,
  is_private, visibility, is_active, status
)
values (
  'Calendar security fixture',
  'calendar-security-' || left(current_setting('eventify.calendar.owner'), 8),
  'Temporary fixture used to verify official community calendar references.',
  'Temporary community calendar security fixture.',
  'Technology',
  current_setting('eventify.calendar.owner')::uuid,
  false, 'public', true, 'active'
);

select set_config(
  'eventify.calendar.community',
  (select id::text from public.communities where slug = 'calendar-security-' || left(current_setting('eventify.calendar.owner'), 8)),
  true
);

insert into public.community_members (community_id, user_id, role)
values
  (current_setting('eventify.calendar.community')::uuid, current_setting('eventify.calendar.admin')::uuid, 'admin'),
  (current_setting('eventify.calendar.community')::uuid, current_setting('eventify.calendar.moderator')::uuid, 'moderator'),
  (current_setting('eventify.calendar.community')::uuid, current_setting('eventify.calendar.member')::uuid, 'member');

insert into public.events (
  slug, title, description, category_id, event_type, venue,
  starts_at, ends_at, registration_deadline, max_participants,
  organizer_id, contact_information, status, published_at
)
select
  'calendar-official-' || left(current_setting('eventify.calendar.owner'), 8),
  'Official calendar test event',
  'A temporary published Eventify event used to exercise calendar links.',
  category.id,
  'Offline',
  'Eventify test venue',
  now() + interval '14 days',
  now() + interval '14 days 2 hours',
  now() + interval '13 days',
  100,
  current_setting('eventify.calendar.owner')::uuid,
  'calendar-test@example.test',
  'Draft',
  null
from public.event_categories category
order by category.id
limit 1;

select set_config(
  'eventify.calendar.event',
  (select id::text from public.events where slug = 'calendar-official-' || left(current_setting('eventify.calendar.owner'), 8)),
  true
);

select set_config('request.jwt.claim.sub', current_setting('eventify.calendar.super_admin'), true);

update public.events
set status = 'Approved',
    reviewed_by = current_setting('eventify.calendar.super_admin')::uuid,
    reviewed_at = now()
where id = current_setting('eventify.calendar.event')::uuid;

update public.events
set status = 'Published', published_at = now()
where id = current_setting('eventify.calendar.event')::uuid;

do $$
declare
  test_user record;
  link_count integer;
begin
  for test_user in
    select * from (values
      ('owner', current_setting('eventify.calendar.owner')::uuid, true),
      ('admin', current_setting('eventify.calendar.admin')::uuid, true),
      ('moderator', current_setting('eventify.calendar.moderator')::uuid, true),
      ('member', current_setting('eventify.calendar.member')::uuid, false),
      ('non-member', current_setting('eventify.calendar.outsider')::uuid, false),
      ('super-admin', current_setting('eventify.calendar.super_admin')::uuid, false)
    ) as users(role_name, user_id, can_add)
  loop
    perform set_config('request.jwt.claim.sub', test_user.user_id::text, true);

    if test_user.can_add then
      perform public.add_community_calendar_event(
        current_setting('eventify.calendar.community')::uuid,
        current_setting('eventify.calendar.event')::uuid
      );
      perform public.add_community_calendar_event(
        current_setting('eventify.calendar.community')::uuid,
        current_setting('eventify.calendar.event')::uuid
      );
      select count(*) into link_count
      from public.community_calendar_events
      where community_id = current_setting('eventify.calendar.community')::uuid
        and event_id = current_setting('eventify.calendar.event')::uuid;
      if link_count <> 1 then
        raise exception 'Duplicate event link was created for %.', test_user.role_name;
      end if;
      perform public.remove_community_calendar_event(
        current_setting('eventify.calendar.community')::uuid,
        current_setting('eventify.calendar.event')::uuid
      );
    else
      begin
        perform public.add_community_calendar_event(
          current_setting('eventify.calendar.community')::uuid,
          current_setting('eventify.calendar.event')::uuid
        );
        raise exception 'A non-member % added a community calendar event.', test_user.role_name;
      exception when insufficient_privilege then
        null;
      end;
    end if;
  end loop;

  if not exists (
    select 1 from public.events
    where id = current_setting('eventify.calendar.event')::uuid
      and title = 'Official calendar test event'
  ) then
    raise exception 'Removing a calendar link changed or deleted the original Eventify event.';
  end if;
end
$$;

set local role authenticated;
do $$
declare
  test_user record;
  test_slug text;
begin
  for test_user in
    select * from (values
      ('owner', current_setting('eventify.calendar.owner')::uuid, false),
      ('admin', current_setting('eventify.calendar.admin')::uuid, false),
      ('moderator', current_setting('eventify.calendar.moderator')::uuid, false),
      ('member', current_setting('eventify.calendar.member')::uuid, false),
      ('non-member', current_setting('eventify.calendar.outsider')::uuid, false),
      ('super-admin', current_setting('eventify.calendar.super_admin')::uuid, true)
    ) as users(role_name, user_id, can_create_event)
  loop
    perform set_config('request.jwt.claim.sub', test_user.user_id::text, true);
    test_slug := 'calendar-create-' || replace(left(test_user.user_id::text, 12), '-', '');

    if test_user.can_create_event then
      insert into public.events (
        slug, title, description, category_id, event_type, venue,
        starts_at, ends_at, registration_deadline, max_participants,
        organizer_id, contact_information, status
      )
      select
        test_slug,
        'Authorized Event Admin test',
        'A temporary event used to verify official event administrator access.',
        category.id,
        'Offline',
        'Eventify test venue',
        now() + interval '14 days',
        now() + interval '14 days 2 hours',
        now() + interval '13 days',
        100,
        test_user.user_id,
        'calendar-test@example.test',
        'Draft'
      from public.event_categories category
      order by category.id
      limit 1;

      delete from public.events where slug = test_slug;
    else
      begin
        insert into public.events (
          slug, title, description, category_id, event_type, venue,
          starts_at, ends_at, registration_deadline, max_participants,
          organizer_id, contact_information, status
        )
        select
          test_slug,
          'Unauthorized community event test',
          'A temporary event used to verify community roles cannot create events.',
          category.id,
          'Offline',
          'Eventify test venue',
          now() + interval '14 days',
          now() + interval '14 days 2 hours',
          now() + interval '13 days',
          100,
          test_user.user_id,
          'calendar-test@example.test',
          'Draft'
        from public.event_categories category
        order by category.id
        limit 1;
        raise exception 'Community role % created an official Eventify event.', test_user.role_name;
      exception when insufficient_privilege then
        null;
      end;
    end if;
  end loop;
end
$$;
reset role;

do $$
declare
  function_oid oid;
  has_public_execute boolean;
begin
  if not exists (
    select 1
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename = 'events'
      and policyname = 'Official and community event insert authorization'
      and permissive = 'RESTRICTIVE'
      and cmd = 'INSERT'
      and with_check like '%community_id IS NULL%'
      and with_check like '%is_event_admin%'
      and with_check like '%community_id IS NOT NULL%'
      and with_check like '%is_community_admin%'
  ) then
    raise exception 'The restrictive official-event creation policy is missing or allows community administrators.';
  end if;

  if to_regclass('public.community_calendar_events') is null
    or not exists (
      select 1
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = 'community_calendar_events'
        and c.relrowsecurity
    )
    or to_regprocedure('public.add_community_calendar_event(uuid,uuid)') is null
    or to_regprocedure('public.remove_community_calendar_event(uuid,uuid)') is null then
    raise exception 'The official community calendar association or RPCs are missing.';
  end if;

  foreach function_oid in array array[
    'public.add_community_calendar_event(uuid,uuid)'::regprocedure::oid,
    'public.remove_community_calendar_event(uuid,uuid)'::regprocedure::oid
  ] loop
    select exists (
      select 1
      from pg_catalog.pg_proc p
      cross join lateral pg_catalog.aclexplode(
        coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))
      ) acl
      where p.oid = function_oid
        and acl.grantee = 0
        and acl.privilege_type = 'EXECUTE'
    ) into has_public_execute;
    if has_public_execute then
      raise exception 'PUBLIC can execute a community calendar RPC.';
    end if;
  end loop;

  if has_function_privilege('anon', 'public.add_community_calendar_event(uuid,uuid)', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.add_community_calendar_event(uuid,uuid)', 'EXECUTE')
    or has_function_privilege('anon', 'public.remove_community_calendar_event(uuid,uuid)', 'EXECUTE')
    or not has_function_privilege('authenticated', 'public.remove_community_calendar_event(uuid,uuid)', 'EXECUTE') then
    raise exception 'Community calendar RPC execution privileges are incorrect.';
  end if;

  if has_table_privilege('anon', 'public.community_calendar_events', 'SELECT')
    or has_table_privilege('authenticated', 'public.community_calendar_events', 'INSERT')
    or has_table_privilege('authenticated', 'public.community_calendar_events', 'UPDATE')
    or has_table_privilege('authenticated', 'public.community_calendar_events', 'DELETE') then
    raise exception 'The calendar association table grants more than member-readable access.';
  end if;
end
$$;

rollback;
