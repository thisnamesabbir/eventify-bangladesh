begin;

select set_config('eventify.test.organizer', gen_random_uuid()::text, true);
select set_config('eventify.test.admin', gen_random_uuid()::text, true);
select set_config('eventify.test.attendee', gen_random_uuid()::text, true);
select set_config('eventify.test.second_attendee', gen_random_uuid()::text, true);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (
    current_setting('eventify.test.organizer')::uuid, 'authenticated', 'authenticated',
    'event-organizer-' || left(current_setting('eventify.test.organizer'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'username', 'organizer_' || left(current_setting('eventify.test.organizer'), 8),
      'full_name', 'Event Organizer', 'terms_accepted', true
    ), now(), now()
  ),
  (
    current_setting('eventify.test.admin')::uuid, 'authenticated', 'authenticated',
    'event-admin-' || left(current_setting('eventify.test.admin'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'username', 'admin_' || left(current_setting('eventify.test.admin'), 8),
      'full_name', 'Event Administrator', 'terms_accepted', true
    ), now(), now()
  ),
  (
    current_setting('eventify.test.attendee')::uuid, 'authenticated', 'authenticated',
    'event-attendee-' || left(current_setting('eventify.test.attendee'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'username', 'attendee_' || left(current_setting('eventify.test.attendee'), 8),
      'full_name', 'Event Attendee', 'terms_accepted', true
    ), now(), now()
  ),
  (
    current_setting('eventify.test.second_attendee')::uuid, 'authenticated', 'authenticated',
    'event-attendee-' || left(current_setting('eventify.test.second_attendee'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'username', 'attendee_' || left(current_setting('eventify.test.second_attendee'), 8),
      'full_name', 'Second Attendee', 'terms_accepted', true
    ), now(), now()
  );

insert into public.user_roles (user_id, role)
values (current_setting('eventify.test.admin')::uuid, 'super_admin');
insert into public.user_roles (user_id, role)
values (current_setting('eventify.test.second_attendee')::uuid, 'admin');

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.organizer'), true);

do $$
begin
  begin
    insert into public.events (
      slug, title, description, category_id, event_type, starts_at, ends_at,
      registration_deadline, max_participants, organizer_id, contact_information, status
    )
    select
      'unauthorized-event-' || left(current_setting('eventify.test.organizer'), 8),
      'Unauthorized Event',
      'A database-level test event that must be rejected for an ordinary user.',
      id, 'Online', now() + interval '2 days', now() + interval '2 days 2 hours',
      now() + interval '1 day', 1, current_setting('eventify.test.organizer')::uuid,
      'test-organizer@example.test', 'Pending Approval'
    from public.event_categories
    where slug = 'technology';
    raise exception 'ordinary user unexpectedly created an event';
  exception when insufficient_privilege then
    null;
  end;
end
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.admin'), true);
insert into public.events (
  slug, title, description, category_id, event_type, starts_at, ends_at,
  registration_deadline, max_participants, organizer_id, contact_information, status
)
select
  'test-event-' || left(current_setting('eventify.test.organizer'), 8),
  'Eventify database smoke test',
  'A database-level test event used to verify Eventify event operations.',
  id, 'Online', now() + interval '2 days', now() + interval '2 days 2 hours',
  now() + interval '1 day', 1, current_setting('eventify.test.organizer')::uuid,
  'test-organizer@example.test', 'Pending Approval'
from public.event_categories
where slug = 'technology';

select set_config(
  'eventify.test.event_id',
  (select id::text from public.events where slug = 'test-event-' || left(current_setting('eventify.test.organizer'), 8)),
  true
);

update public.event_private_details
set online_meeting_url = 'https://meet.example.test/event'
where event_id = current_setting('eventify.test.event_id')::uuid;

do $$
begin
  if not exists (
    select 1 from public.event_organizers
    where event_id = current_setting('eventify.test.event_id')::uuid
      and user_id = current_setting('eventify.test.organizer')::uuid
  ) then
    raise exception 'event creator was not added as an organizer';
  end if;

  if (select count(*) from public.event_private_details
      where event_id = current_setting('eventify.test.event_id')::uuid
        and online_meeting_url = 'https://meet.example.test/event') <> 1 then
    raise exception 'organizer could not save private meeting details';
  end if;

  begin
    update public.events
    set status = 'Published'
    where id = current_setting('eventify.test.event_id')::uuid;
    raise exception 'ordinary organizer unexpectedly published an event';
  exception
    when check_violation then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.admin'), true);
update public.events
set status = 'Approved',
    reviewed_by = current_setting('eventify.test.admin')::uuid,
    reviewed_at = now()
where id = current_setting('eventify.test.event_id')::uuid;
update public.events
set status = 'Published',
    published_at = now()
where id = current_setting('eventify.test.event_id')::uuid;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.attendee'), true);

do $$
begin
  if (select count(*) from public.event_private_details
      where event_id = current_setting('eventify.test.event_id')::uuid) <> 0 then
    raise exception 'unregistered user can read a private meeting link';
  end if;

  if public.register_for_event_with_answers(current_setting('eventify.test.event_id')::uuid, '[]'::jsonb) <> 'confirmed' then
    raise exception 'registration did not return confirmed';
  end if;

  begin
    perform public.register_for_event_with_answers(current_setting('eventify.test.event_id')::uuid, '[]'::jsonb);
    raise exception 'duplicate registration unexpectedly succeeded';
  exception
    when unique_violation then null;
  end;

  if (select registration_count from public.events
      where id = current_setting('eventify.test.event_id')::uuid) <> 1 then
    raise exception 'registration count was not incremented';
  end if;

  if (select count(*) from public.event_private_details
      where event_id = current_setting('eventify.test.event_id')::uuid
        and online_meeting_url = 'https://meet.example.test/event') <> 1 then
    raise exception 'confirmed participant cannot read the meeting link';
  end if;
end;
$$;

insert into public.event_bookmarks (event_id, user_id)
values (
  current_setting('eventify.test.event_id')::uuid,
  current_setting('eventify.test.attendee')::uuid
);

select set_config('request.jwt.claim.sub', current_setting('eventify.test.second_attendee'), true);
do $$
begin
  if (select count(*) from public.event_registrations
      where event_id = current_setting('eventify.test.event_id')::uuid) <> 0 then
    raise exception 'participant registration details are visible to another attendee';
  end if;

  begin
    perform public.register_for_event_with_answers(current_setting('eventify.test.event_id')::uuid, '[]'::jsonb);
    raise exception 'registration exceeded the event participant limit';
  exception
    when check_violation then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.organizer'), true);
insert into public.event_announcements (event_id, author_id, title, message)
values (
  current_setting('eventify.test.event_id')::uuid,
  current_setting('eventify.test.organizer')::uuid,
  'Smoke test update',
  'This announcement verifies the organizer announcement workflow.'
);

do $$
begin
  if (select count(*) from public.event_registrations
      where event_id = current_setting('eventify.test.event_id')::uuid
        and status = 'confirmed') <> 1 then
    raise exception 'organizer cannot view confirmed participant list';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.attendee'), true);
do $$
begin
  if public.cancel_event_registration(current_setting('eventify.test.event_id')::uuid) <> 'cancelled' then
    raise exception 'registration cancellation did not return cancelled';
  end if;

  if (select registration_count from public.events
      where id = current_setting('eventify.test.event_id')::uuid) <> 0 then
    raise exception 'cancellation did not decrement registration count';
  end if;

  if public.register_for_event_with_answers(current_setting('eventify.test.event_id')::uuid, '[]'::jsonb) <> 'confirmed' then
    raise exception 'cancelled registration could not be restored';
  end if;

  perform public.cancel_event_registration(current_setting('eventify.test.event_id')::uuid);
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.admin'), true);
update public.events
set registration_deadline = now() - interval '1 minute'
where id = current_setting('eventify.test.event_id')::uuid;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.attendee'), true);
do $$
begin
  begin
    perform public.register_for_event_with_answers(current_setting('eventify.test.event_id')::uuid, '[]'::jsonb);
    raise exception 'registration after the deadline unexpectedly succeeded';
  exception
    when check_violation then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.admin'), true);
insert into public.events (
  slug, title, description, category_id, event_type, starts_at, ends_at,
  registration_deadline, max_participants, organizer_id, contact_information, status,
  registration_mode, team_min_size, team_max_size, registration_review_required, required_documents
)
select
  'test-team-event-' || left(current_setting('eventify.test.organizer'), 8),
  'Eventify team registration test',
  'A database-level test event used to verify Eventify team registration operations.',
  id, 'Online', now() + interval '4 days', now() + interval '4 days 2 hours',
  now() + interval '3 days', 3, current_setting('eventify.test.organizer')::uuid,
  'test-organizer@example.test', 'Pending Approval', 'team', 2, 3, true,
  '[{"key":"student_id","label":"Student ID"}]'::jsonb
from public.event_categories
where slug = 'technology';

select set_config(
  'eventify.test.team_event_id',
  (select id::text from public.events
    where slug = 'test-team-event-' || left(current_setting('eventify.test.organizer'), 8)),
  true
);

select set_config('request.jwt.claim.sub', current_setting('eventify.test.second_attendee'), true);
do $$
declare
  changed_rows integer;
begin
  update public.events set status = 'Approved'
  where id = current_setting('eventify.test.team_event_id')::uuid;
  get diagnostics changed_rows = row_count;
  if changed_rows <> 0 then
    raise exception 'ordinary admin unexpectedly approved an official event';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.admin'), true);
do $$
begin
  begin
    update public.events set status = 'Published'
    where id = current_setting('eventify.test.team_event_id')::uuid;
    raise exception 'unapproved event was unexpectedly published';
  exception
    when check_violation then null;
  end;
end;
$$;
update public.events set status = 'Approved'
where id = current_setting('eventify.test.team_event_id')::uuid;
update public.events set status = 'Published', published_at = now()
where id = current_setting('eventify.test.team_event_id')::uuid;
insert into public.event_registration_fields (
  event_id, field_key, label, field_type, is_required
)
values (
  current_setting('eventify.test.team_event_id')::uuid,
  'team_motivation', 'Team motivation', 'short_text', true
);
select set_config(
  'eventify.test.team_field_id',
  (select id::text from public.event_registration_fields
    where event_id = current_setting('eventify.test.team_event_id')::uuid
      and field_key = 'team_motivation'),
  true
);

select set_config('request.jwt.claim.sub', current_setting('eventify.test.attendee'), true);
select set_config(
  'eventify.test.team_id',
  public.register_event_team_with_answers(
    current_setting('eventify.test.team_event_id')::uuid,
    'Smoke test team',
    jsonb_build_array(jsonb_build_object(
      'field_id', current_setting('eventify.test.team_field_id'),
      'answer', 'Build a real student project'
    ))
  )::text,
  true
);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.admin'), true);
do $$
begin
  begin
    perform public.review_event_registration(
      current_setting('eventify.test.team_event_id')::uuid,
      current_setting('eventify.test.attendee')::uuid,
      'confirmed',
      'Too few team members'
    );
    raise exception 'undersized team was unexpectedly approved';
  exception
    when check_violation then null;
  end;
end;
$$;
select set_config('request.jwt.claim.sub', current_setting('eventify.test.second_attendee'), true);
do $$
begin
  if public.join_event_team_with_answers(
    current_setting('eventify.test.team_event_id')::uuid,
    current_setting('eventify.test.team_id')::uuid,
    jsonb_build_array(jsonb_build_object(
      'field_id', current_setting('eventify.test.team_field_id'),
      'answer', 'Contribute to the project'
    ))
  ) <> 'pending' then
    raise exception 'team registration review state was not pending';
  end if;

  perform set_config('request.jwt.claim.sub', current_setting('eventify.test.admin'), true);

  if (select count(*) from public.event_registrations
      where event_id = current_setting('eventify.test.team_event_id')::uuid
        and status = 'pending') <> 2 then
    raise exception 'team members were not stored as separate pending registrations';
  end if;
  if (select count(*) from public.event_registration_answers
      where event_id = current_setting('eventify.test.team_event_id')::uuid) <> 2 then
    raise exception 'custom application answers were not saved for both team members';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.admin'), true);
select public.review_event_registration(
  current_setting('eventify.test.team_event_id')::uuid,
  current_setting('eventify.test.attendee')::uuid,
  'confirmed',
  'Team application reviewed'
);
select public.set_event_attendance(
  current_setting('eventify.test.team_event_id')::uuid,
  current_setting('eventify.test.attendee')::uuid,
  true
);
insert into public.event_schedule (event_id, title, starts_at, ends_at)
values (
  current_setting('eventify.test.team_event_id')::uuid,
  'Opening session', now() + interval '4 days', now() + interval '4 days 1 hour'
);
insert into public.event_winners (event_id, user_id, placement, is_published)
values (
  current_setting('eventify.test.team_event_id')::uuid,
  current_setting('eventify.test.attendee')::uuid,
  '1st place',
  true
);
insert into public.event_winners (event_id, team_id, placement, is_published)
values (
  current_setting('eventify.test.team_event_id')::uuid,
  current_setting('eventify.test.team_id')::uuid,
  'Team award',
  true
);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.attendee'), true);
insert into public.event_registration_documents (event_id, user_id, document_key, storage_path)
values (
  current_setting('eventify.test.team_event_id')::uuid,
  current_setting('eventify.test.attendee')::uuid,
  'student_id',
  current_setting('eventify.test.team_event_id') || '/'
    || current_setting('eventify.test.attendee') || '/student_id.pdf'
);

select set_config('request.jwt.claim.sub', current_setting('eventify.test.admin'), true);
do $$
declare
  affected_count integer;
begin
  update public.events
  set status = 'Completed'
  where id = current_setting('eventify.test.team_event_id')::uuid;
  get diagnostics affected_count = row_count;
  if affected_count <> 1 then
    raise exception 'Event completion update affected %, not exactly one event.', affected_count;
  end if;
  if (select status from public.events
      where id = current_setting('eventify.test.team_event_id')::uuid) <> 'Completed' then
    raise exception 'Event status was not persisted as Completed.';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.organizer'), true);

select public.issue_event_certificate_template(
  current_setting('eventify.test.team_event_id')::uuid,
  'Eventify Participation Certificate',
  'Certificate awarded for participating in this Eventify event.'
);

select public.issue_event_certificates(
  current_setting('eventify.test.team_event_id')::uuid
);

select set_config('request.jwt.claim.sub', current_setting('eventify.test.organizer'), true);
reset role;
do $$
begin
  if (select count(*) from public.event_registrations
      where event_id = current_setting('eventify.test.team_event_id')::uuid
        and status = 'confirmed') <> 2 then
    raise exception 'team approval did not confirm the whole team atomically; confirmed=%',
      (select count(*) from public.event_registrations
       where event_id = current_setting('eventify.test.team_event_id')::uuid
         and status = 'confirmed');
  end if;
  if (select registration_count from public.events
      where id = current_setting('eventify.test.team_event_id')::uuid) <> 2 then
    raise exception 'team approvals did not update the registration count';
  end if;
  if (select count(*) from public.event_registrations
      where event_id = current_setting('eventify.test.team_event_id')::uuid
        and attended_at is not null) <> 1 then
    raise exception 'attendance was not recorded';
  end if;
  if (select count(*) from public.event_schedule
      where event_id = current_setting('eventify.test.team_event_id')::uuid) <> 1 then
    raise exception 'event schedule item was not saved';
  end if;
  if (select count(*) from public.event_winners
      where event_id = current_setting('eventify.test.team_event_id')::uuid and is_published) <> 2 then
    raise exception 'published individual and team winner results were not saved';
  end if;
  if (select count(*) from public.event_certificates
      where event_id = current_setting('eventify.test.team_event_id')::uuid) <> 2 then
    raise exception 'certificates were not issued to both confirmed team participants';
  end if;
end;
$$;
set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('eventify.test.second_attendee'), true);
do $$
begin
  if (select count(*) from public.event_registration_documents
      where event_id = current_setting('eventify.test.team_event_id')::uuid) <> 0 then
    raise exception 'another participant can read private registration documents';
  end if;
end;
$$;

reset role;
delete from public.event_registration_teams
where id = current_setting('eventify.test.team_id')::uuid;
do $$
begin
  if exists (
    select 1 from public.event_winners
    where team_id = current_setting('eventify.test.team_id')::uuid
  ) then
    raise exception 'deleting a team did not delete its team winner entry';
  end if;
end;
$$;

rollback;
