begin;

select set_config('eventify.test.owner', gen_random_uuid()::text, true);
select set_config('eventify.test.recipient', gen_random_uuid()::text, true);
select set_config('eventify.test.other', gen_random_uuid()::text, true);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (
    current_setting('eventify.test.owner')::uuid, 'authenticated', 'authenticated',
    'notifications-owner-' || left(current_setting('eventify.test.owner'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'notifown_' || left(current_setting('eventify.test.owner'), 8), 'full_name', 'Event Organizer', 'terms_accepted', true),
    now(), now()
  ),
  (
    current_setting('eventify.test.recipient')::uuid, 'authenticated', 'authenticated',
    'notifications-recipient-' || left(current_setting('eventify.test.recipient'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'notifrec_' || left(current_setting('eventify.test.recipient'), 8), 'full_name', 'Event Participant', 'terms_accepted', true),
    now(), now()
  ),
  (
    current_setting('eventify.test.other')::uuid, 'authenticated', 'authenticated',
    'notifications-other-' || left(current_setting('eventify.test.other'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'notifoth_' || left(current_setting('eventify.test.other'), 8), 'full_name', 'Another Student', 'terms_accepted', true),
    now(), now()
  );

insert into public.user_roles (user_id, role)
values (current_setting('eventify.test.owner')::uuid, 'super_admin');

insert into public.events (
  slug, title, description, category_id, event_type, starts_at, ends_at,
  registration_deadline, max_participants, organizer_id, contact_information, status
)
values (
  'certificate-smoke-' || left(current_setting('eventify.test.owner'), 8),
  'Certificate smoke event',
  'A temporary completed event for certificate and award database testing.',
  (select id from public.event_categories where slug = 'technology'),
  'Online', now() - interval '2 days', now() - interval '2 days' + interval '2 hours',
  now() - interval '3 days', 20, current_setting('eventify.test.owner')::uuid,
  'organizer@example.test', 'Draft'
);

select set_config(
  'eventify.test.event_id',
  (select id::text from public.events where slug = 'certificate-smoke-' || left(current_setting('eventify.test.owner'), 8)),
  true
);

select set_config('request.jwt.claim.sub', current_setting('eventify.test.owner'), true);

update public.events
set status = 'Approved',
    reviewed_by = current_setting('eventify.test.owner')::uuid,
    reviewed_at = now()
where id = current_setting('eventify.test.event_id')::uuid;

update public.events
set status = 'Published', published_at = now()
where id = current_setting('eventify.test.event_id')::uuid;

update public.events
set status = 'Completed'
where id = current_setting('eventify.test.event_id')::uuid;

insert into public.event_registrations (event_id, user_id, status)
values (current_setting('eventify.test.event_id')::uuid, current_setting('eventify.test.recipient')::uuid, 'confirmed');

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.owner'), true);

select public.issue_event_certificate_template(
  current_setting('eventify.test.event_id')::uuid,
  'Certificate of Participation',
  'For participating in the Eventify certificate smoke test.'
);
select public.issue_event_certificates(current_setting('eventify.test.event_id')::uuid);
select public.award_competition_winner(
  current_setting('eventify.test.event_id')::uuid,
  (select username from public.profiles where id = current_setting('eventify.test.recipient')::uuid),
  1,
  'First place'
);
select set_config(
  'eventify.test.team_id',
  public.create_team(
    'Notification smoke team',
    'notif-team-' || left(current_setting('eventify.test.owner'), 8),
    (select id from public.team_categories where slug = 'technology'),
    'Temporary team for achievement and leaderboard testing.',
    array['PostgreSQL'],
    '',
    'public',
    5
  )::text,
  true
);
select public.add_team_achievement(
  current_setting('eventify.test.team_id')::uuid,
  'Smoke test finalist',
  'This achievement verifies team achievement persistence.'
);
select set_config(
  'eventify.test.announcement_id',
  public.admin_manage(
    'publish_announcement',
    'announcement',
    null,
    '{"title":"Smoke-test announcement","body":"A temporary official announcement.","published":true}'::jsonb
  ) ->> 'id',
  true
);

select set_config('request.jwt.claim.sub', current_setting('eventify.test.recipient'), true);
do $$
begin
  if not exists (
    select 1 from public.notifications
    where user_id = auth.uid()
      and kind = 'event_registration'
      and entity_id = current_setting('eventify.test.event_id')::uuid
  ) then
    raise exception 'A confirmed event registration did not create its notification.';
  end if;
  if not exists (
    select 1 from public.notifications
    where user_id = auth.uid()
      and kind = 'official_announcement'
      and entity_id = current_setting('eventify.test.announcement_id')::uuid
  ) then
    raise exception 'An official announcement did not create its notification.';
  end if;
  if not exists (
    select 1 from public.event_certificates
    where event_id = current_setting('eventify.test.event_id')::uuid
      and user_id = auth.uid()
  ) then
    raise exception 'A confirmed event participant did not receive a certificate.';
  end if;
  if not exists (
    select 1 from public.competition_awards
    where event_id = current_setting('eventify.test.event_id')::uuid
      and user_id = auth.uid()
      and place = 1
  ) then
    raise exception 'The competition award was not persisted.';
  end if;
  if not exists (
    select 1 from public.team_achievements
    where team_id = current_setting('eventify.test.team_id')::uuid
      and title = 'Smoke test finalist'
  ) then
    raise exception 'The team achievement was not persisted.';
  end if;
end;
$$;

select set_config(
  'eventify.test.notification_id',
  (select id::text from public.notifications
   where user_id = auth.uid() and kind = 'event_registration'
   order by created_at desc limit 1),
  true
);
select public.set_notification_read(current_setting('eventify.test.notification_id')::uuid, true);
update public.notification_preferences set events = false where user_id = auth.uid();
do $$
begin
  if not exists (
    select 1 from public.notifications
    where id = current_setting('eventify.test.notification_id')::uuid and is_read
  ) then
    raise exception 'The notification read state was not updated.';
  end if;
  if (select events from public.notification_preferences where user_id = auth.uid()) then
    raise exception 'Event notification preferences were not saved.';
  end if;
end;
$$;
delete from public.notifications where id = current_setting('eventify.test.notification_id')::uuid;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.other'), true);
do $$
begin
  if exists (select 1 from public.notifications where user_id = current_setting('eventify.test.recipient')::uuid) then
    raise exception 'A user could read another user''s notifications.';
  end if;
end;
$$;

reset role;
insert into public.events (
  slug, title, description, category_id, event_type, starts_at, ends_at,
  registration_deadline, max_participants, organizer_id, contact_information, status
)
values (
  'notification-preference-' || left(current_setting('eventify.test.owner'), 8),
  'Notification preference event',
  'A second event used to verify notification preference suppression.',
  (select id from public.event_categories where slug = 'technology'),
  'Online', now() + interval '2 days', now() + interval '2 days 2 hours',
  now() + interval '1 day', 20, current_setting('eventify.test.owner')::uuid,
  'organizer@example.test', 'Draft'
);

select set_config('request.jwt.claim.sub', current_setting('eventify.test.owner'), true);

update public.events
set status = 'Approved',
    reviewed_by = current_setting('eventify.test.owner')::uuid,
    reviewed_at = now()
where slug = 'notification-preference-' || left(current_setting('eventify.test.owner'), 8);

update public.events
set status = 'Published', published_at = now()
where slug = 'notification-preference-' || left(current_setting('eventify.test.owner'), 8);

insert into public.event_registrations (event_id, user_id, status)
select id, current_setting('eventify.test.recipient')::uuid, 'confirmed'
from public.events
where slug = 'notification-preference-' || left(current_setting('eventify.test.owner'), 8);

do $$
begin
  if exists (
    select 1 from public.notifications
    where user_id = current_setting('eventify.test.recipient')::uuid
      and kind = 'event_registration'
      and entity_id = (select id from public.events where slug = 'notification-preference-' || left(current_setting('eventify.test.owner'), 8))
  ) then
    raise exception 'A disabled event notification preference did not suppress notifications.';
  end if;
  if not exists (
    select 1 from public.leaderboard_data('participation')
    where subject_id = current_setting('eventify.test.recipient')::uuid
  ) then
    raise exception 'Event participation leaderboard omitted a confirmed participant.';
  end if;
  if not exists (
    select 1 from public.leaderboard_data('winners')
    where subject_id = current_setting('eventify.test.recipient')::uuid
  ) then
    raise exception 'Competition winners leaderboard omitted an awarded participant.';
  end if;
  if not exists (
    select 1 from public.leaderboard_data('team-achievements')
  ) then
    raise exception 'Team achievement leaderboard omitted a recorded public team achievement.';
  end if;
end;
$$;

select set_config(
  'eventify.test.certificate_code',
  (select certificate_code from public.event_certificates
   where event_id = current_setting('eventify.test.event_id')::uuid
     and user_id = current_setting('eventify.test.recipient')::uuid),
  true
);
reset role;
set local role anon;
select set_config('request.jwt.claim.role', 'anon', true);
do $$
begin
  if not exists (
    select 1 from public.verify_event_certificate(current_setting('eventify.test.certificate_code'))
  ) then
    raise exception 'Public certificate verification did not find the issued certificate.';
  end if;
end;
$$;

reset role;
rollback;
