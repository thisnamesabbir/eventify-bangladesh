begin;

select set_config('eventify.test.super_admin', gen_random_uuid()::text, true);
select set_config('eventify.test.regular_user', gen_random_uuid()::text, true);
select set_config('eventify.test.application_id', gen_random_uuid()::text, true);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  (
    current_setting('eventify.test.super_admin')::uuid, 'authenticated', 'authenticated',
    'sponsor-admin-' || left(current_setting('eventify.test.super_admin'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'username', 'sponsoradmin_' || left(current_setting('eventify.test.super_admin'), 8),
      'full_name', 'Sponsorship Admin', 'terms_accepted', true
    ), now(), now()
  ),
  (
    current_setting('eventify.test.regular_user')::uuid, 'authenticated', 'authenticated',
    'sponsor-user-' || left(current_setting('eventify.test.regular_user'), 8) || '@example.test',
    '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'username', 'sponsoruser_' || left(current_setting('eventify.test.regular_user'), 8),
      'full_name', 'Sponsorship User', 'terms_accepted', true
    ), now(), now()
  );

insert into public.user_roles (user_id, role)
values (current_setting('eventify.test.super_admin')::uuid, 'super_admin');

do $$
begin
  if (select public from storage.buckets where id = 'eventify-sponsorship-private') is distinct from false then
    raise exception 'Sponsorship proposal storage must be private.';
  end if;
end
$$;

set local role anon;
insert into public.sponsor_applications (
  id, organization_name, contact_name, designation, email, phone, website_url,
  industry, sponsorship_type, interested_program, sponsorship_budget,
  partnership_proposal, additional_message, message, status
)
values (
  current_setting('eventify.test.application_id')::uuid,
  'CMS Test Organization', 'Test Contact', 'Partnership Lead',
  'contact@example.test', '+8801700000000', 'https://example.test',
  'Technology & ICT', 'Technology Partner', 'Student technology programme',
  'Discussed during review', 'A database-level proposal that is long enough to pass server validation.',
  'Testing an optional additional message.', 'A database-level proposal that is long enough to pass server validation.',
  'new'
);

do $$
begin
  begin
    perform 1 from public.sponsor_applications;
    raise exception 'An anonymous visitor unexpectedly read private sponsorship applications.';
  exception when insufficient_privilege then
    null;
  end;
end
$$;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.super_admin'), true);

do $$
declare
  application public.sponsor_applications%rowtype;
begin
  select * into application from public.sponsor_applications
  where id = current_setting('eventify.test.application_id')::uuid;
  if application.application_reference !~ '^SP-[A-F0-9]{12}$' then
    raise exception 'A valid unique application reference was not generated.';
  end if;
  if application.status <> 'new' then
    raise exception 'New public applications must remain in the New status.';
  end if;
  if exists (select 1 from public.sponsors where slug = 'cms-test-organization') then
    raise exception 'An application was automatically published as a sponsor.';
  end if;
end
$$;

update public.sponsor_applications
set status = 'shortlisted',
    admin_notes = 'Follow up with the organization.',
    assigned_reviewer = current_setting('eventify.test.super_admin')::uuid,
    reviewed_by = current_setting('eventify.test.super_admin')::uuid,
    reviewed_at = now()
where id = current_setting('eventify.test.application_id')::uuid;

insert into public.sponsor_application_communications (
  application_id, actor_id, communication_type, direction, subject, body, delivery_status
)
values (
  current_setting('eventify.test.application_id')::uuid,
  auth.uid(),
  'status_update',
  'outbound',
  'Application shortlisted',
  'The proposal has been shortlisted for further consideration.',
  'not_configured'
);

do $$
begin
  if not exists (
    select 1 from public.sponsor_application_communications
    where application_id = current_setting('eventify.test.application_id')::uuid
      and communication_type = 'status_update'
  ) then
    raise exception 'Sponsorship communication history was not persisted.';
  end if;
  if not exists (
    select 1 from public.admin_audit_logs
    where actor_id = auth.uid()
      and entity = 'sponsor_applications'
      and action = 'sponsor_applications_update'
  ) then
    raise exception 'Sponsorship review changes were not audited.';
  end if;
  if not exists (
    select 1 from public.admin_audit_logs
    where actor_id = auth.uid()
      and entity = 'sponsor_application'
      and action = 'sponsorship_communication'
  ) then
    raise exception 'Sponsorship communications were not audited.';
  end if;
end
$$;

select set_config('request.jwt.claim.sub', current_setting('eventify.test.regular_user'), true);
do $$
declare
  affected_rows integer;
begin
  update public.sponsor_applications
  set status = 'approved'
  where id = current_setting('eventify.test.application_id')::uuid;
  get diagnostics affected_rows = row_count;
  if affected_rows <> 0 then
    raise exception 'A regular user unexpectedly updated a sponsorship application.';
  end if;
  begin
    insert into public.sponsor_application_communications (
      application_id, actor_id, communication_type, body
    )
    values (
      current_setting('eventify.test.application_id')::uuid,
      auth.uid(),
      'internal_note',
      'Unauthorized note'
    );
    raise exception 'A regular user unexpectedly wrote sponsorship communication history.';
  exception when insufficient_privilege then
    null;
  end;
end
$$;

rollback;
