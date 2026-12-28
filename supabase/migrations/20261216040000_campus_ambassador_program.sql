alter table public.campus_ambassador_applications
  add column if not exists application_reference text,
  add column if not exists department text not null default '',
  add column if not exists study_level text not null default '',
  add column if not exists district text not null default '',
  add column if not exists city text not null default '',
  add column if not exists facebook_url text not null default '',
  add column if not exists linkedin_url text not null default '',
  add column if not exists skills text[] not null default '{}',
  add column if not exists areas_of_interest text[] not null default '{}',
  add column if not exists expected_contribution text not null default '',
  add column if not exists availability text not null default '',
  add column if not exists cv_path text,
  add column if not exists assigned_institution text not null default '',
  add column if not exists assigned_region text not null default '',
  add column if not exists assigned_reviewer uuid references auth.users (id) on delete set null;

alter table public.campus_ambassador_applications
  alter column application_reference set default (
    'CA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))
  );
update public.campus_ambassador_applications
set application_reference = 'CA-' || upper(substr(replace(id::text, '-', ''), 1, 12))
where application_reference is null;
alter table public.campus_ambassador_applications
  alter column application_reference set not null;

alter table public.campus_ambassador_applications
  drop constraint if exists campus_ambassador_applications_status_check;
update public.campus_ambassador_applications
set status = case status
  when 'pending' then 'Submitted'
  when 'shortlisted' then 'Shortlisted'
  when 'accepted' then 'Selected'
  when 'rejected' then 'Rejected'
  else 'Submitted'
end;
alter table public.campus_ambassador_applications
  add constraint campus_ambassador_applications_status_check
  check (status in ('Submitted','Under Review','Shortlisted','Interview','Selected','Rejected','Withdrawn')),
  add constraint campus_ambassador_applications_reference_format_check
  check (application_reference ~ '^CA-[A-F0-9]{12}$'),
  add constraint campus_ambassador_applications_skills_check
  check (cardinality(skills) <= 20 and cardinality(areas_of_interest) <= 20),
  add constraint campus_ambassador_applications_assignment_length_check
  check (char_length(assigned_institution) <= 180 and char_length(assigned_region) <= 120),
  add constraint campus_ambassador_applications_cv_path_check
  check (
    cv_path is null
    or (char_length(cv_path) <= 300 and cv_path ~ '^campus-ambassador-applications/[0-9a-f-]{36}/[a-f0-9-]{36}\.(pdf|doc|docx)$')
  ),
  add constraint campus_ambassador_applications_cv_owner_check
  check (cv_path is null or cv_path like 'campus-ambassador-applications/' || id::text || '/%');

create unique index if not exists campus_ambassador_applications_reference_uidx
  on public.campus_ambassador_applications (application_reference);
create index if not exists campus_ambassador_applications_district_idx
  on public.campus_ambassador_applications (district, created_at desc);
create index if not exists campus_ambassador_applications_institution_idx
  on public.campus_ambassador_applications (institution, created_at desc);
create index if not exists campus_ambassador_applications_reviewer_idx
  on public.campus_ambassador_applications (assigned_reviewer, created_at desc);

alter table public.campus_ambassadors
  add column if not exists application_id uuid references public.campus_ambassador_applications (id) on delete set null,
  add column if not exists district text not null default '',
  add column if not exists city text not null default '',
  add column if not exists assigned_region text not null default '';
alter table public.campus_ambassadors
  drop constraint if exists campus_ambassadors_status_check;
alter table public.campus_ambassadors
  add constraint campus_ambassadors_status_check
  check (status in ('active','suspended','paused','alumni'));
create unique index if not exists campus_ambassadors_application_uidx
  on public.campus_ambassadors (application_id) where application_id is not null;

create table if not exists public.campus_ambassador_access (
  ambassador_id uuid primary key references public.campus_ambassadors (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  email text not null check (char_length(email) <= 320),
  created_at timestamptz not null default now()
);
create unique index if not exists campus_ambassador_access_email_uidx
  on public.campus_ambassador_access (lower(email));

insert into public.campus_ambassadors (
  application_id, user_id, full_name, institution, district, city, assigned_region,
  biography, status, is_published
)
select
  application.id,
  application.applicant_id,
  application.full_name,
  coalesce(nullif(application.assigned_institution, ''), application.institution),
  application.district,
  application.city,
  application.assigned_region,
  '',
  'active',
  false
from public.campus_ambassador_applications application
where application.status = 'Selected'
on conflict (application_id) where application_id is not null do nothing;

insert into public.campus_ambassador_access (ambassador_id, user_id, email)
select ambassador.id, application.applicant_id, application.email
from public.campus_ambassadors ambassador
join public.campus_ambassador_applications application on application.id = ambassador.application_id
where application.status = 'Selected'
on conflict (ambassador_id) do update set
  user_id = excluded.user_id,
  email = excluded.email;

create table if not exists public.campus_ambassador_application_history (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.campus_ambassador_applications (id) on delete cascade,
  actor_id uuid not null references auth.users (id) on delete restrict,
  action text not null check (action in ('status_changed','review_updated','institution_assigned','region_assigned')),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create table if not exists public.campus_ambassador_communications (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.campus_ambassador_applications (id) on delete cascade,
  actor_id uuid not null references auth.users (id) on delete restrict,
  communication_type text not null check (communication_type in ('status_update','email','call','meeting','internal_note')),
  subject text not null default '' check (char_length(subject) <= 240),
  body text not null check (char_length(btrim(body)) between 1 and 10000),
  delivery_status text not null default 'not_applicable' check (delivery_status in ('not_applicable','sent','not_configured','failed')),
  created_at timestamptz not null default now()
);

create table if not exists public.campus_ambassador_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 2 and 180),
  body text not null check (char_length(btrim(body)) between 2 and 10000),
  is_published boolean not null default false,
  published_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.campus_ambassador_tasks (
  id uuid primary key default gen_random_uuid(),
  ambassador_id uuid not null references public.campus_ambassadors (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 180),
  description text not null default '' check (char_length(description) <= 5000),
  due_date date,
  status text not null default 'To Do' check (status in ('To Do','In Progress','Completed')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.campus_ambassador_activities (
  id uuid primary key default gen_random_uuid(),
  ambassador_id uuid not null references public.campus_ambassadors (id) on delete cascade,
  actor_id uuid not null references auth.users (id) on delete restrict,
  activity_type text not null check (activity_type in ('outreach','event','community','task','other')),
  title text not null check (char_length(btrim(title)) between 2 and 180),
  details text not null default '' check (char_length(details) <= 5000),
  activity_date date not null default current_date,
  recorded_by_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.campus_ambassador_achievements (
  id uuid primary key default gen_random_uuid(),
  ambassador_id uuid not null references public.campus_ambassadors (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 180),
  description text not null default '' check (char_length(description) <= 3000),
  awarded_at date not null default current_date,
  awarded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists campus_ambassador_tasks_member_idx
  on public.campus_ambassador_tasks (ambassador_id, status, due_date);
create index if not exists campus_ambassador_activities_member_idx
  on public.campus_ambassador_activities (ambassador_id, activity_date desc);
create index if not exists campus_ambassador_achievements_member_idx
  on public.campus_ambassador_achievements (ambassador_id, awarded_at desc);
create index if not exists campus_ambassador_announcements_published_idx
  on public.campus_ambassador_announcements (published_at desc) where is_published;

alter table public.campus_ambassador_application_history enable row level security;
alter table public.campus_ambassador_communications enable row level security;
alter table public.campus_ambassador_access enable row level security;
alter table public.campus_ambassador_announcements enable row level security;
alter table public.campus_ambassador_tasks enable row level security;
alter table public.campus_ambassador_activities enable row level security;
alter table public.campus_ambassador_achievements enable row level security;

revoke all on public.campus_ambassador_application_history, public.campus_ambassador_communications, public.campus_ambassador_access, public.campus_ambassador_announcements,
  public.campus_ambassador_tasks, public.campus_ambassador_activities, public.campus_ambassador_achievements
  from anon, authenticated;
grant select, insert on public.campus_ambassador_application_history to authenticated;
grant select, insert on public.campus_ambassador_communications to authenticated;
grant select on public.campus_ambassador_access to authenticated;
grant select, insert, update, delete on public.campus_ambassador_announcements to authenticated;
grant select, insert, update, delete on public.campus_ambassador_tasks to authenticated;
grant select, insert on public.campus_ambassador_activities to authenticated;
grant select, insert, update, delete on public.campus_ambassador_achievements to authenticated;
revoke update on public.campus_ambassador_tasks from authenticated;
grant update (status) on public.campus_ambassador_tasks to authenticated;

drop policy if exists "Applicants submit ambassador applications" on public.campus_ambassador_applications;
create policy "Visitors submit campus ambassador applications"
  on public.campus_ambassador_applications for insert to anon, authenticated
  with check (
    status = 'Submitted'
    and admin_notes = ''
    and reviewed_by is null
    and reviewed_at is null
    and assigned_reviewer is null
    and assigned_institution = ''
    and assigned_region = ''
    and char_length(btrim(phone)) >= 7
    and char_length(btrim(department)) between 2 and 160
    and char_length(btrim(study_level)) between 2 and 80
    and char_length(btrim(district)) between 2 and 100
    and char_length(btrim(city)) between 2 and 100
    and (facebook_url = '' or facebook_url ~* '^https?://')
    and (linkedin_url = '' or linkedin_url ~* '^https?://')
    and char_length(btrim(expected_contribution)) between 10 and 3000
    and char_length(btrim(availability)) between 2 and 120
    and (applicant_id is null or applicant_id = auth.uid())
    and application_reference ~ '^CA-[A-F0-9]{12}$'
    and (cv_path is null or cv_path like 'campus-ambassador-applications/' || id::text || '/%')
  );

drop policy if exists "Selected ambassadors view their profile" on public.campus_ambassadors;
create policy "Selected ambassadors view their profile"
  on public.campus_ambassadors for select to authenticated
  using (exists (
    select 1 from public.campus_ambassador_access access_row
    where access_row.ambassador_id = id
      and status = 'active'
      and (access_row.user_id = auth.uid() or lower(access_row.email) = lower(auth.jwt() ->> 'email'))
  ));
create policy "Super admins manage campus ambassador access mappings"
  on public.campus_ambassador_access for all to authenticated
  using (public.is_super_admin() and public.is_active_account())
  with check (public.is_super_admin() and public.is_active_account());
create policy "Ambassadors read their own access mapping"
  on public.campus_ambassador_access for select to authenticated
  using (user_id = auth.uid() or lower(email) = lower(auth.jwt() ->> 'email'));

create policy "Super admins manage campus ambassador application history"
  on public.campus_ambassador_application_history for all to authenticated
  using (public.is_super_admin() and public.is_active_account())
  with check (public.is_super_admin() and public.is_active_account());
create policy "Super admins manage campus ambassador communications"
  on public.campus_ambassador_communications for all to authenticated
  using (public.is_super_admin() and public.is_active_account())
  with check (public.is_super_admin() and public.is_active_account());
create policy "Super admins manage campus ambassador announcements"
  on public.campus_ambassador_announcements for all to authenticated
  using (public.is_super_admin() and public.is_active_account())
  with check (public.is_super_admin() and public.is_active_account());
create policy "Ambassadors read published program announcements"
  on public.campus_ambassador_announcements for select to authenticated
  using (
    is_published
    and exists (
      select 1 from public.campus_ambassadors ambassador
      join public.campus_ambassador_access access_row on access_row.ambassador_id = ambassador.id
      where ambassador.status = 'active'
        and (access_row.user_id = auth.uid() or lower(access_row.email) = lower(auth.jwt() ->> 'email'))
    )
  );
create policy "Super admins manage campus ambassador tasks"
  on public.campus_ambassador_tasks for all to authenticated
  using (public.is_super_admin() and public.is_active_account())
  with check (public.is_super_admin() and public.is_active_account());
create policy "Ambassadors view assigned tasks"
  on public.campus_ambassador_tasks for select to authenticated
  using (exists (
    select 1 from public.campus_ambassadors ambassador
    join public.campus_ambassador_access access_row on access_row.ambassador_id = ambassador.id
    where ambassador.id = campus_ambassador_tasks.ambassador_id and ambassador.status = 'active'
      and (access_row.user_id = auth.uid() or lower(access_row.email) = lower(auth.jwt() ->> 'email'))
  ));
create policy "Ambassadors update assigned task status"
  on public.campus_ambassador_tasks for update to authenticated
  using (exists (
    select 1 from public.campus_ambassadors ambassador
    join public.campus_ambassador_access access_row on access_row.ambassador_id = ambassador.id
    where ambassador.id = campus_ambassador_tasks.ambassador_id and ambassador.status = 'active'
      and (access_row.user_id = auth.uid() or lower(access_row.email) = lower(auth.jwt() ->> 'email'))
  ))
  with check (exists (
    select 1 from public.campus_ambassadors ambassador
    join public.campus_ambassador_access access_row on access_row.ambassador_id = ambassador.id
    where ambassador.id = campus_ambassador_tasks.ambassador_id and ambassador.status = 'active'
      and (access_row.user_id = auth.uid() or lower(access_row.email) = lower(auth.jwt() ->> 'email'))
  ));
create policy "Super admins manage campus ambassador activities"
  on public.campus_ambassador_activities for all to authenticated
  using (public.is_super_admin() and public.is_active_account())
  with check (public.is_super_admin() and public.is_active_account());
create policy "Ambassadors view and record their own activities"
  on public.campus_ambassador_activities for select to authenticated
  using (exists (
    select 1 from public.campus_ambassadors ambassador
    join public.campus_ambassador_access access_row on access_row.ambassador_id = ambassador.id
    where ambassador.id = campus_ambassador_activities.ambassador_id and ambassador.status = 'active'
      and (access_row.user_id = auth.uid() or lower(access_row.email) = lower(auth.jwt() ->> 'email'))
  ));
create policy "Ambassadors record their own activities"
  on public.campus_ambassador_activities for insert to authenticated
  with check (
    actor_id = auth.uid() and not recorded_by_admin and exists (
      select 1 from public.campus_ambassadors ambassador
      join public.campus_ambassador_access access_row on access_row.ambassador_id = ambassador.id
      where ambassador.id = campus_ambassador_activities.ambassador_id and ambassador.status = 'active'
        and (access_row.user_id = auth.uid() or lower(access_row.email) = lower(auth.jwt() ->> 'email'))
    )
  );
create policy "Super admins manage campus ambassador achievements"
  on public.campus_ambassador_achievements for all to authenticated
  using (public.is_super_admin() and public.is_active_account())
  with check (public.is_super_admin() and public.is_active_account());
create policy "Ambassadors view their achievements"
  on public.campus_ambassador_achievements for select to authenticated
  using (exists (
    select 1 from public.campus_ambassadors ambassador
    join public.campus_ambassador_access access_row on access_row.ambassador_id = ambassador.id
    where ambassador.id = campus_ambassador_achievements.ambassador_id and ambassador.status = 'active'
      and (access_row.user_id = auth.uid() or lower(access_row.email) = lower(auth.jwt() ->> 'email'))
  ));

alter table public.campus_ambassador_applications
  drop constraint if exists campus_ambassador_applications_status_check;
alter table public.campus_ambassador_applications
  add constraint campus_ambassador_applications_status_check
  check (status in ('Submitted','Under Review','Shortlisted','Interview','Selected','Rejected','Withdrawn'));
revoke all on public.campus_ambassador_applications from anon, authenticated;
grant select on public.campus_ambassador_applications to authenticated;
grant insert (
  id, application_reference, applicant_id, full_name, email, institution, phone, motivation, experience,
  department, study_level, district, city, facebook_url, linkedin_url, skills, areas_of_interest,
  expected_contribution, availability, cv_path, status
) on public.campus_ambassador_applications to anon, authenticated;
grant update (assigned_institution, assigned_region) on public.campus_ambassador_applications to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'eventify-campus-ambassador-private',
  'eventify-campus-ambassador-private',
  false,
  8388608,
  array['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document']
)
on conflict (id) do update
set public = false, file_size_limit = 8388608, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public uploads campus ambassador CVs" on storage.objects;
create policy "Public uploads campus ambassador CVs"
  on storage.objects for insert to anon, authenticated
  with check (
    bucket_id = 'eventify-campus-ambassador-private'
    and name ~ '^campus-ambassador-applications/[0-9a-f-]{36}/[a-f0-9-]{36}\.(pdf|doc|docx)$'
  );
drop policy if exists "Super admins read campus ambassador CVs" on storage.objects;
create policy "Super admins read campus ambassador CVs"
  on storage.objects for select to authenticated
  using (bucket_id = 'eventify-campus-ambassador-private' and public.is_super_admin() and public.is_active_account());
create or replace function public.campus_ambassador_cv_is_unclaimed(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select object_name ~ '^campus-ambassador-applications/[0-9a-f-]{36}/[a-f0-9-]{36}\.(pdf|doc|docx)$'
    and not exists (
      select 1 from public.campus_ambassador_applications where cv_path = object_name
    );
$$;
revoke all on function public.campus_ambassador_cv_is_unclaimed(text) from public;
grant execute on function public.campus_ambassador_cv_is_unclaimed(text) to anon, authenticated;
drop policy if exists "Remove unclaimed campus ambassador CVs" on storage.objects;
create policy "Remove unclaimed campus ambassador CVs"
  on storage.objects for delete to anon, authenticated
  using (
    bucket_id = 'eventify-campus-ambassador-private'
    and public.campus_ambassador_cv_is_unclaimed(name)
  );

create or replace function public.review_campus_ambassador_application(
  target_application_id uuid,
  next_status text,
  next_admin_notes text,
  next_assigned_reviewer uuid,
  next_assigned_institution text,
  next_assigned_region text
)
returns public.campus_ambassador_applications
language plpgsql
security definer
set search_path = ''
as $$
declare
  application_row public.campus_ambassador_applications%rowtype;
  ambassador_row public.campus_ambassadors%rowtype;
  previous_status text;
  previous_admin_notes text;
  previous_assigned_institution text;
  previous_assigned_region text;
begin
  if auth.uid() is null or not public.is_super_admin() or not public.is_active_account() then
    raise exception using errcode = '42501', message = 'Active Super Admin access is required.';
  end if;
  if next_status not in ('Submitted','Under Review','Shortlisted','Interview','Selected','Rejected','Withdrawn')
    or char_length(next_admin_notes) > 5000
    or char_length(next_assigned_institution) > 180
    or char_length(next_assigned_region) > 120 then
    raise exception using errcode = '22023', message = 'The application review details are invalid.';
  end if;
  if next_assigned_reviewer is not null and not exists (
    select 1 from public.user_roles role_row
    join public.profiles profile_row on profile_row.id = role_row.user_id
    where role_row.user_id = next_assigned_reviewer
      and role_row.role in ('admin','super_admin')
      and profile_row.account_status = 'active'
  ) then
    raise exception using errcode = '22023', message = 'Choose an administrator as reviewer.';
  end if;

  select * into application_row
  from public.campus_ambassador_applications
  where id = target_application_id
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Campus ambassador application not found.';
  end if;
  previous_status := application_row.status;
  previous_admin_notes := application_row.admin_notes;
  previous_assigned_institution := application_row.assigned_institution;
  previous_assigned_region := application_row.assigned_region;

  update public.campus_ambassador_applications
  set status = next_status,
      admin_notes = next_admin_notes,
      assigned_reviewer = next_assigned_reviewer,
      assigned_institution = next_assigned_institution,
      assigned_region = next_assigned_region,
      reviewed_by = auth.uid(),
      reviewed_at = now()
  where id = target_application_id
  returning * into application_row;

  if next_status = 'Selected' and previous_status is distinct from 'Selected' then
    insert into public.campus_ambassadors (
      application_id, user_id, full_name, institution, district, city, assigned_region,
      biography, status, is_published
    ) values (
      application_row.id, application_row.applicant_id, application_row.full_name,
      coalesce(nullif(next_assigned_institution, ''), application_row.institution), application_row.district,
      application_row.city, next_assigned_region, '', 'active', false
    )
    on conflict (application_id) where application_id is not null
    do update set
      user_id = excluded.user_id,
      institution = excluded.institution,
      district = excluded.district,
      city = excluded.city,
      assigned_region = excluded.assigned_region,
      status = 'active';
    select * into ambassador_row
    from public.campus_ambassadors
    where application_id = application_row.id;
    insert into public.campus_ambassador_access (ambassador_id, user_id, email)
    values (ambassador_row.id, application_row.applicant_id, application_row.email)
    on conflict (ambassador_id) do update set
      user_id = excluded.user_id,
      email = excluded.email;
  elsif previous_status = 'Selected' then
    update public.campus_ambassadors
    set status = 'suspended', is_published = false, updated_at = now()
    where application_id = target_application_id;
  end if;

  if previous_status is distinct from next_status then
    insert into public.campus_ambassador_application_history (application_id, actor_id, action, details)
    values (target_application_id, auth.uid(), 'status_changed', jsonb_build_object('from', previous_status, 'to', next_status));
  end if;
  if previous_assigned_institution is distinct from next_assigned_institution then
    insert into public.campus_ambassador_application_history (application_id, actor_id, action, details)
    values (target_application_id, auth.uid(), 'institution_assigned', jsonb_build_object('institution', next_assigned_institution));
  end if;
  if previous_assigned_region is distinct from next_assigned_region then
    insert into public.campus_ambassador_application_history (application_id, actor_id, action, details)
    values (target_application_id, auth.uid(), 'region_assigned', jsonb_build_object('region', next_assigned_region));
  end if;
  if previous_admin_notes is distinct from next_admin_notes then
    insert into public.campus_ambassador_application_history (application_id, actor_id, action, details)
    values (target_application_id, auth.uid(), 'review_updated', jsonb_build_object('notes_updated', true));
  end if;
  return application_row;
end;
$$;
revoke all on function public.review_campus_ambassador_application(uuid, text, text, uuid, text, text) from public, anon;
grant execute on function public.review_campus_ambassador_application(uuid, text, text, uuid, text, text) to authenticated;

create or replace function public.audit_campus_ambassador_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.admin_audit_logs (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'campus_ambassador_activity',
    'campus_ambassador',
    new.ambassador_id::text,
    jsonb_build_object('activity_type', new.activity_type, 'recorded_by_admin', new.recorded_by_admin)
  );
  return new;
end;
$$;
revoke all on function public.audit_campus_ambassador_activity() from public, anon, authenticated;
drop trigger if exists audit_campus_ambassador_activity on public.campus_ambassador_activities;
create trigger audit_campus_ambassador_activity
  after insert on public.campus_ambassador_activities
  for each row execute function public.audit_campus_ambassador_activity();