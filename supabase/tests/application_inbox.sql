begin;

select set_config('eventify.test.super_admin', gen_random_uuid()::text, true);
select set_config('eventify.test.applicant_email', 'inbox-' || left(gen_random_uuid()::text, 8) || '@example.test', true);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values (
  current_setting('eventify.test.super_admin')::uuid, 'authenticated', 'authenticated',
  'inbox-admin-' || left(current_setting('eventify.test.super_admin'), 8) || '@example.test',
  '', now(), '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object(
    'username', 'inboxadmin_' || left(current_setting('eventify.test.super_admin'), 8),
    'full_name', 'Inbox Admin', 'terms_accepted', true
  ), now(), now()
);
insert into public.user_roles (user_id, role)
values (current_setting('eventify.test.super_admin')::uuid, 'super_admin');

set local role anon;
select set_config(
  'eventify.test.application_id',
  public.submit_application_inbox_direct_submission(
    'innovation', 'Test Applicant', current_setting('eventify.test.applicant_email'),
    '', 'Test College', 'Dhaka', 'Prototype submission',
    'A long enough message describing a student prototype for the inbox integration test.',
    '{"project_name":"Test Prototype","innovation_area":"Robotics"}'::jsonb
  )::text,
  true
);

do $$
begin
  begin
    perform 1 from public.application_inbox;
    raise exception 'Anonymous users must not be able to read the application inbox.';
  exception when insufficient_privilege then
    null;
  end;
  if not public.record_application_email_unavailable(
    'application_inbox_direct_submissions',
    current_setting('eventify.test.application_id'),
    current_setting('eventify.test.applicant_email')
  ) then
    raise exception 'Applicants should be able to persist that email is not configured for their own submission.';
  end if;
  if public.record_application_email_unavailable(
    'application_inbox_direct_submissions',
    current_setting('eventify.test.application_id'),
    'another-person@example.test'
  ) then
    raise exception 'An unrelated email must not be able to alter application email status.';
  end if;
end
$$;

reset role;
set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', current_setting('eventify.test.super_admin'), true);

do $$
declare
  inbox_row public.application_inbox%rowtype;
begin
  select * into inbox_row
  from public.application_inbox
  where source_table = 'application_inbox_direct_submissions'
    and source_id = current_setting('eventify.test.application_id');
  if not found then
    raise exception 'Direct application submissions must be synchronized into the inbox.';
  end if;
  if inbox_row.application_type <> 'innovation'
    or inbox_row.applicant_name <> 'Test Applicant'
    or inbox_row.institution <> 'Test College'
    or inbox_row.district <> 'Dhaka'
    or inbox_row.applicant_email_status <> 'not_configured' then
    raise exception 'The synchronized application or email delivery status is incomplete.';
  end if;
  if inbox_row.reference !~ '^EI-[A-F0-9]{12}$' then
    raise exception 'An application reference was not generated.';
  end if;
end
$$;

update public.application_inbox
set status = 'under_review',
    assigned_reviewer = current_setting('eventify.test.super_admin')::uuid,
    priority = 'high',
    is_important = true
where source_table = 'application_inbox_direct_submissions'
  and source_id = current_setting('eventify.test.application_id');

insert into public.application_inbox_communications (
  application_id, actor_id, communication_type, direction, subject, body, delivery_status
)
select
  id, auth.uid(), 'internal_note', 'internal', 'Review note', 'Application is ready for review.', 'not_applicable'
from public.application_inbox
where source_table = 'application_inbox_direct_submissions'
  and source_id = current_setting('eventify.test.application_id');

do $$
begin
  if not exists (
    select 1 from public.application_inbox
    where source_table = 'application_inbox_direct_submissions'
      and source_id = current_setting('eventify.test.application_id')
      and status = 'under_review'
      and priority = 'high'
      and is_important
      and assigned_reviewer = auth.uid()
  ) then
    raise exception 'Super Admin review, assignment, priority, and important flag changes must be saved.';
  end if;
  if not exists (
    select 1 from public.application_inbox_communications
    where communication_type = 'internal_note'
      and body = 'Application is ready for review.'
  ) then
    raise exception 'Internal communication history must be persisted.';
  end if;
  if not exists (
    select 1 from public.admin_audit_logs
    where actor_id = auth.uid()
      and entity = 'application_inbox'
      and action = 'application_inbox_updated'
  ) then
    raise exception 'Inbox review changes must be audited.';
  end if;
end
$$;

rollback;
