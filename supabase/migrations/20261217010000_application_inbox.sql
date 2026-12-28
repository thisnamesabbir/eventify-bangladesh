create table if not exists public.application_inbox (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default (
    'EI-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))
  ),
  application_type text not null check (application_type in (
    'sponsorship', 'partnership', 'campus_ambassador', 'event_registration',
    'innovation', 'opportunity', 'contact', 'volunteer', 'organizer', 'general_inquiry'
  )),
  source_table text not null,
  source_id text not null,
  applicant_name text not null default '',
  applicant_email text not null default '',
  institution text not null default '',
  district text not null default '',
  submitted_at timestamptz not null default now(),
  status text not null default 'new' check (char_length(status) between 1 and 80),
  assigned_reviewer uuid references auth.users (id) on delete set null,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  is_important boolean not null default false,
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  attachments jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array'),
  applicant_email_status text not null default 'pending'
    check (applicant_email_status in ('pending', 'accepted', 'not_configured', 'failed', 'disabled')),
  admin_email_status text not null default 'pending'
    check (admin_email_status in ('pending', 'accepted', 'not_configured', 'failed', 'disabled')),
  updated_at timestamptz not null default now(),
  unique (source_table, source_id)
);

create index if not exists application_inbox_queue_idx
  on public.application_inbox (submitted_at desc, application_type, status);
create index if not exists application_inbox_reviewer_idx
  on public.application_inbox (assigned_reviewer, submitted_at desc);
create index if not exists application_inbox_institution_idx
  on public.application_inbox (institution, submitted_at desc) where institution <> '';
create index if not exists application_inbox_district_idx
  on public.application_inbox (district, submitted_at desc) where district <> '';
create index if not exists application_inbox_priority_idx
  on public.application_inbox (priority, submitted_at desc);

create table if not exists public.application_inbox_communications (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.application_inbox (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  communication_type text not null check (communication_type in ('email', 'call', 'meeting', 'internal_note', 'status_update')),
  direction text not null default 'internal' check (direction in ('inbound', 'outbound', 'internal')),
  subject text not null default '' check (char_length(subject) <= 240),
  body text not null check (char_length(btrim(body)) between 1 and 10000),
  delivery_status text not null default 'not_applicable'
    check (delivery_status in ('not_applicable', 'sent', 'accepted', 'not_configured', 'failed', 'disabled')),
  created_at timestamptz not null default now()
);
create index if not exists application_inbox_communications_timeline_idx
  on public.application_inbox_communications (application_id, created_at desc);

alter table public.sponsor_application_communications
  drop constraint if exists sponsor_application_communications_delivery_status_check;
alter table public.sponsor_application_communications
  add constraint sponsor_application_communications_delivery_status_check
  check (delivery_status in ('not_applicable', 'sent', 'accepted', 'not_configured', 'failed'));
alter table public.campus_ambassador_communications
  drop constraint if exists campus_ambassador_communications_delivery_status_check;
alter table public.campus_ambassador_communications
  add constraint campus_ambassador_communications_delivery_status_check
  check (delivery_status in ('not_applicable', 'sent', 'accepted', 'not_configured', 'failed'));

create table if not exists public.application_inbox_email_settings (
  id boolean primary key default true check (id),
  official_notification_email text not null default '' check (char_length(official_notification_email) <= 320),
  sender_name text not null default 'Eventify' check (char_length(btrim(sender_name)) between 2 and 120),
  provider text not null default 'resend' check (provider = 'resend'),
  applicant_notifications_enabled boolean not null default true,
  admin_notifications_enabled boolean not null default true,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.application_inbox_email_settings (id, official_notification_email)
values (true, coalesce(current_setting('app.settings.sponsorship_notification_email', true), ''))
on conflict (id) do nothing;

create table if not exists public.application_inbox_direct_submissions (
  id uuid primary key default gen_random_uuid(),
  application_type text not null check (application_type in ('innovation', 'volunteer', 'organizer', 'general_inquiry')),
  applicant_name text not null check (char_length(btrim(applicant_name)) between 2 and 120),
  applicant_email text not null check (char_length(applicant_email) between 3 and 320),
  phone text not null default '' check (char_length(phone) <= 40),
  institution text not null default '' check (char_length(institution) <= 180),
  district text not null default '' check (char_length(district) <= 120),
  subject text not null check (char_length(btrim(subject)) between 2 and 180),
  message text not null check (char_length(btrim(message)) between 10 and 10000),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

alter table public.application_inbox enable row level security;
alter table public.application_inbox_communications enable row level security;
alter table public.application_inbox_email_settings enable row level security;
alter table public.application_inbox_direct_submissions enable row level security;

revoke all on public.application_inbox, public.application_inbox_communications,
  public.application_inbox_email_settings, public.application_inbox_direct_submissions
  from anon, authenticated;
grant select, update on public.application_inbox to authenticated;
grant select, insert on public.application_inbox_communications to authenticated;
grant select, update on public.application_inbox_email_settings to authenticated;
grant insert (id) on public.contact_submissions, public.support_requests to anon, authenticated;

create policy "Active Super Admins manage the application inbox"
  on public.application_inbox for all to authenticated
  using (public.is_super_admin() and public.is_active_account())
  with check (public.is_super_admin() and public.is_active_account());
create policy "Active Super Admins manage application communications"
  on public.application_inbox_communications for all to authenticated
  using (public.is_super_admin() and public.is_active_account())
  with check (public.is_super_admin() and public.is_active_account() and actor_id = auth.uid());
create policy "Active Super Admins manage application email settings"
  on public.application_inbox_email_settings for all to authenticated
  using (public.is_super_admin() and public.is_active_account())
  with check (public.is_super_admin() and public.is_active_account());
create policy "Visitors submit supported applications"
  on public.application_inbox_direct_submissions for insert to anon, authenticated
  with check (true);

create or replace function public.submit_application_inbox_direct_submission(
  submitted_type text,
  submitted_name text,
  submitted_email text,
  submitted_phone text,
  submitted_institution text,
  submitted_district text,
  submitted_subject text,
  submitted_message text,
  submitted_details jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  created_id uuid := gen_random_uuid();
begin
  if submitted_type not in ('innovation', 'volunteer', 'organizer', 'general_inquiry')
    or char_length(btrim(coalesce(submitted_name, ''))) not between 2 and 120
    or char_length(coalesce(submitted_email, '')) not between 3 and 320
    or submitted_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or char_length(coalesce(submitted_phone, '')) > 40
    or char_length(coalesce(submitted_institution, '')) > 180
    or char_length(coalesce(submitted_district, '')) > 120
    or char_length(btrim(coalesce(submitted_subject, ''))) not between 2 and 180
    or char_length(btrim(coalesce(submitted_message, ''))) not between 10 and 10000
    or submitted_details is null
    or jsonb_typeof(submitted_details) <> 'object' then
    raise exception using errcode = '22023', message = 'Application submission fields are invalid.';
  end if;
  insert into public.application_inbox_direct_submissions (
    id, application_type, applicant_name, applicant_email, phone, institution, district, subject, message, details
  ) values (
    created_id, submitted_type, btrim(submitted_name), lower(btrim(submitted_email)),
    btrim(coalesce(submitted_phone, '')), btrim(coalesce(submitted_institution, '')),
    btrim(coalesce(submitted_district, '')), btrim(submitted_subject), btrim(submitted_message),
    submitted_details
  );
  return created_id;
end;
$$;
revoke all on function public.submit_application_inbox_direct_submission(text, text, text, text, text, text, text, text, jsonb) from public;
grant execute on function public.submit_application_inbox_direct_submission(text, text, text, text, text, text, text, text, jsonb) to anon, authenticated;

create or replace function public.get_application_inbox_email_settings()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'official_notification_email', official_notification_email,
    'sender_name', sender_name,
    'provider', provider,
    'applicant_notifications_enabled', applicant_notifications_enabled,
    'admin_notifications_enabled', admin_notifications_enabled
  )
  from public.application_inbox_email_settings
  where id = true;
$$;
revoke all on function public.get_application_inbox_email_settings() from public, anon, authenticated;

create or replace function public.get_application_inbox_reference(
  source_table_name text,
  source_identifier text,
  submitted_email text
)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select reference
  from public.application_inbox
  where source_table = source_table_name
    and source_id = source_identifier
    and lower(applicant_email) = lower(submitted_email)
  limit 1;
$$;
revoke all on function public.get_application_inbox_reference(text, text, text) from public;
grant execute on function public.get_application_inbox_reference(text, text, text) to anon, authenticated;

create or replace function public.record_application_email_unavailable(
  source_table_name text,
  source_identifier text,
  submitted_email text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_count integer;
  application_row record;
begin
  if source_table_name not in (
    'sponsor_applications', 'campus_ambassador_applications', 'contact_submissions',
    'support_requests', 'opportunity_applications', 'event_registrations',
    'application_inbox_direct_submissions'
  ) then
    return false;
  end if;
  update public.application_inbox
  set applicant_email_status = 'not_configured',
      admin_email_status = 'not_configured'
  where source_table = source_table_name
    and source_id = source_identifier
    and lower(applicant_email) = lower(submitted_email)
    and applicant_email_status = 'pending'
    and admin_email_status = 'pending'
  returning id, reference, application_type into application_row;
  get diagnostics updated_count = row_count;
  if updated_count <> 1 then
    return false;
  end if;
  insert into public.application_inbox_communications (
    application_id, actor_id, communication_type, direction, subject, body, delivery_status
  ) values
    (
      application_row.id, null, 'email', 'outbound',
      'We received your Eventify ' || replace(application_row.application_type, '_', ' ') || ' · ' || application_row.reference,
      'Applicant confirmation email status: not_configured.',
      'not_configured'
    ),
    (
      application_row.id, null, 'email', 'outbound',
      'New ' || replace(application_row.application_type, '_', ' ') || ' · ' || application_row.reference,
      'Official administrator notification status: not_configured.',
      'not_configured'
    );
  return true;
end;
$$;
revoke all on function public.record_application_email_unavailable(text, text, text) from public;
grant execute on function public.record_application_email_unavailable(text, text, text) to anon, authenticated;

create or replace function public.capture_application_inbox(source_table_name text, source jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  source_key text;
  app_type text;
  applicant_name_value text := '';
  applicant_email_value text := '';
  institution_value text := '';
  district_value text := '';
  app_status text := 'new';
  app_reference text;
  app_payload jsonb := source;
  app_attachments jsonb := '[]'::jsonb;
  user_key uuid;
  event_key uuid;
  profile_row record;
  event_row record;
begin
  if source_table_name = 'application_inbox_direct_submissions' then
    source_key := source ->> 'id';
    app_type := source ->> 'application_type';
    applicant_name_value := coalesce(source ->> 'applicant_name', '');
    applicant_email_value := coalesce(source ->> 'applicant_email', '');
    institution_value := coalesce(source ->> 'institution', '');
    district_value := coalesce(source ->> 'district', '');
    app_status := 'new';
    app_payload := source - 'id' - 'application_type' - 'applicant_name' - 'applicant_email'
      - 'phone' - 'institution' - 'district' - 'created_at';
    app_reference := 'EI-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  elsif source_table_name = 'sponsor_applications' then
    source_key := source ->> 'id';
    app_type := case
      when coalesce(source ->> 'sponsorship_type', '') in ('Technology Partner','Gaming Partner','Community Partner','Education Partner','Media Partner','Strategic Partner')
      then 'partnership' else 'sponsorship' end;
    applicant_name_value := coalesce(source ->> 'contact_name', '');
    applicant_email_value := coalesce(source ->> 'email', '');
    app_status := coalesce(source ->> 'status', 'new');
    app_reference := source ->> 'application_reference';
    if nullif(source ->> 'attachment_path', '') is not null then
      app_attachments := jsonb_build_array(jsonb_build_object('label', 'Proposal attachment', 'source', 'sponsor'));
    end if;
  elsif source_table_name = 'campus_ambassador_applications' then
    source_key := source ->> 'id';
    app_type := 'campus_ambassador';
    applicant_name_value := coalesce(source ->> 'full_name', '');
    applicant_email_value := coalesce(source ->> 'email', '');
    institution_value := coalesce(source ->> 'institution', '');
    district_value := coalesce(source ->> 'district', '');
    app_status := coalesce(source ->> 'status', 'Submitted');
    app_reference := source ->> 'application_reference';
    if nullif(source ->> 'cv_path', '') is not null then
      app_attachments := jsonb_build_array(jsonb_build_object('label', 'CV / portfolio', 'source', 'campus_ambassador'));
    end if;
  elsif source_table_name = 'contact_submissions' or source_table_name = 'support_requests' then
    source_key := source ->> 'id';
    app_type := case when source_table_name = 'contact_submissions' then 'contact' else 'general_inquiry' end;
    applicant_name_value := coalesce(source ->> 'name', '');
    applicant_email_value := coalesce(source ->> 'email', '');
    app_status := coalesce(source ->> 'status', 'new');
    app_reference := 'EI-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  elsif source_table_name = 'opportunity_applications' then
    source_key := source ->> 'id';
    app_type := 'opportunity';
    user_key := nullif(source ->> 'applicant_id', '')::uuid;
    select p.full_name, coalesce(p.institution, ''), coalesce(p.location, ''), u.email
      into profile_row
      from auth.users u left join public.profiles p on p.id = u.id
      where u.id = user_key;
    applicant_name_value := coalesce(profile_row.full_name, '');
    applicant_email_value := coalesce(profile_row.email, '');
    institution_value := coalesce(profile_row.institution, '');
    district_value := coalesce(profile_row.location, '');
    app_status := coalesce(source ->> 'status', 'pending');
    app_reference := 'OP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
    app_payload := jsonb_build_object('application', source, 'opportunity_id', source ->> 'opportunity_id');
  elsif source_table_name = 'event_registrations' then
    source_key := (source ->> 'event_id') || ':' || (source ->> 'user_id');
    app_type := 'event_registration';
    user_key := nullif(source ->> 'user_id', '')::uuid;
    event_key := nullif(source ->> 'event_id', '')::uuid;
    select p.full_name, coalesce(p.institution, ''), coalesce(p.location, ''), u.email
      into profile_row
      from auth.users u left join public.profiles p on p.id = u.id
      where u.id = user_key;
    select title, district, institution into event_row from public.events where id = event_key;
    applicant_name_value := coalesce(profile_row.full_name, '');
    applicant_email_value := coalesce(profile_row.email, '');
    institution_value := coalesce(profile_row.institution, nullif(event_row.institution, ''), '');
    district_value := coalesce(nullif(event_row.district, ''), profile_row.location, '');
    app_status := coalesce(source ->> 'status', 'confirmed');
    app_reference := 'ER-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
    select coalesce(jsonb_agg(jsonb_build_object('label', f.label, 'answer', a.answer)), '[]'::jsonb)
      into app_payload
      from public.event_registration_answers a
      join public.event_registration_fields f on f.id = a.field_id
      where a.event_id = event_key and a.user_id = user_key;
    app_payload := jsonb_build_object('registration', source, 'event_title', event_row.title, 'answers', app_payload);
    select coalesce(jsonb_agg(
      jsonb_build_object('label', d.document_key, 'source', 'event_registration')
      order by d.document_key
    ), '[]'::jsonb)
      into app_attachments
      from public.event_registration_documents d
      where d.event_id = event_key and d.user_id = user_key;
  else
    raise exception 'Unsupported application inbox source: %', source_table_name;
  end if;

  if source_key is null or app_type is null then
    raise exception 'Application inbox source is missing its identity or type';
  end if;

  insert into public.application_inbox (
    reference, application_type, source_table, source_id, applicant_name, applicant_email,
    institution, district, submitted_at, status, assigned_reviewer, payload, attachments
  ) values (
    app_reference, app_type, source_table_name, source_key, applicant_name_value, applicant_email_value,
    institution_value, district_value, coalesce(nullif(source ->> 'created_at', '')::timestamptz, now()),
    app_status, nullif(source ->> 'assigned_reviewer', '')::uuid,
    coalesce(app_payload, '{}'::jsonb), app_attachments
  )
  on conflict (source_table, source_id) do update set
    application_type = excluded.application_type,
    applicant_name = excluded.applicant_name,
    applicant_email = excluded.applicant_email,
    institution = excluded.institution,
    district = excluded.district,
    status = excluded.status,
    assigned_reviewer = case
      when excluded.source_table in ('sponsor_applications', 'campus_ambassador_applications')
      then excluded.assigned_reviewer
      else application_inbox.assigned_reviewer
    end,
    payload = excluded.payload,
    attachments = excluded.attachments,
    reference = case
      when excluded.source_table in ('sponsor_applications', 'campus_ambassador_applications')
      then excluded.reference
      else application_inbox.reference
    end,
    updated_at = now();
end;
$$;
revoke all on function public.capture_application_inbox(text, jsonb) from public, anon, authenticated;

create or replace function public.sync_application_inbox_source()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if tg_table_name = 'event_registrations' then
      delete from public.application_inbox
      where source_table = tg_table_name
        and source_id = old.event_id::text || ':' || old.user_id::text;
    else
      delete from public.application_inbox
      where source_table = tg_table_name and source_id = old.id::text;
    end if;
    return old;
  end if;
  perform public.capture_application_inbox(tg_table_name, to_jsonb(new));
  return new;
end;
$$;
revoke all on function public.sync_application_inbox_source() from public, anon, authenticated;

create or replace function public.refresh_application_inbox_registration()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  registration_row jsonb;
  target_event uuid;
  target_user uuid;
begin
  target_event := case when tg_op = 'DELETE' then old.event_id else new.event_id end;
  target_user := case when tg_op = 'DELETE' then old.user_id else new.user_id end;
  select to_jsonb(r) into registration_row
  from public.event_registrations r
  where r.event_id = target_event and r.user_id = target_user;
  if registration_row is not null then
    perform public.capture_application_inbox('event_registrations', registration_row);
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
revoke all on function public.refresh_application_inbox_registration() from public, anon, authenticated;

do $$
declare
  table_name text;
  table_names text[] := array[
    'sponsor_applications',
    'campus_ambassador_applications',
    'contact_submissions',
    'support_requests',
    'opportunity_applications',
    'event_registrations',
    'application_inbox_direct_submissions'
  ];
  row_json jsonb;
begin
  foreach table_name in array table_names loop
    execute format('drop trigger if exists sync_application_inbox on public.%I', table_name);
    execute format(
      'create trigger sync_application_inbox after insert or update or delete on public.%I for each row execute function public.sync_application_inbox_source()',
      table_name
    );
    for row_json in execute format(
      'select to_jsonb(t) from public.%I t%s',
      table_name,
      case when table_name in ('sponsor_applications', 'campus_ambassador_applications') then ' where true' else '' end
    ) loop
      if table_name in ('sponsor_applications', 'campus_ambassador_applications')
        and (row_json ->> 'application_reference') is null then
        continue;
      end if;
      perform public.capture_application_inbox(table_name, row_json);
    end loop;
  end loop;
end
$$;

drop trigger if exists refresh_application_inbox_registration_answers on public.event_registration_answers;
create trigger refresh_application_inbox_registration_answers
  after insert or update or delete on public.event_registration_answers
  for each row execute function public.refresh_application_inbox_registration();
drop trigger if exists refresh_application_inbox_registration_documents on public.event_registration_documents;
create trigger refresh_application_inbox_registration_documents
  after insert or update or delete on public.event_registration_documents
  for each row execute function public.refresh_application_inbox_registration();

create or replace function public.update_application_inbox_timestamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.update_application_inbox_timestamp() from public, anon, authenticated;
drop trigger if exists update_application_inbox_timestamp on public.application_inbox;
create trigger update_application_inbox_timestamp
  before update on public.application_inbox
  for each row execute function public.update_application_inbox_timestamp();

create or replace function public.audit_application_inbox_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and (
    new.status is distinct from old.status
    or new.assigned_reviewer is distinct from old.assigned_reviewer
    or new.priority is distinct from old.priority
    or new.is_important is distinct from old.is_important
  ) then
    insert into public.admin_audit_logs (actor_id, action, entity, entity_id, details)
    values (
      auth.uid(),
      'application_inbox_updated',
      'application_inbox',
      new.id::text,
      jsonb_build_object(
        'status_changed', new.status is distinct from old.status,
        'reviewer_changed', new.assigned_reviewer is distinct from old.assigned_reviewer,
        'priority_changed', new.priority is distinct from old.priority,
        'important_changed', new.is_important is distinct from old.is_important
      )
    );
  end if;
  return new;
end;
$$;
revoke all on function public.audit_application_inbox_update() from public, anon, authenticated;
drop trigger if exists audit_application_inbox_update on public.application_inbox;
create trigger audit_application_inbox_update
  after update on public.application_inbox
  for each row execute function public.audit_application_inbox_update();

create or replace function public.audit_application_inbox_communication()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    insert into public.admin_audit_logs (actor_id, action, entity, entity_id, details)
    values (
      auth.uid(),
      'application_inbox_communication',
      'application_inbox',
      new.application_id::text,
      jsonb_build_object('communication_type', new.communication_type, 'direction', new.direction, 'delivery_status', new.delivery_status)
    );
  end if;
  return new;
end;
$$;
revoke all on function public.audit_application_inbox_communication() from public, anon, authenticated;
create trigger audit_application_inbox_communication
  after insert on public.application_inbox_communications
  for each row execute function public.audit_application_inbox_communication();
