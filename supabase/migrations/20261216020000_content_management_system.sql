create table if not exists public.site_pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 100),
  title text not null check (char_length(btrim(title)) between 2 and 180),
  summary text not null default '' check (char_length(summary) <= 1000),
  body text not null default '' check (char_length(body) <= 20000),
  hero_image_url text check (hero_image_url is null or char_length(hero_image_url) <= 2048),
  seo_title text not null default '' check (char_length(seo_title) <= 180),
  meta_description text not null default '' check (char_length(meta_description) <= 320),
  social_image_url text check (social_image_url is null or char_length(social_image_url) <= 2048),
  is_published boolean not null default false,
  published_at timestamptz,
  position integer not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.website_settings (
  id text primary key default 'main' check (id = 'main'),
  seo_title text not null default '' check (char_length(seo_title) <= 180),
  meta_description text not null default '' check (char_length(meta_description) <= 320),
  social_image_url text not null default '' check (char_length(social_image_url) <= 2048),
  footer_text text not null default '' check (char_length(footer_text) <= 2000),
  cookie_notice text not null default '' check (char_length(cookie_notice) <= 2000),
  privacy_page_id uuid references public.site_pages (id) on delete set null,
  terms_page_id uuid references public.site_pages (id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.website_settings (id) values ('main') on conflict (id) do nothing;

create table if not exists public.homepage_sections (
  id uuid primary key default gen_random_uuid(),
  section_key text not null unique check (section_key ~ '^[a-z0-9_-]{2,60}$'),
  title text not null check (char_length(btrim(title)) between 2 and 180),
  description text not null default '' check (char_length(description) <= 3000),
  image_url text check (image_url is null or char_length(image_url) <= 2048),
  cta_label text not null default '' check (char_length(cta_label) <= 60),
  cta_href text not null default '' check (char_length(cta_href) <= 500),
  content jsonb not null default '{}'::jsonb check (jsonb_typeof(content) = 'object'),
  enabled boolean not null default true,
  is_published boolean not null default false,
  position integer not null default 0,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.organization_values (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 2 and 120),
  body text not null check (char_length(btrim(body)) between 2 and 1000),
  position integer not null default 0,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.leadership_profiles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  title text not null check (char_length(btrim(title)) between 2 and 120),
  biography text not null default '' check (char_length(biography) <= 3000),
  image_url text check (image_url is null or char_length(image_url) <= 2048),
  social_links jsonb not null default '{}'::jsonb check (jsonb_typeof(social_links) = 'object'),
  position integer not null default 0,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.organization_milestones (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 2 and 160),
  description text not null default '' check (char_length(description) <= 1500),
  occurred_on date,
  position integer not null default 0,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.opportunity_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 2 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  is_published boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.opportunities (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.opportunity_categories (id) on delete set null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 120),
  title text not null check (char_length(btrim(title)) between 4 and 180),
  summary text not null check (char_length(btrim(summary)) between 10 and 1200),
  description text not null default '' check (char_length(description) <= 20000),
  requirements text not null default '' check (char_length(requirements) <= 10000),
  application_url text check (application_url is null or char_length(application_url) <= 2048),
  location text not null default '' check (char_length(location) <= 180),
  opportunity_type text not null default 'other' check (opportunity_type in ('scholarship','internship','competition','mentorship','grant','volunteer','other')),
  deadline timestamptz,
  status text not null default 'draft' check (status in ('draft','published','closed')),
  is_published boolean not null default false,
  position integer not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.community_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 2 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  is_published boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.team_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 2 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  is_published boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.teams add column if not exists category_id uuid references public.team_categories (id) on delete set null;
alter table public.communities add column if not exists category_id uuid references public.community_categories (id) on delete set null;

create table if not exists public.sponsors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 160),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text not null default '' check (char_length(description) <= 3000),
  website_url text check (website_url is null or char_length(website_url) <= 2048),
  logo_url text check (logo_url is null or char_length(logo_url) <= 2048),
  partnership_details text not null default '' check (char_length(partnership_details) <= 5000),
  is_published boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sponsorship_packages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  description text not null default '' check (char_length(description) <= 3000),
  benefits text not null default '' check (char_length(benefits) <= 5000),
  amount numeric(12,2) check (amount is null or amount >= 0),
  currency text not null default 'BDT' check (currency ~ '^[A-Z]{3}$'),
  is_published boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sponsor_applications (
  id uuid primary key default gen_random_uuid(),
  organization_name text not null check (char_length(btrim(organization_name)) between 2 and 160),
  contact_name text not null check (char_length(btrim(contact_name)) between 2 and 120),
  email text not null check (char_length(email) <= 320),
  website_url text not null default '' check (char_length(website_url) <= 2048),
  message text not null check (char_length(btrim(message)) between 10 and 5000),
  status text not null default 'pending' check (status in ('pending','shortlisted','approved','rejected')),
  admin_notes text not null default '' check (char_length(admin_notes) <= 5000),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.campus_ambassador_applications (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid references auth.users (id) on delete set null,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  email text not null check (char_length(email) <= 320),
  institution text not null check (char_length(btrim(institution)) between 2 and 180),
  phone text not null default '' check (char_length(phone) <= 40),
  motivation text not null check (char_length(btrim(motivation)) between 10 and 5000),
  experience text not null default '' check (char_length(experience) <= 5000),
  status text not null default 'pending' check (status in ('pending','shortlisted','accepted','rejected')),
  admin_notes text not null default '' check (char_length(admin_notes) <= 5000),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.campus_ambassadors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  institution text not null check (char_length(btrim(institution)) between 2 and 180),
  biography text not null default '' check (char_length(biography) <= 3000),
  image_url text check (image_url is null or char_length(image_url) <= 2048),
  status text not null default 'active' check (status in ('active','paused','alumni')),
  is_published boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.contact_submissions (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid references auth.users (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  email text not null check (char_length(email) <= 320),
  subject text not null check (char_length(btrim(subject)) between 2 and 180),
  message text not null check (char_length(btrim(message)) between 10 and 10000),
  status text not null default 'new' check (status in ('new','in_progress','replied','closed')),
  admin_reply text not null default '' check (char_length(admin_reply) <= 10000),
  replied_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.support_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid references auth.users (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  email text not null check (char_length(email) <= 320),
  subject text not null check (char_length(btrim(subject)) between 2 and 180),
  message text not null check (char_length(btrim(message)) between 10 and 10000),
  status text not null default 'open' check (status in ('open','in_progress','resolved','closed')),
  admin_reply text not null default '' check (char_length(admin_reply) <= 10000),
  replied_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.event_sponsors (
  event_id uuid not null references public.events (id) on delete cascade,
  sponsor_id uuid not null references public.sponsors (id) on delete cascade,
  sponsorship_tier text not null default '' check (char_length(sponsorship_tier) <= 100),
  position integer not null default 0,
  primary key (event_id, sponsor_id)
);

create table if not exists public.event_results (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  participant_name text not null check (char_length(btrim(participant_name)) between 2 and 160),
  placement text not null default '' check (char_length(placement) <= 80),
  achievement text not null default '' check (char_length(achievement) <= 1000),
  is_published boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.event_categories add column if not exists is_published boolean not null default true;
alter table public.event_categories add column if not exists position integer not null default 0;

create table if not exists public.event_registration_fields (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  field_key text not null check (field_key ~ '^[a-z][a-z0-9_]{1,60}$'),
  label text not null check (char_length(btrim(label)) between 2 and 180),
  field_type text not null default 'short_text' check (field_type in ('short_text','paragraph','select')),
  is_required boolean not null default false,
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) <= 50),
  is_published boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (event_id, field_key),
  check (field_type = 'select' or options = '[]'::jsonb)
);

create table if not exists public.event_registration_answers (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null,
  user_id uuid not null,
  field_id uuid not null references public.event_registration_fields (id) on delete cascade,
  answer text not null check (char_length(answer) <= 5000),
  created_at timestamptz not null default now(),
  unique (event_id, user_id, field_id),
  foreign key (event_id, user_id) references public.event_registrations (event_id, user_id) on delete cascade
);

create index if not exists site_pages_public_idx on public.site_pages (slug, position) where is_published;
create index if not exists homepage_sections_public_idx on public.homepage_sections (position) where is_published and enabled;
create index if not exists opportunities_public_idx on public.opportunities (deadline desc) where is_published and status = 'published';
create index if not exists cms_application_queue_idx on public.sponsor_applications (status, created_at desc);
create index if not exists cms_ambassador_application_queue_idx on public.campus_ambassador_applications (status, created_at desc);
create index if not exists cms_contact_queue_idx on public.contact_submissions (status, created_at desc);
create index if not exists cms_support_queue_idx on public.support_requests (status, created_at desc);
create index if not exists event_registration_fields_public_idx on public.event_registration_fields (event_id, position) where is_published;

alter table public.site_pages enable row level security;
alter table public.website_settings enable row level security;
alter table public.homepage_sections enable row level security;
alter table public.organization_values enable row level security;
alter table public.leadership_profiles enable row level security;
alter table public.organization_milestones enable row level security;
alter table public.opportunity_categories enable row level security;
alter table public.opportunities enable row level security;
alter table public.community_categories enable row level security;
alter table public.team_categories enable row level security;
alter table public.sponsors enable row level security;
alter table public.sponsorship_packages enable row level security;
alter table public.sponsor_applications enable row level security;
alter table public.campus_ambassador_applications enable row level security;
alter table public.campus_ambassadors enable row level security;
alter table public.contact_submissions enable row level security;
alter table public.support_requests enable row level security;
alter table public.event_sponsors enable row level security;
alter table public.event_results enable row level security;
alter table public.event_registration_fields enable row level security;
alter table public.event_registration_answers enable row level security;
alter table public.event_categories enable row level security;
alter table public.event_registrations enable row level security;

revoke all on public.site_pages, public.website_settings, public.homepage_sections, public.organization_values, public.leadership_profiles,
  public.organization_milestones, public.opportunity_categories, public.opportunities, public.community_categories,
  public.team_categories, public.sponsors, public.sponsorship_packages, public.sponsor_applications,
  public.campus_ambassador_applications, public.campus_ambassadors, public.contact_submissions,
  public.support_requests, public.event_sponsors, public.event_results, public.event_registration_fields,
  public.event_registration_answers from anon, authenticated;

grant select on public.site_pages, public.website_settings, public.homepage_sections, public.organization_values, public.leadership_profiles,
  public.organization_milestones, public.opportunity_categories, public.opportunities, public.community_categories,
  public.team_categories, public.sponsors, public.sponsorship_packages, public.campus_ambassadors,
  public.event_sponsors, public.event_results, public.event_registration_fields to anon, authenticated;
grant select, insert, update, delete on public.site_pages, public.website_settings, public.homepage_sections, public.organization_values,
  public.leadership_profiles, public.organization_milestones, public.opportunity_categories, public.opportunities,
  public.community_categories, public.team_categories, public.sponsors, public.sponsorship_packages,
  public.sponsor_applications, public.campus_ambassador_applications, public.campus_ambassadors,
  public.contact_submissions, public.support_requests, public.event_sponsors, public.event_results to authenticated;
grant select, insert, update, delete on public.event_registration_fields, public.event_categories, public.event_registrations to authenticated;
grant select on public.event_registration_answers to authenticated;
grant select on public.event_categories to anon;
grant insert (organization_name, contact_name, email, website_url, message) on public.sponsor_applications to anon, authenticated;
grant insert (applicant_id, full_name, email, institution, phone, motivation, experience) on public.campus_ambassador_applications to anon, authenticated;
grant insert (sender_id, name, email, subject, message) on public.contact_submissions to anon, authenticated;
grant insert (requester_id, name, email, subject, message) on public.support_requests to anon, authenticated;

do $$
declare
  table_name text;
  table_names text[] := array[
    'site_pages', 'website_settings', 'homepage_sections', 'organization_values', 'leadership_profiles',
    'organization_milestones', 'opportunity_categories', 'opportunities', 'community_categories',
    'team_categories', 'sponsors', 'sponsorship_packages', 'campus_ambassadors', 'event_sponsors', 'event_results',
    'event_categories'
  ];
begin
  foreach table_name in array table_names loop
    execute format('drop policy if exists "Public reads published %1$s" on public.%1$I', table_name);
    if table_name = 'website_settings' then
      execute 'create policy "Public reads published website_settings" on public.website_settings for select to anon, authenticated using (true)';
    elsif table_name in ('opportunity_categories', 'community_categories', 'team_categories') then
      execute format('create policy "Public reads published %1$s" on public.%1$I for select to anon, authenticated using (is_published)', table_name);
    elsif table_name = 'event_sponsors' then
      execute 'create policy "Public reads published event_sponsors" on public.event_sponsors for select to anon, authenticated using (exists (select 1 from public.events e where e.id = event_id and e.status in (''Published'', ''Ongoing'', ''Completed'')))';
    elsif table_name = 'event_results' then
      execute 'create policy "Public reads published event_results" on public.event_results for select to anon, authenticated using (is_published and exists (select 1 from public.events e where e.id = event_id and e.status in (''Published'', ''Ongoing'', ''Completed'')))';
    elsif table_name = 'campus_ambassadors' then
      execute 'create policy "Public reads published campus_ambassadors" on public.campus_ambassadors for select to anon, authenticated using (is_published and status = ''active'')';
    elsif table_name = 'homepage_sections' then
      execute 'create policy "Public reads published homepage_sections" on public.homepage_sections for select to anon, authenticated using (is_published and enabled)';
    else
      execute format('create policy "Public reads published %1$s" on public.%1$I for select to anon, authenticated using (is_published)', table_name);
    end if;
    execute format('drop policy if exists "Super admins manage %1$s" on public.%1$I', table_name);
    execute format('create policy "Super admins manage %1$s" on public.%1$I for all to authenticated using (public.is_super_admin() and public.is_active_account()) with check (public.is_super_admin() and public.is_active_account())', table_name);
  end loop;
end
$$;

create policy "Applicants submit sponsor applications"
  on public.sponsor_applications for insert to anon, authenticated
  with check (status = 'pending' and admin_notes = '' and reviewed_by is null and reviewed_at is null);
create policy "Applicants submit ambassador applications"
  on public.campus_ambassador_applications for insert to anon, authenticated
  with check (
    status = 'pending' and admin_notes = '' and reviewed_by is null and reviewed_at is null
    and (applicant_id is null or applicant_id = auth.uid())
  );
create policy "Visitors submit contact forms"
  on public.contact_submissions for insert to anon, authenticated
  with check (status = 'new' and admin_reply = '' and replied_at is null and (sender_id is null or sender_id = auth.uid()));
create policy "Visitors submit support requests"
  on public.support_requests for insert to anon, authenticated
  with check (status = 'open' and admin_reply = '' and replied_at is null and (requester_id is null or requester_id = auth.uid()));

drop policy if exists "Authenticated users can view event categories" on public.event_categories;

create policy "Super admins manage event registrations"
  on public.event_registrations for all to authenticated
  using (public.is_super_admin() and public.is_active_account())
  with check (public.is_super_admin() and public.is_active_account());

create policy "Public reads published registration fields"
  on public.event_registration_fields for select to anon, authenticated
  using (is_published and exists (
    select 1 from public.events e where e.id = event_id and e.status in ('Published','Ongoing')
  ));
create policy "Super admins manage event registration fields"
  on public.event_registration_fields for all to authenticated
  using (public.is_super_admin() and public.is_active_account())
  with check (public.is_super_admin() and public.is_active_account());

create policy "Participants and event managers view registration answers"
  on public.event_registration_answers for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_super_admin()
    or public.is_event_manager(event_id)
  );

create or replace function public.register_for_event_with_answers(target_event_id uuid, form_answers jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  field_row record;
  submitted_answer jsonb;
  answer_text text;
  answer_count integer;
  registration_result text;
begin
  if auth.uid() is null then
    raise exception using errcode = '28000', message = 'Authentication is required.';
  end if;
  if form_answers is null or jsonb_typeof(form_answers) is distinct from 'array'
    or jsonb_array_length(form_answers) > 40 then
    raise exception using errcode = '22023', message = 'Registration form answers are invalid.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(form_answers) answer
    where jsonb_typeof(answer) is distinct from 'object'
      or answer ->> 'field_id' is null
      or jsonb_typeof(answer -> 'answer') is distinct from 'string'
  ) then
    raise exception using errcode = '22023', message = 'Registration form answers are invalid.';
  end if;
  if (select count(*) from jsonb_array_elements(form_answers)) <>
    (select count(distinct answer ->> 'field_id') from jsonb_array_elements(form_answers) answer) then
    raise exception using errcode = '22023', message = 'A registration field was submitted more than once.';
  end if;

  registration_result := public.register_for_event(target_event_id);
  delete from public.event_registration_answers
  where event_id = target_event_id and user_id = auth.uid();

  for field_row in
    select id, field_type, is_required, options
    from public.event_registration_fields
    where event_id = target_event_id and is_published
    order by position, created_at
  loop
    select answer into submitted_answer
    from jsonb_array_elements(form_answers) answer
    where answer ->> 'field_id' = field_row.id::text;
    if not found then
      if field_row.is_required then
        raise exception using errcode = '22023', message = 'Complete all required registration fields.';
      end if;
      continue;
    end if;
    answer_text := submitted_answer ->> 'answer';
    if char_length(answer_text) > 5000 or (field_row.is_required and char_length(btrim(answer_text)) = 0) then
      raise exception using errcode = '22023', message = 'A registration answer is invalid.';
    end if;
    if field_row.field_type = 'select' and answer_text <> ''
      and not field_row.options @> jsonb_build_array(answer_text) then
      raise exception using errcode = '22023', message = 'Choose a valid registration option.';
    end if;
    insert into public.event_registration_answers (event_id, user_id, field_id, answer)
    values (target_event_id, auth.uid(), field_row.id, answer_text);
  end loop;

  select count(*) into answer_count from jsonb_array_elements(form_answers);
  if answer_count <> (
    select count(*) from public.event_registration_answers
    where event_id = target_event_id and user_id = auth.uid()
  ) then
    raise exception using errcode = '22023', message = 'A submitted registration field is unavailable.';
  end if;
  return registration_result;
end;
$$;
revoke all on function public.register_for_event_with_answers(uuid, jsonb) from public, anon;
grant execute on function public.register_for_event_with_answers(uuid, jsonb) to authenticated;

create policy "Super admins manage sponsor applications"
  on public.sponsor_applications for all to authenticated
  using (public.is_super_admin() and public.is_active_account())
  with check (public.is_super_admin() and public.is_active_account());
create policy "Super admins manage ambassador applications"
  on public.campus_ambassador_applications for all to authenticated
  using (public.is_super_admin() and public.is_active_account())
  with check (public.is_super_admin() and public.is_active_account());
create policy "Super admins manage contact submissions"
  on public.contact_submissions for all to authenticated
  using (public.is_super_admin() and public.is_active_account())
  with check (public.is_super_admin() and public.is_active_account());
create policy "Super admins manage support requests"
  on public.support_requests for all to authenticated
  using (public.is_super_admin() and public.is_active_account())
  with check (public.is_super_admin() and public.is_active_account());

create or replace function public.audit_cms_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_id text;
  change_action text;
begin
  if not public.is_super_admin() or not public.is_active_account() then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  change_action := lower(tg_table_name) || '_' || lower(tg_op);
  if tg_op = 'DELETE' then
    row_id := coalesce(to_jsonb(old)->>'id', concat_ws(':', to_jsonb(old)->>'event_id', to_jsonb(old)->>'user_id', to_jsonb(old)->>'sponsor_id'), 'composite');
  else
    row_id := coalesce(to_jsonb(new)->>'id', concat_ws(':', to_jsonb(new)->>'event_id', to_jsonb(new)->>'user_id', to_jsonb(new)->>'sponsor_id'), 'composite');
  end if;
  insert into public.admin_audit_logs (actor_id, action, entity, entity_id, details)
  values (auth.uid(), left(change_action, 100), tg_table_name, row_id, jsonb_build_object('operation', tg_op));
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.audit_cms_change() from public, anon, authenticated;

do $$
declare
  table_name text;
  table_names text[] := array[
    'site_pages', 'website_settings', 'homepage_sections', 'organization_values', 'leadership_profiles',
    'organization_milestones', 'opportunity_categories', 'opportunities', 'community_categories',
    'team_categories', 'sponsors', 'sponsorship_packages', 'sponsor_applications',
    'campus_ambassador_applications', 'campus_ambassadors', 'contact_submissions',
    'support_requests', 'event_sponsors', 'event_results', 'event_registration_fields', 'event_categories', 'event_registrations'
  ];
begin
  foreach table_name in array table_names loop
    execute format('drop trigger if exists audit_cms_change on public.%1$I', table_name);
    execute format('create trigger audit_cms_change after insert or update or delete on public.%1$I for each row execute function public.audit_cms_change()', table_name);
  end loop;
end
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('eventify-site-assets', 'eventify-site-assets', true, 10485760,
  array['image/jpeg','image/png','image/webp','image/x-icon','image/vnd.microsoft.icon'])
on conflict (id) do update set public = true, file_size_limit = 10485760, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public reads Eventify site assets" on storage.objects;
create policy "Public reads Eventify site assets" on storage.objects for select to anon, authenticated
  using (bucket_id = 'eventify-site-assets');
drop policy if exists "Super admins manage Eventify site assets" on storage.objects;
create policy "Super admins manage Eventify site assets" on storage.objects for all to authenticated
  using (bucket_id = 'eventify-site-assets' and public.is_super_admin() and public.is_active_account())
  with check (bucket_id = 'eventify-site-assets' and public.is_super_admin() and public.is_active_account());

create or replace function public.admin_cms_list(
  module_key text,
  search_text text default '',
  page_offset integer default 0,
  page_size integer default 25
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  table_name text;
  search_expression text;
  sort_column text;
  sort_direction text;
  result jsonb;
begin
  if not public.is_super_admin() or not public.is_active_account() then
    raise exception using errcode = '42501', message = 'Active Super Admin access is required.';
  end if;
  if page_offset < 0 or page_offset > 1000000 or page_size not between 1 and 100 then
    raise exception using errcode = '22023', message = 'Invalid page range.';
  end if;

  case module_key
    when 'homepage' then table_name := 'homepage_sections'; search_expression := 'concat_ws('' '', t.section_key, t.title, t.description)'; sort_column := 'position'; sort_direction := 'asc';
    when 'pages' then table_name := 'site_pages'; search_expression := 'concat_ws('' '', t.slug, t.title, t.summary, t.body)'; sort_column := 'updated_at'; sort_direction := 'desc';
    when 'website' then table_name := 'website_settings'; search_expression := 'concat_ws('' '', t.seo_title, t.meta_description)'; sort_column := 'updated_at'; sort_direction := 'desc';
    when 'values' then table_name := 'organization_values'; search_expression := 'concat_ws('' '', t.title, t.body)'; sort_column := 'position'; sort_direction := 'asc';
    when 'leadership' then table_name := 'leadership_profiles'; search_expression := 'concat_ws('' '', t.name, t.title, t.biography)'; sort_column := 'position'; sort_direction := 'asc';
    when 'milestones' then table_name := 'organization_milestones'; search_expression := 'concat_ws('' '', t.title, t.description)'; sort_column := 'position'; sort_direction := 'asc';
    when 'opportunities' then table_name := 'opportunities'; search_expression := 'concat_ws('' '', t.title, t.slug, t.summary, t.description, t.requirements)'; sort_column := 'created_at'; sort_direction := 'desc';
    when 'opportunity-categories' then table_name := 'opportunity_categories'; search_expression := 'concat_ws('' '', t.name, t.slug)'; sort_column := 'name'; sort_direction := 'asc';
    when 'community-categories' then table_name := 'community_categories'; search_expression := 'concat_ws('' '', t.name, t.slug)'; sort_column := 'name'; sort_direction := 'asc';
    when 'team-categories' then table_name := 'team_categories'; search_expression := 'concat_ws('' '', t.name, t.slug)'; sort_column := 'name'; sort_direction := 'asc';
    when 'sponsors' then table_name := 'sponsors'; search_expression := 'concat_ws('' '', t.name, t.slug, t.description, t.partnership_details)'; sort_column := 'position'; sort_direction := 'asc';
    when 'packages' then table_name := 'sponsorship_packages'; search_expression := 'concat_ws('' '', t.name, t.description, t.benefits)'; sort_column := 'position'; sort_direction := 'asc';
    when 'sponsor-applications' then table_name := 'sponsor_applications'; search_expression := 'concat_ws('' '', t.organization_name, t.contact_name, t.email, t.message)'; sort_column := 'created_at'; sort_direction := 'desc';
    when 'ambassador-applications' then table_name := 'campus_ambassador_applications'; search_expression := 'concat_ws('' '', t.full_name, t.email, t.institution, t.motivation)'; sort_column := 'created_at'; sort_direction := 'desc';
    when 'ambassadors' then table_name := 'campus_ambassadors'; search_expression := 'concat_ws('' '', t.full_name, t.institution, t.biography)'; sort_column := 'created_at'; sort_direction := 'desc';
    when 'contacts' then table_name := 'contact_submissions'; search_expression := 'concat_ws('' '', t.name, t.email, t.subject, t.message)'; sort_column := 'created_at'; sort_direction := 'desc';
    when 'support' then table_name := 'support_requests'; search_expression := 'concat_ws('' '', t.name, t.email, t.subject, t.message)'; sort_column := 'created_at'; sort_direction := 'desc';
    when 'event-results' then table_name := 'event_results'; search_expression := 'concat_ws('' '', t.participant_name, t.placement, t.achievement)'; sort_column := 'position'; sort_direction := 'asc';
    when 'event-categories' then table_name := 'event_categories'; search_expression := 'concat_ws('' '', t.name, t.slug, t.description)'; sort_column := 'position'; sort_direction := 'asc';
    when 'event-registration-fields' then table_name := 'event_registration_fields'; search_expression := 'concat_ws('' '', t.event_id::text, t.field_key, t.label)'; sort_column := 'position'; sort_direction := 'asc';
    when 'event-registrations' then table_name := 'event_registrations'; search_expression := 'concat_ws('' '', t.event_id::text, t.user_id::text, t.status)'; sort_column := 'created_at'; sort_direction := 'desc';
    when 'event-sponsors' then table_name := 'event_sponsors'; search_expression := 'concat_ws('' '', t.event_id::text, t.sponsor_id::text, t.sponsorship_tier)'; sort_column := 'position'; sort_direction := 'asc';
    else raise exception using errcode = '22023', message = 'Unknown CMS module.';
  end case;

  execute format(
    'select jsonb_build_object(
      ''items'', coalesce((
        select jsonb_agg(to_jsonb(page_rows))
        from (
          select t.* from public.%1$I t
          where ($1 = '''' or (%2$s) ilike ''%%'' || $1 || ''%%'')
          order by t.%3$I %4$s nulls last
          limit $2 offset $3
        ) page_rows
      ), ''[]''::jsonb),
      ''total'', (
        select count(*) from public.%1$I t
        where ($1 = '''' or (%2$s) ilike ''%%'' || $1 || ''%%'')
      )
    )',
    table_name, search_expression, sort_column, sort_direction
  ) into result using coalesce(btrim(search_text), ''), page_size, page_offset;
  return result;
end;
$$;

revoke all on function public.admin_cms_list(text, text, integer, integer) from public, anon;
grant execute on function public.admin_cms_list(text, text, integer, integer) to authenticated;
