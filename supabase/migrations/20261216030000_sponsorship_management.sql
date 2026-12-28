alter table public.sponsor_applications
  add column if not exists application_reference text,
  add column if not exists designation text not null default '',
  add column if not exists phone text not null default '',
  add column if not exists industry text not null default '',
  add column if not exists sponsorship_type text,
  add column if not exists interested_program text not null default '',
  add column if not exists sponsorship_budget text not null default '',
  add column if not exists partnership_proposal text not null default '',
  add column if not exists additional_message text not null default '',
  add column if not exists attachment_path text,
  add column if not exists assigned_reviewer uuid references auth.users (id) on delete set null;

alter table public.sponsor_applications
  alter column application_reference set default (
    'SP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))
  );
update public.sponsor_applications
set application_reference = 'SP-' || upper(substr(replace(id::text, '-', ''), 1, 12))
where application_reference is null;
alter table public.sponsor_applications
  alter column application_reference set not null;
create unique index if not exists sponsor_applications_reference_uidx
  on public.sponsor_applications (application_reference);

alter table public.sponsor_applications
  drop constraint if exists sponsor_applications_status_check;
update public.sponsor_applications
set status = case status
  when 'pending' then 'new'
  when 'shortlisted' then 'shortlisted'
  when 'approved' then 'approved'
  when 'rejected' then 'rejected'
  else 'new'
end;
alter table public.sponsor_applications
  add constraint sponsor_applications_status_check
  check (status in ('new','under_review','shortlisted','contacted','negotiating','approved','rejected','closed'));

alter table public.sponsor_applications
  add constraint sponsor_applications_type_check
  check (
    sponsorship_type is null or sponsorship_type in (
      'Event Sponsor','Title Sponsor','Gold Sponsor','Silver Sponsor',
      'Technology Partner','Gaming Partner','Community Partner',
      'Education Partner','Media Partner','Strategic Partner','In-kind Sponsor'
    )
  ),
  add constraint sponsor_applications_reference_format_check
  check (application_reference ~ '^SP-[A-F0-9]{12}$'),
  add constraint sponsor_applications_attachment_path_check
  check (
    attachment_path is null
    or (char_length(attachment_path) <= 300 and attachment_path ~ '^sponsor-applications/[0-9a-f-]{36}/[a-f0-9-]{36}\.(pdf|jpg|jpeg|png|webp)$')
  ),
  add constraint sponsor_applications_attachment_owner_check
  check (
    attachment_path is null
    or attachment_path like 'sponsor-applications/' || id::text || '/%'
  );

create index if not exists sponsor_applications_industry_idx
  on public.sponsor_applications (industry, created_at desc);
create index if not exists sponsor_applications_type_idx
  on public.sponsor_applications (sponsorship_type, created_at desc);
create index if not exists sponsor_applications_reviewer_idx
  on public.sponsor_applications (assigned_reviewer, created_at desc);

create table if not exists public.sponsor_application_communications (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.sponsor_applications (id) on delete cascade,
  actor_id uuid not null references auth.users (id) on delete restrict,
  communication_type text not null check (communication_type in ('status_update','email','call','meeting','internal_note')),
  direction text not null default 'internal' check (direction in ('inbound','outbound','internal')),
  subject text not null default '' check (char_length(subject) <= 240),
  body text not null check (char_length(btrim(body)) between 1 and 10000),
  delivery_status text not null default 'not_applicable' check (delivery_status in ('not_applicable','sent','not_configured','failed')),
  created_at timestamptz not null default now()
);
create index if not exists sponsor_application_communications_timeline_idx
  on public.sponsor_application_communications (application_id, created_at desc);

alter table public.sponsor_application_communications enable row level security;
revoke all on public.sponsor_application_communications from anon, authenticated;
grant select, insert on public.sponsor_application_communications to authenticated;

drop policy if exists "Applicants submit sponsor applications" on public.sponsor_applications;
create policy "Visitors submit sponsorship applications"
  on public.sponsor_applications for insert to anon, authenticated
  with check (
    status = 'new'
    and admin_notes = ''
    and reviewed_by is null
    and reviewed_at is null
    and assigned_reviewer is null
    and (
      attachment_path is null
      or attachment_path like 'sponsor-applications/' || id::text || '/%'
    )
  );
create policy "Super admins view sponsorship communications"
  on public.sponsor_application_communications for select to authenticated
  using (public.is_super_admin() and public.is_active_account());
create policy "Super admins record sponsorship communications"
  on public.sponsor_application_communications for insert to authenticated
  with check (
    public.is_super_admin()
    and public.is_active_account()
    and actor_id = auth.uid()
  );

revoke all on public.sponsor_applications from anon, authenticated;
grant select, update on public.sponsor_applications to authenticated;
grant insert (
  id, application_reference, organization_name, contact_name, designation, email,
  phone, website_url, industry, sponsorship_type, interested_program,
  sponsorship_budget, partnership_proposal, additional_message, message,
  attachment_path, status, admin_notes
) on public.sponsor_applications to anon, authenticated;
grant update (
  status, admin_notes, assigned_reviewer, reviewed_by, reviewed_at
) on public.sponsor_applications to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'eventify-sponsorship-private',
  'eventify-sponsorship-private',
  false,
  10485760,
  array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public uploads sponsorship proposals" on storage.objects;
create policy "Public uploads sponsorship proposals"
  on storage.objects for insert to anon, authenticated
  with check (
    bucket_id = 'eventify-sponsorship-private'
    and (storage.foldername(name))[1] = 'sponsor-applications'
  );
drop policy if exists "Super admins read sponsorship proposals" on storage.objects;
create policy "Super admins read sponsorship proposals"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'eventify-sponsorship-private'
    and public.is_super_admin()
    and public.is_active_account()
  );
drop policy if exists "Super admins remove sponsorship proposals" on storage.objects;
create policy "Super admins remove sponsorship proposals"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'eventify-sponsorship-private'
    and public.is_super_admin()
    and public.is_active_account()
  );
create or replace function public.sponsorship_attachment_is_unclaimed(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select object_name ~ '^sponsor-applications/[0-9a-f-]{36}/[a-f0-9-]{36}\.(pdf|jpg|jpeg|png|webp)$'
    and not exists (
      select 1 from public.sponsor_applications
      where attachment_path = object_name
    );
$$;
revoke all on function public.sponsorship_attachment_is_unclaimed(text) from public;
grant execute on function public.sponsorship_attachment_is_unclaimed(text) to anon, authenticated;

drop policy if exists "Remove unclaimed sponsorship proposal uploads" on storage.objects;
create policy "Remove unclaimed sponsorship proposal uploads"
  on storage.objects for delete to anon, authenticated
  using (
    bucket_id = 'eventify-sponsorship-private'
    and public.sponsorship_attachment_is_unclaimed(name)
  );

create or replace function public.audit_sponsorship_communication()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.admin_audit_logs (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    'sponsorship_communication',
    'sponsor_application',
    new.application_id::text,
    jsonb_build_object('communication_type', new.communication_type, 'direction', new.direction)
  );
  return new;
end;
$$;
revoke all on function public.audit_sponsorship_communication() from public, anon, authenticated;
drop trigger if exists audit_sponsorship_communication on public.sponsor_application_communications;
create trigger audit_sponsorship_communication
  after insert on public.sponsor_application_communications
  for each row execute function public.audit_sponsorship_communication();
