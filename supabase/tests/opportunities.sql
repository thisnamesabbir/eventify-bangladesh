begin;

select set_config('eventify.test.opportunity_admin', gen_random_uuid()::text, true);
select set_config('eventify.test.opportunity_applicant', gen_random_uuid()::text, true);
select set_config('eventify.test.opportunity_second_applicant', gen_random_uuid()::text, true);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (
    current_setting('eventify.test.opportunity_admin')::uuid, 'authenticated', 'authenticated',
    'opportunity-admin-' || left(current_setting('eventify.test.opportunity_admin'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'username', 'oppadmin_' || left(current_setting('eventify.test.opportunity_admin'), 8),
      'full_name', 'Opportunity Administrator', 'terms_accepted', true
    ), now(), now()
  ),
  (
    current_setting('eventify.test.opportunity_applicant')::uuid, 'authenticated', 'authenticated',
    'opportunity-applicant-' || left(current_setting('eventify.test.opportunity_applicant'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'username', 'oppapplicant_' || left(current_setting('eventify.test.opportunity_applicant'), 8),
      'full_name', 'Opportunity Applicant', 'terms_accepted', true
    ), now(), now()
  ),
  (
    current_setting('eventify.test.opportunity_second_applicant')::uuid, 'authenticated', 'authenticated',
    'opportunity-second-' || left(current_setting('eventify.test.opportunity_second_applicant'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'username', 'oppsecond_' || left(current_setting('eventify.test.opportunity_second_applicant'), 8),
      'full_name', 'Second Opportunity Applicant', 'terms_accepted', true
    ), now(), now()
  );

insert into public.user_roles (user_id, role)
values (current_setting('eventify.test.opportunity_admin')::uuid, 'super_admin');

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.opportunity_admin'), true);

insert into public.opportunities (
  category_id, slug, title, summary, description, eligibility, location, location_mode,
  deadline, application_method, participation_mode, max_participants, status,
  is_published, created_by
)
select
  id,
  'test-opportunity-' || left(current_setting('eventify.test.opportunity_admin'), 8),
  'Eventify opportunity database test',
  'A temporary published listing used to validate opportunity application workflows.',
  'This test listing is created inside a transaction and is rolled back.',
  'Test applicants only.',
  'Online',
  'online',
  now() + interval '10 days',
  'internal',
  'individual',
  1,
  'published',
  true,
  current_setting('eventify.test.opportunity_admin')::uuid
from public.opportunity_categories
where slug = 'hackathons';

select set_config(
  'eventify.test.opportunity_id',
  (select id::text from public.opportunities where slug = 'test-opportunity-' || left(current_setting('eventify.test.opportunity_admin'), 8)),
  true
);

select set_config('request.jwt.claim.sub', current_setting('eventify.test.opportunity_applicant'), true);
insert into public.opportunity_bookmarks (user_id, opportunity_id)
values (
  current_setting('eventify.test.opportunity_applicant')::uuid,
  current_setting('eventify.test.opportunity_id')::uuid
);
insert into public.opportunity_applications (applicant_id, opportunity_id, answers)
values (
  current_setting('eventify.test.opportunity_applicant')::uuid,
  current_setting('eventify.test.opportunity_id')::uuid,
  '{"response":"I meet the test opportunity requirements and would like to apply."}'::jsonb
);
select set_config(
  'eventify.test.first_application_id',
  (select id::text from public.opportunity_applications where applicant_id = current_setting('eventify.test.opportunity_applicant')::uuid),
  true
);

do $$
begin
  begin
    insert into public.opportunity_applications (applicant_id, opportunity_id, answers)
    values (
      current_setting('eventify.test.opportunity_applicant')::uuid,
      current_setting('eventify.test.opportunity_id')::uuid,
      '{"response":"Duplicate application should be rejected."}'::jsonb
    );
    raise exception 'duplicate application was unexpectedly accepted';
  exception when unique_violation then
    null;
  end;
end
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.opportunity_second_applicant'), true);
do $$
begin
  begin
    insert into public.opportunity_applications (applicant_id, opportunity_id, answers)
    values (
      current_setting('eventify.test.opportunity_second_applicant')::uuid,
      current_setting('eventify.test.opportunity_id')::uuid,
      '{"response":"Capacity check test."}'::jsonb
    );
    raise exception 'application capacity limit was unexpectedly ignored';
  exception when check_violation then
    null;
  end;
end
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.opportunity_admin'), true);
update public.opportunity_applications
set status = 'rejected', reviewed_by = current_setting('eventify.test.opportunity_admin')::uuid, reviewed_at = now()
where id = current_setting('eventify.test.first_application_id')::uuid;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.opportunity_second_applicant'), true);
insert into public.opportunity_applications (applicant_id, opportunity_id, answers)
values (
  current_setting('eventify.test.opportunity_second_applicant')::uuid,
  current_setting('eventify.test.opportunity_id')::uuid,
  '{"response":"Capacity became available after the first rejection."}'::jsonb
);
select set_config(
  'eventify.test.second_application_id',
  (select id::text from public.opportunity_applications where applicant_id = current_setting('eventify.test.opportunity_second_applicant')::uuid),
  true
);

select set_config('request.jwt.claim.sub', current_setting('eventify.test.opportunity_applicant'), true);
do $$
begin
  if not exists (
    select 1 from public.opportunity_bookmarks
    where user_id = current_setting('eventify.test.opportunity_applicant')::uuid
      and opportunity_id = current_setting('eventify.test.opportunity_id')::uuid
  ) then
    raise exception 'applicant could not read their own saved opportunity';
  end if;
end
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.opportunity_second_applicant'), true);
do $$
begin
  if exists (
    select 1 from public.opportunity_applications
    where id = current_setting('eventify.test.first_application_id')::uuid
  ) then
    raise exception 'one applicant can read another applicant''s private application';
  end if;
end
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.opportunity_admin'), true);
do $$
begin
  begin
    update public.opportunity_applications
    set status = 'pending'
    where id = current_setting('eventify.test.first_application_id')::uuid;
    raise exception 'admin review unexpectedly exceeded the participant limit';
  exception when check_violation then
    null;
  end;
end
$$;

update public.opportunity_applications
set status = 'accepted',
    admin_notes = 'Test review notes.',
    reviewed_by = current_setting('eventify.test.opportunity_admin')::uuid,
    reviewed_at = now()
where id = current_setting('eventify.test.second_application_id')::uuid;
update public.opportunities
set deadline = now() - interval '1 minute'
where id = current_setting('eventify.test.opportunity_id')::uuid;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.opportunity_applicant'), true);
do $$
begin
  begin
    insert into public.opportunity_applications (applicant_id, opportunity_id, answers)
    values (
      current_setting('eventify.test.opportunity_applicant')::uuid,
      current_setting('eventify.test.opportunity_id')::uuid,
      '{"response":"Expired deadline check test."}'::jsonb
    );
    raise exception 'application after the deadline was unexpectedly accepted';
  exception when check_violation then
    null;
  end;
end
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.opportunity_admin'), true);
update public.opportunities
set is_published = false, status = 'draft'
where id = current_setting('eventify.test.opportunity_id')::uuid;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.opportunity_second_applicant'), true);
do $$
begin
  if not exists (
    select 1 from public.opportunity_applications
    where id = current_setting('eventify.test.second_application_id')::uuid
      and status = 'accepted'
      and admin_notes = 'Test review notes.'
  ) then
    raise exception 'applicant could not read the reviewed application status';
  end if;
end
$$;

rollback;
