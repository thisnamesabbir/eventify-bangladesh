begin;

select set_config('eventify.test.super_admin', gen_random_uuid()::text, true);
select set_config('eventify.test.ambassador_user', gen_random_uuid()::text, true);
select set_config('eventify.test.application_id', gen_random_uuid()::text, true);
select set_config('eventify.test.application_reference', 'CA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)), true);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (
    current_setting('eventify.test.super_admin')::uuid, 'authenticated', 'authenticated',
    'campus-admin-' || left(current_setting('eventify.test.super_admin'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'campusadmin_' || left(current_setting('eventify.test.super_admin'), 8), 'full_name', 'Campus Admin', 'terms_accepted', true), now(), now()
  ),
  (
    current_setting('eventify.test.ambassador_user')::uuid, 'authenticated', 'authenticated',
    'ambassador-' || left(current_setting('eventify.test.ambassador_user'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('username', 'campusamb_' || left(current_setting('eventify.test.ambassador_user'), 8), 'full_name', 'Campus Ambassador', 'terms_accepted', true), now(), now()
  );

insert into public.user_roles (user_id, role)
values (current_setting('eventify.test.super_admin')::uuid, 'super_admin');

do $$
begin
  if (select public from storage.buckets where id = 'eventify-campus-ambassador-private') is distinct from false then
    raise exception 'Campus ambassador CV storage must be private.';
  end if;
end
$$;

set local role anon;
insert into public.campus_ambassador_applications (
  id, application_reference, full_name, email, institution, phone, motivation,
  experience, department, study_level, district, city, skills, areas_of_interest,
  expected_contribution, availability, status
)
values (
  current_setting('eventify.test.application_id')::uuid,
  current_setting('eventify.test.application_reference'),
  'Campus Ambassador Applicant',
  'ambassador-' || left(current_setting('eventify.test.ambassador_user'), 8) || '@example.test',
  'Test University', '+8801700000000', 'I want to bring student groups together through events and ideas.',
  '', 'Computer Science', 'Undergraduate', 'Dhaka', 'Dhaka',
  array['Student outreach','Communication'], array['Technology','Events'],
  'I can help students discover relevant opportunities and organize inclusive campus activities.',
  '4-6 hours per week', 'Submitted'
);

do $$
begin
  begin
    perform 1 from public.campus_ambassador_applications;
    raise exception 'An anonymous visitor unexpectedly read private applications.';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform 1 from public.campus_ambassador_access;
    raise exception 'An anonymous visitor unexpectedly read private ambassador access mappings.';
  exception when insufficient_privilege then
    null;
  end;
end
$$;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.super_admin'), true);
select set_config('request.jwt.claims', jsonb_build_object(
  'sub', current_setting('eventify.test.super_admin'),
  'role', 'authenticated',
  'email', 'campus-admin-' || left(current_setting('eventify.test.super_admin'), 8) || '@example.test'
)::text, true);

do $$
declare
  application public.campus_ambassador_applications%rowtype;
  member_count integer;
begin
  select * into application from public.campus_ambassador_applications
  where id = current_setting('eventify.test.application_id')::uuid;
  if application.application_reference !~ '^CA-[A-F0-9]{12}$' or application.status <> 'Submitted' then
    raise exception 'A valid reference and initial Submitted status are required.';
  end if;

  perform public.review_campus_ambassador_application(
    application.id, 'Under Review', '', auth.uid(), 'Test University', 'Dhaka'
  );
  select count(*) into member_count from public.campus_ambassadors where application_id = application.id;
  if member_count <> 0 then
    raise exception 'An applicant was given ambassador access before selection.';
  end if;

  perform public.review_campus_ambassador_application(
    application.id, 'Selected', 'Selected for the database smoke test.', auth.uid(), 'Test University', 'Dhaka'
  );
  select count(*) into member_count from public.campus_ambassadors where application_id = application.id;
  if member_count <> 1 then
    raise exception 'Selection did not create an ambassador profile.';
  end if;
  insert into public.campus_ambassador_announcements (title, body, is_published, published_at, created_by)
  values ('Program update', 'A test announcement for selected ambassadors.', true, now(), auth.uid());
  insert into public.campus_ambassador_tasks (ambassador_id, title, description, created_by)
  select id, 'Welcome task', 'Complete the first campus introduction.', auth.uid()
  from public.campus_ambassadors where application_id = application.id;
  insert into public.campus_ambassador_achievements (ambassador_id, title, awarded_by)
  select id, 'Smoke test record', auth.uid()
  from public.campus_ambassadors where application_id = application.id;
end
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.ambassador_user'), true);
select set_config('request.jwt.claims', jsonb_build_object(
  'sub', current_setting('eventify.test.ambassador_user'),
  'role', 'authenticated',
  'email', 'ambassador-' || left(current_setting('eventify.test.ambassador_user'), 8) || '@example.test'
)::text, true);

do $$
declare
  row_count integer;
  v_ambassador_id uuid;
  v_task_id uuid;
begin
  select id into v_ambassador_id from public.campus_ambassadors
  where application_id = current_setting('eventify.test.application_id')::uuid;
  select count(*) into row_count from public.campus_ambassadors where id = v_ambassador_id;
  if row_count <> 1 then
    raise exception 'A selected ambassador could not read their own profile.';
  end if;
  select count(*) into row_count from public.campus_ambassador_applications;
  if row_count <> 0 then
    raise exception 'An ambassador unexpectedly read private application details or reviewer notes.';
  end if;
  select count(*) into row_count from public.campus_ambassador_announcements where title = 'Program update';
  if row_count <> 1 then
    raise exception 'A selected ambassador could not read official announcements.';
  end if;
  select task.id into v_task_id from public.campus_ambassador_tasks task where task.ambassador_id = v_ambassador_id limit 1;
  if v_task_id is null then
    raise exception 'A selected ambassador could not read assigned tasks.';
  end if;
  update public.campus_ambassador_tasks set status = 'In Progress' where id = v_task_id;
  insert into public.campus_ambassador_activities (ambassador_id, actor_id, activity_type, title)
  values (v_ambassador_id, auth.uid(), 'community', 'Student introduction');
  select count(*) into row_count from public.campus_ambassador_achievements achievement where achievement.ambassador_id = v_ambassador_id;
  if row_count <> 1 then
    raise exception 'A selected ambassador could not read achievement records.';
  end if;
end
$$;

do $$
begin
  begin
    perform public.review_campus_ambassador_application(
      current_setting('eventify.test.application_id')::uuid,
      'Under Review',
      '',
      null,
      'Test University',
      'Dhaka'
    );
    raise exception 'A non-administrator unexpectedly changed application status.';
  exception when insufficient_privilege then
    null;
  end;
end
$$;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.super_admin'), true);
select set_config('request.jwt.claims', jsonb_build_object(
  'sub', current_setting('eventify.test.super_admin'),
  'role', 'authenticated',
  'email', 'campus-admin-' || left(current_setting('eventify.test.super_admin'), 8) || '@example.test'
)::text, true);

select public.review_campus_ambassador_application(
  current_setting('eventify.test.application_id')::uuid,
  'Rejected',
  'Suspension access check.',
  auth.uid(),
  'Test University',
  'Dhaka'
);

select set_config('request.jwt.claim.sub', current_setting('eventify.test.ambassador_user'), true);
select set_config('request.jwt.claims', jsonb_build_object(
  'sub', current_setting('eventify.test.ambassador_user'),
  'role', 'authenticated',
  'email', 'ambassador-' || left(current_setting('eventify.test.ambassador_user'), 8) || '@example.test'
)::text, true);

do $$
declare
  row_count integer;
begin
  select count(*) into row_count from public.campus_ambassadors;
  if row_count <> 0 then
    raise exception 'A suspended ambassador unexpectedly retained profile access.';
  end if;
  select count(*) into row_count from public.campus_ambassador_tasks;
  if row_count <> 0 then
    raise exception 'A suspended ambassador unexpectedly retained task access.';
  end if;
  select count(*) into row_count from public.campus_ambassador_announcements;
  if row_count <> 0 then
    raise exception 'A suspended ambassador unexpectedly retained announcement access.';
  end if;
  select count(*) into row_count from public.campus_ambassador_achievements;
  if row_count <> 0 then
    raise exception 'A suspended ambassador unexpectedly retained achievement access.';
  end if;
end
$$;

rollback;