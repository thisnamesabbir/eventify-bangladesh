begin;

select set_config('eventify.test.super_admin', gen_random_uuid()::text, true);
select set_config('eventify.test.regular_user', gen_random_uuid()::text, true);
select set_config('eventify.test.organizer', gen_random_uuid()::text, true);
select set_config('eventify.test.event_admin', gen_random_uuid()::text, true);
select set_config('eventify.test.attendee', gen_random_uuid()::text, true);
select set_config('eventify.test.other_attendee', gen_random_uuid()::text, true);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select test_user.id, 'authenticated', 'authenticated',
  test_user.email_prefix || left(test_user.id::text, 8) || '@example.test',
  '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object(
    'username', test_user.username_prefix || left(test_user.id::text, 8),
    'full_name', test_user.full_name,
    'terms_accepted', true
  ), now(), now()
from (
  values
    (current_setting('eventify.test.super_admin')::uuid, 'cms-admin-', 'cmsadmin_', 'CMS Super Admin'),
    (current_setting('eventify.test.regular_user')::uuid, 'cms-user-', 'cmsuser_', 'CMS User'),
    (current_setting('eventify.test.organizer')::uuid, 'cms-organizer-', 'cmsorganizer_', 'CMS Organizer'),
    (current_setting('eventify.test.event_admin')::uuid, 'cms-event-admin-', 'cmseventadmin_', 'CMS Event Admin'),
    (current_setting('eventify.test.attendee')::uuid, 'cms-attendee-', 'cmsattendee_', 'CMS Attendee'),
    (current_setting('eventify.test.other_attendee')::uuid, 'cms-other-attendee-', 'cmsother_', 'CMS Other Attendee')
) as test_user(id, email_prefix, username_prefix, full_name);

insert into public.user_roles (user_id, role)
values
  (current_setting('eventify.test.super_admin')::uuid, 'super_admin'),
  (current_setting('eventify.test.event_admin')::uuid, 'admin');

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.super_admin'), true);

insert into public.homepage_sections (
  section_key, title, description, enabled, is_published, position
)
values
  (
    'cms-test-draft-' || left(current_setting('eventify.test.super_admin'), 8),
    'CMS draft test section', 'A draft section used to test public visibility.', true, false, 900
  ),
  (
    'cms-test-published-' || left(current_setting('eventify.test.super_admin'), 8),
    'CMS published test section', 'A published section used to test public visibility.', true, true, 901
  );

update public.homepage_sections
set description = 'Updated by a Super Admin.'
where section_key = 'cms-test-published-' || left(current_setting('eventify.test.super_admin'), 8);

do $$
declare
  cms_result jsonb;
begin
  cms_result := public.admin_cms_list(
    'homepage',
    'CMS published test section',
    0,
    25
  );
  if jsonb_array_length(cms_result -> 'items') <> 1 then
    raise exception 'Super Admin CMS search did not return the matching published section.';
  end if;
  if not exists (
    select 1 from public.admin_audit_logs
    where actor_id = auth.uid()
      and entity = 'homepage_sections'
      and action = 'homepage_sections_insert'
  ) then
    raise exception 'CMS create operations were not audited.';
  end if;
  if not exists (
    select 1 from public.admin_audit_logs
    where actor_id = auth.uid()
      and entity = 'homepage_sections'
      and action = 'homepage_sections_update'
  ) then
    raise exception 'CMS update operations were not audited.';
  end if;
end
$$;

set local role anon;
do $$
begin
  if (select count(*) from public.homepage_sections
      where section_key = 'cms-test-draft-' || left(current_setting('eventify.test.super_admin'), 8)) <> 0 then
    raise exception 'A draft homepage section was visible publicly.';
  end if;
  if (select count(*) from public.homepage_sections
      where section_key = 'cms-test-published-' || left(current_setting('eventify.test.super_admin'), 8)) <> 1 then
    raise exception 'A published homepage section was not publicly visible.';
  end if;
  begin
    perform 1 from public.sponsor_applications;
    raise exception 'A public visitor unexpectedly read private sponsor applications.';
  exception when insufficient_privilege then
    null;
  end;
end
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('eventify.test.regular_user'), true);
do $$
begin
  begin
    insert into public.homepage_sections (section_key, title)
    values ('cms-unauthorized-' || left(auth.uid()::text, 8), 'Unauthorized section');
    raise exception 'A regular user unexpectedly created CMS content.';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform public.admin_cms_list('homepage', '', 0, 25);
    raise exception 'A regular user unexpectedly listed CMS content.';
  exception when insufficient_privilege then
    null;
  end;
end
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.super_admin'), true);
delete from public.homepage_sections
where section_key in (
  'cms-test-draft-' || left(current_setting('eventify.test.super_admin'), 8),
  'cms-test-published-' || left(current_setting('eventify.test.super_admin'), 8)
);
do $$
begin
  if exists (
    select 1 from public.homepage_sections
    where section_key like 'cms-test-%-' || left(current_setting('eventify.test.super_admin'), 8)
  ) then
    raise exception 'CMS delete did not remove the test sections.';
  end if;
  if not exists (
    select 1 from public.admin_audit_logs
    where actor_id = auth.uid()
      and entity = 'homepage_sections'
      and action = 'homepage_sections_delete'
  ) then
    raise exception 'CMS delete operations were not audited.';
  end if;
end
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.super_admin'), true);
insert into public.events (
  slug, title, description, category_id, event_type, starts_at, ends_at,
  registration_deadline, max_participants, organizer_id, contact_information, status
)
select
  'cms-form-' || left(current_setting('eventify.test.organizer'), 8),
  'CMS registration form test',
  'A database-level event used to test custom registration fields.',
  id, 'Online', now() + interval '2 days', now() + interval '2 days 2 hours',
  now() + interval '1 day', 2, current_setting('eventify.test.organizer')::uuid,
  'cms-organizer@example.test', 'Pending Approval'
from public.event_categories
where slug = 'technology';

select set_config(
  'eventify.test.event_id',
  (select id::text from public.events where slug = 'cms-form-' || left(current_setting('eventify.test.organizer'), 8)),
  true
);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.super_admin'), true);
update public.events set status = 'Approved'
where id = current_setting('eventify.test.event_id')::uuid;
update public.events set status = 'Published', published_at = now()
where id = current_setting('eventify.test.event_id')::uuid;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.super_admin'), true);
insert into public.event_registration_fields (
  event_id, field_key, label, field_type, is_required, options, is_published, position
)
values
  (
    current_setting('eventify.test.event_id')::uuid,
    'experience_level', 'Experience level', 'select', true,
    '["Beginner","Intermediate"]'::jsonb, true, 1
  );
select set_config(
  'eventify.test.field_id',
  (select id::text from public.event_registration_fields
   where event_id = current_setting('eventify.test.event_id')::uuid
     and field_key = 'experience_level'),
  true
);

select set_config('request.jwt.claim.sub', current_setting('eventify.test.attendee'), true);
select public.register_for_event_with_answers(
  current_setting('eventify.test.event_id')::uuid,
  jsonb_build_array(jsonb_build_object(
    'field_id', current_setting('eventify.test.field_id'),
    'answer', 'Intermediate'
  ))
);
do $$
begin
  if (select answer from public.event_registration_answers
      where event_id = current_setting('eventify.test.event_id')::uuid
        and user_id = auth.uid()) <> 'Intermediate' then
    raise exception 'Custom registration answers were not saved.';
  end if;
  begin
    perform public.register_for_event_with_answers(
      current_setting('eventify.test.event_id')::uuid,
      '[]'::jsonb
    );
    raise exception 'A duplicate registration unexpectedly succeeded.';
  exception when unique_violation then
    null;
  end;
end
$$;
select public.cancel_event_registration(current_setting('eventify.test.event_id')::uuid);
select public.register_for_event_with_answers(
  current_setting('eventify.test.event_id')::uuid,
  jsonb_build_array(jsonb_build_object(
    'field_id', current_setting('eventify.test.field_id'),
    'answer', 'Beginner'
  ))
);
do $$
begin
  if (select count(*) from public.event_registration_answers
      where event_id = current_setting('eventify.test.event_id')::uuid
        and user_id = auth.uid()
        and answer = 'Beginner') <> 1 then
    raise exception 'Re-registration did not replace the previous custom answers.';
  end if;
end
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.other_attendee'), true);
do $$
begin
  if exists (
    select 1 from public.event_registration_answers
    where event_id = current_setting('eventify.test.event_id')::uuid
  ) then
    raise exception 'A different attendee read private registration answers.';
  end if;
  begin
    perform public.register_for_event_with_answers(
      current_setting('eventify.test.event_id')::uuid,
      jsonb_build_array(jsonb_build_object(
        'field_id', gen_random_uuid()::text,
        'answer', 'Unknown field'
      ))
    );
    raise exception 'An unavailable registration field was accepted.';
  exception when invalid_parameter_value then
    null;
  end;
  if exists (
    select 1 from public.event_registrations
    where event_id = current_setting('eventify.test.event_id')::uuid
      and user_id = auth.uid()
  ) then
    raise exception 'An invalid form submission left a registration behind.';
  end if;
end
$$;

rollback;
