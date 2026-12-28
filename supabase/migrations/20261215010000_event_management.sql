create table if not exists public.event_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 2 and 60),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text not null default '' check (char_length(description) <= 300),
  created_at timestamptz not null default now()
);

insert into public.event_categories (name, slug, description)
values
  ('Technology', 'technology', 'Hackathons, coding, and emerging technology.'),
  ('Business', 'business', 'Entrepreneurship, careers, and professional growth.'),
  ('Arts & Culture', 'arts-culture', 'Creative showcases, culture, and performance.'),
  ('Academic', 'academic', 'Learning, research, and academic competitions.'),
  ('Community', 'community', 'Campus life, volunteering, and social impact.'),
  ('Sports', 'sports', 'Sports, fitness, and friendly competition.'),
  ('Career', 'career', 'Networking, recruitment, and career development.'),
  ('Other', 'other', 'Student events of every other kind.')
on conflict (slug) do nothing;

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 120),
  title text not null check (char_length(btrim(title)) between 4 and 140),
  banner_image_url text check (banner_image_url is null or char_length(banner_image_url) <= 2048),
  description text not null check (char_length(btrim(description)) between 30 and 10000),
  category_id uuid not null references public.event_categories (id) on delete restrict,
  event_type text not null check (event_type in ('Online', 'Offline')),
  venue text check (venue is null or char_length(venue) <= 240),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  registration_deadline timestamptz not null,
  max_participants integer not null check (max_participants between 1 and 100000),
  registration_count integer not null default 0 check (registration_count >= 0),
  entry_fee numeric(10, 2) check (entry_fee is null or entry_fee >= 0),
  prize_information text not null default '' check (char_length(prize_information) <= 4000),
  rules text not null default '' check (char_length(rules) <= 6000),
  organizer_id uuid not null references auth.users (id) on delete restrict,
  contact_information text not null check (char_length(btrim(contact_information)) between 3 and 500),
  status text not null default 'Pending Approval'
    check (status in ('Draft', 'Pending Approval', 'Approved', 'Rejected', 'Published', 'Ongoing', 'Completed', 'Cancelled')),
  rejection_reason text check (rejection_reason is null or char_length(rejection_reason) <= 1000),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  published_at timestamptz,
  search_document tsvector generated always as (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(description, ''))
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (registration_deadline <= starts_at),
  check (max_participants >= registration_count),
  check (
    (event_type = 'Online' and venue is null)
    or (event_type = 'Offline' and venue is not null and char_length(btrim(venue)) > 0)
  )
);

create index if not exists events_discovery_idx
  on public.events (status, starts_at);
create index if not exists events_category_idx
  on public.events (category_id, starts_at);
create index if not exists events_organizer_idx
  on public.events (organizer_id, created_at desc);
create index if not exists events_search_idx
  on public.events using gin (search_document);

create table if not exists public.event_organizers (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  organizer_role text not null default 'owner' check (organizer_role in ('owner', 'manager')),
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index if not exists event_organizers_user_idx on public.event_organizers (user_id, event_id);

create table if not exists public.event_private_details (
  event_id uuid primary key references public.events (id) on delete cascade,
  online_meeting_url text check (online_meeting_url is null or char_length(online_meeting_url) <= 2048),
  updated_at timestamptz not null default now()
);

create table if not exists public.event_registrations (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index if not exists event_registrations_user_idx
  on public.event_registrations (user_id, created_at desc);

create table if not exists public.event_announcements (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  message text not null check (char_length(btrim(message)) between 5 and 3000),
  created_at timestamptz not null default now()
);

create index if not exists event_announcements_event_idx
  on public.event_announcements (event_id, created_at desc);

create table if not exists public.event_bookmarks (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index if not exists event_bookmarks_user_idx on public.event_bookmarks (user_id, created_at desc);

create or replace function public.is_event_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = auth.uid()
      and role = 'admin'
  );
$$;

create or replace function public.is_event_manager(target_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.event_organizers
    where event_id = target_event_id
      and user_id = auth.uid()
  );
$$;

create or replace function public.register_for_event(target_event_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_event public.events%rowtype;
begin
  if auth.uid() is null then
    raise exception using errcode = '28000', message = 'Authentication is required.';
  end if;

  select * into target_event
  from public.events
  where id = target_event_id
  for update;

  if not found or target_event.status not in ('Published', 'Ongoing') then
    raise exception using errcode = 'P0002', message = 'This event is not open for registration.';
  end if;
  if target_event.starts_at <= pg_catalog.now() then
    raise exception using errcode = '23514', message = 'Registration has closed because the event has started.';
  end if;
  if target_event.registration_deadline <= pg_catalog.now() then
    raise exception using errcode = '23514', message = 'The registration deadline has passed.';
  end if;
  if exists (
    select 1 from public.event_registrations
    where event_id = target_event_id and user_id = auth.uid() and status = 'confirmed'
  ) then
    raise exception using errcode = '23505', message = 'You are already registered for this event.';
  end if;
  if target_event.registration_count >= target_event.max_participants then
    raise exception using errcode = '23514', message = 'This event has reached its participant limit.';
  end if;

  insert into public.event_registrations (event_id, user_id, status)
  values (target_event_id, auth.uid(), 'confirmed')
  on conflict (event_id, user_id) do update
    set status = 'confirmed', updated_at = pg_catalog.now();

  return 'confirmed';
end;
$$;

create or replace function public.cancel_event_registration(target_event_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '28000', message = 'Authentication is required.';
  end if;

  update public.event_registrations
  set status = 'cancelled', updated_at = pg_catalog.now()
  where event_id = target_event_id
    and user_id = auth.uid()
    and status = 'confirmed';

  if not found then
    raise exception using errcode = 'P0002', message = 'No active registration was found.';
  end if;

  return 'cancelled';
end;
$$;

create or replace function public.set_event_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create or replace function public.initialize_event_relations()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.event_organizers (event_id, user_id, organizer_role)
  values (new.id, new.organizer_id, 'owner');
  insert into public.event_private_details (event_id)
  values (new.id);
  return new;
end;
$$;

create or replace function public.update_event_registration_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  registration_event_id uuid;
  registration_delta integer;
begin
  if tg_op = 'INSERT' then
    registration_event_id := new.event_id;
    registration_delta := case when new.status = 'confirmed' then 1 else 0 end;
  elsif tg_op = 'DELETE' then
    registration_event_id := old.event_id;
    registration_delta := case when old.status = 'confirmed' then -1 else 0 end;
  else
    registration_event_id := new.event_id;
    registration_delta :=
      (case when new.status = 'confirmed' then 1 else 0 end)
      - (case when old.status = 'confirmed' then 1 else 0 end);
  end if;

  if registration_delta <> 0 then
    update public.events
    set registration_count = registration_count + registration_delta
    where id = registration_event_id;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create or replace function public.validate_event_status_transition()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not public.is_event_admin()
      and (new.reviewed_by is not null or new.reviewed_at is not null or new.published_at is not null) then
      raise exception using errcode = '42501', message = 'Only administrators can set event review metadata.';
    end if;
    return new;
  end if;

  if public.is_event_admin() then
    return new;
  end if;

  if new.reviewed_by is distinct from old.reviewed_by
    or new.reviewed_at is distinct from old.reviewed_at
    or new.published_at is distinct from old.published_at then
    raise exception using errcode = '42501', message = 'Only administrators can set event review metadata.';
  end if;

  if new.rejection_reason is distinct from old.rejection_reason
    and not (old.status = 'Rejected' and new.status = 'Pending Approval' and new.rejection_reason is null) then
    raise exception using errcode = '42501', message = 'Only administrators can change event review feedback.';
  end if;

  if old.status is distinct from new.status then
    if not public.is_event_manager(old.id) then
      raise exception using errcode = '42501', message = 'Only event organizers can change event status.';
    end if;

    if (old.status in ('Draft', 'Rejected') and new.status in ('Draft', 'Pending Approval'))
      or (old.status = 'Pending Approval' and new.status = 'Draft')
      or (old.status = 'Published' and new.status in ('Pending Approval', 'Ongoing', 'Completed', 'Cancelled'))
      or (old.status = 'Ongoing' and new.status in ('Pending Approval', 'Completed', 'Cancelled')) then
      return new;
    end if;

    raise exception using errcode = '23514', message = 'This event status transition is not allowed.';
  end if;

  return new;
end;
$$;

drop trigger if exists set_event_updated_at on public.events;
create trigger set_event_updated_at
  before update on public.events
  for each row execute function public.set_event_updated_at();

drop trigger if exists validate_event_status_transition on public.events;
create trigger validate_event_status_transition
  before insert or update on public.events
  for each row execute function public.validate_event_status_transition();

drop trigger if exists initialize_event_relations on public.events;
create trigger initialize_event_relations
  after insert on public.events
  for each row execute function public.initialize_event_relations();

drop trigger if exists update_event_registration_count on public.event_registrations;
create trigger update_event_registration_count
  after insert or update of status or delete on public.event_registrations
  for each row execute function public.update_event_registration_count();

alter table public.event_categories enable row level security;
alter table public.events enable row level security;
alter table public.event_organizers enable row level security;
alter table public.event_private_details enable row level security;
alter table public.event_registrations enable row level security;
alter table public.event_announcements enable row level security;
alter table public.event_bookmarks enable row level security;

revoke all on public.event_categories, public.events, public.event_organizers,
  public.event_private_details, public.event_registrations, public.event_announcements,
  public.event_bookmarks from anon, authenticated;

grant select on public.event_categories to authenticated;
grant select, delete on public.events to authenticated;
grant insert (
  slug, title, banner_image_url, description, category_id, event_type, venue,
  starts_at, ends_at, registration_deadline, max_participants, entry_fee,
  prize_information, rules, organizer_id, contact_information, status,
  rejection_reason, reviewed_by, reviewed_at, published_at
) on public.events to authenticated;
grant update (
  slug, title, banner_image_url, description, category_id, event_type, venue,
  starts_at, ends_at, registration_deadline, max_participants, entry_fee,
  prize_information, rules, contact_information, status, rejection_reason,
  reviewed_by, reviewed_at, published_at
) on public.events to authenticated;
grant select on public.event_organizers to authenticated;
grant select on public.event_private_details to authenticated;
grant update (online_meeting_url) on public.event_private_details to authenticated;
grant select on public.event_registrations to authenticated;
grant select, insert, delete on public.event_announcements to authenticated;
grant select, insert, delete on public.event_bookmarks to authenticated;

drop policy if exists "Authenticated users can view event categories" on public.event_categories;
create policy "Authenticated users can view event categories"
  on public.event_categories for select to authenticated using (true);

drop policy if exists "Users can view published events and their managed events" on public.events;
create policy "Users can view published events and their managed events"
  on public.events for select to authenticated
  using (status in ('Published', 'Ongoing', 'Completed', 'Cancelled')
    or public.is_event_manager(id)
    or public.is_event_admin());

drop policy if exists "Users can create their own events" on public.events;
create policy "Users can create their own events"
  on public.events for insert to authenticated
  with check (
    organizer_id = auth.uid()
    and registration_count = 0
    and (public.is_event_admin()
      or (rejection_reason is null and reviewed_by is null and reviewed_at is null and published_at is null))
    and (status in ('Draft', 'Pending Approval') or public.is_event_admin())
  );

drop policy if exists "Organizers can edit their own events" on public.events;
create policy "Organizers can edit their own events"
  on public.events for update to authenticated
  using (public.is_event_manager(id) or public.is_event_admin())
  with check (
    (public.is_event_manager(id) and status in ('Draft', 'Pending Approval', 'Ongoing', 'Completed', 'Cancelled'))
    or public.is_event_admin()
  );

drop policy if exists "Organizers can delete their own events" on public.events;
create policy "Organizers can delete their own events"
  on public.events for delete to authenticated
  using (public.is_event_manager(id) or public.is_event_admin());

drop policy if exists "Users can view event organizer assignments" on public.event_organizers;
create policy "Users can view event organizer assignments"
  on public.event_organizers for select to authenticated
  using (user_id = auth.uid() or public.is_event_manager(event_id) or public.is_event_admin());

drop policy if exists "Event managers can read private event details" on public.event_private_details;
create policy "Event managers can read private event details"
  on public.event_private_details for select to authenticated
  using (
    public.is_event_manager(event_id)
    or public.is_event_admin()
    or exists (
      select 1 from public.event_registrations
      where event_id = event_private_details.event_id
        and user_id = auth.uid()
        and status = 'confirmed'
    )
  );

drop policy if exists "Event managers can update private event details" on public.event_private_details;
create policy "Event managers can update private event details"
  on public.event_private_details for update to authenticated
  using (public.is_event_manager(event_id) or public.is_event_admin())
  with check (public.is_event_manager(event_id) or public.is_event_admin());

drop policy if exists "Users and managers can view registration status" on public.event_registrations;
create policy "Users and managers can view registration status"
  on public.event_registrations for select to authenticated
  using (user_id = auth.uid() or public.is_event_manager(event_id) or public.is_event_admin());

drop policy if exists "Users can view public event announcements" on public.event_announcements;
create policy "Users can view public event announcements"
  on public.event_announcements for select to authenticated
  using (
    public.is_event_manager(event_id)
    or public.is_event_admin()
    or exists (
      select 1 from public.events
      where id = event_announcements.event_id
        and status in ('Published', 'Ongoing', 'Completed', 'Cancelled')
    )
  );

drop policy if exists "Event managers can create announcements" on public.event_announcements;
create policy "Event managers can create announcements"
  on public.event_announcements for insert to authenticated
  with check (
    author_id = auth.uid()
    and (public.is_event_manager(event_id) or public.is_event_admin())
  );

drop policy if exists "Event managers can delete announcements" on public.event_announcements;
create policy "Event managers can delete announcements"
  on public.event_announcements for delete to authenticated
  using (public.is_event_manager(event_id) or public.is_event_admin());

drop policy if exists "Users can view their own bookmarks" on public.event_bookmarks;
create policy "Users can view their own bookmarks"
  on public.event_bookmarks for select to authenticated using (user_id = auth.uid());

drop policy if exists "Users can bookmark events" on public.event_bookmarks;
create policy "Users can bookmark events"
  on public.event_bookmarks for insert to authenticated
  with check (user_id = auth.uid() and exists (
    select 1 from public.events where id = event_id and status in ('Published', 'Ongoing')
  ));

drop policy if exists "Users can remove their own bookmarks" on public.event_bookmarks;
create policy "Users can remove their own bookmarks"
  on public.event_bookmarks for delete to authenticated using (user_id = auth.uid());

revoke all on function public.is_event_admin() from public, anon;
revoke all on function public.is_event_manager(uuid) from public, anon;
revoke all on function public.register_for_event(uuid) from public, anon;
revoke all on function public.cancel_event_registration(uuid) from public, anon;
revoke all on function public.set_event_updated_at() from public, anon, authenticated;
revoke all on function public.initialize_event_relations() from public, anon, authenticated;
revoke all on function public.update_event_registration_count() from public, anon, authenticated;
revoke all on function public.validate_event_status_transition() from public, anon, authenticated;
grant execute on function public.is_event_admin() to authenticated;
grant execute on function public.is_event_manager(uuid) to authenticated;
grant execute on function public.register_for_event(uuid) to authenticated;
grant execute on function public.cancel_event_registration(uuid) to authenticated;
