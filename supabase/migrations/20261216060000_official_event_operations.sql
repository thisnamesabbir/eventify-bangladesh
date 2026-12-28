alter table public.events
  add column if not exists logo_url text check (logo_url is null or char_length(logo_url) <= 2048),
  add column if not exists gallery_urls jsonb not null default '[]'::jsonb
    check (jsonb_typeof(gallery_urls) = 'array' and jsonb_array_length(gallery_urls) <= 30),
  add column if not exists objectives text not null default '' check (char_length(objectives) <= 5000),
  add column if not exists event_format text not null default '' check (char_length(event_format) <= 80),
  add column if not exists district text not null default '' check (char_length(district) <= 120),
  add column if not exists institution text not null default '' check (char_length(institution) <= 180),
  add column if not exists registration_mode text not null default 'individual'
    check (registration_mode in ('individual', 'team')),
  add column if not exists team_min_size integer not null default 1 check (team_min_size between 1 and 100),
  add column if not exists team_max_size integer not null default 1 check (team_max_size between 1 and 100),
  add column if not exists registration_review_required boolean not null default false,
  add column if not exists eligibility text not null default '' check (char_length(eligibility) <= 5000),
  add column if not exists required_documents jsonb not null default '[]'::jsonb
    check (jsonb_typeof(required_documents) = 'array' and jsonb_array_length(required_documents) <= 30);

alter table public.events
  add constraint event_team_size_range
  check (
    (registration_mode = 'individual' and team_min_size = 1 and team_max_size = 1)
    or (registration_mode = 'team' and team_min_size <= team_max_size)
  );

alter table public.event_registrations
  drop constraint if exists event_registrations_status_check;
alter table public.event_registrations
  add constraint event_registrations_status_check
  check (status in ('pending', 'confirmed', 'cancelled', 'rejected', 'waitlisted'));

alter table public.event_registrations
  add column if not exists registration_team_id uuid,
  add column if not exists review_notes text not null default '' check (char_length(review_notes) <= 2000),
  add column if not exists reviewed_by uuid references auth.users (id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists attended_at timestamptz;

create table if not exists public.event_registration_teams (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  leader_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (event_id, id),
  unique (event_id, name)
);

alter table public.event_registrations
  add constraint event_registrations_team_fk
  foreign key (event_id, registration_team_id)
  references public.event_registration_teams (event_id, id) on delete cascade;

create index if not exists event_registrations_review_idx
  on public.event_registrations (event_id, status, created_at);
create index if not exists event_registrations_team_idx
  on public.event_registrations (registration_team_id, status);

create table if not exists public.event_schedule (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 160),
  description text not null default '' check (char_length(description) <= 3000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  location text not null default '' check (char_length(location) <= 240),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create index if not exists event_schedule_order_idx on public.event_schedule (event_id, starts_at, position);

create table if not exists public.event_winners (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid,
  team_id uuid,
  placement text not null check (char_length(btrim(placement)) between 1 and 80),
  achievement text not null default '' check (char_length(achievement) <= 1000),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  check ((user_id is null) <> (team_id is null)),
  foreign key (event_id, user_id) references public.event_registrations (event_id, user_id) on delete cascade,
  foreign key (event_id, team_id) references public.event_registration_teams (event_id, id) on delete cascade
);

create index if not exists event_winners_event_idx on public.event_winners (event_id, is_published, created_at);

create table if not exists public.event_certificates (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null,
  user_id uuid not null,
  certificate_url text not null check (char_length(certificate_url) between 1 and 2048),
  issued_by uuid not null references auth.users (id) on delete restrict,
  issued_at timestamptz not null default now(),
  unique (event_id, user_id),
  foreign key (event_id, user_id) references public.event_registrations (event_id, user_id) on delete cascade
);

create table if not exists public.event_registration_documents (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null,
  user_id uuid not null,
  document_key text not null check (document_key ~ '^[a-z][a-z0-9_-]{1,60}$'),
  storage_path text not null check (char_length(storage_path) between 1 and 1024),
  uploaded_at timestamptz not null default now(),
  unique (event_id, user_id, document_key),
  foreign key (event_id, user_id) references public.event_registrations (event_id, user_id) on delete cascade
);

alter table public.event_results
  add column if not exists participant_user_id uuid,
  add column if not exists team_id uuid;

update public.event_results
set is_published = false
where is_published and participant_user_id is null and team_id is null;

alter table public.event_results
  add constraint event_results_published_participant_check
  check (not is_published or ((participant_user_id is null) <> (team_id is null))),
  add constraint event_results_registration_fk
  foreign key (event_id, participant_user_id)
  references public.event_registrations (event_id, user_id) on delete cascade,
  add constraint event_results_team_fk
  foreign key (event_id, team_id)
  references public.event_registration_teams (event_id, id) on delete cascade;

create or replace function public.is_event_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_super_admin() and public.is_active_account();
$$;

create or replace function public.enforce_approved_event_publication()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.status = 'Published' then
    raise exception using errcode = '23514', message = 'Create events as drafts or pending review; approve before publishing.';
  end if;
  if tg_op = 'UPDATE' and new.status = 'Published'
    and old.status not in ('Approved', 'Published') then
    raise exception using errcode = '23514', message = 'Approve the event before publishing it.';
  end if;
  return new;
end;
$$;

create or replace function public.validate_published_event_result()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  actual_name text;
begin
  if new.is_published then
    if (new.participant_user_id is null) = (new.team_id is null) then
      raise exception using errcode = '23514', message = 'Published results must reference one confirmed participant or registered team.';
    end if;
    if new.participant_user_id is not null then
      select p.full_name into actual_name
      from public.event_registrations r
      join public.profiles p on p.id = r.user_id
      where r.event_id = new.event_id and r.user_id = new.participant_user_id and r.status = 'confirmed';
    else
      select t.name into actual_name
      from public.event_registration_teams t
      where t.event_id = new.event_id and t.id = new.team_id
        and exists (
          select 1 from public.event_registrations r
          where r.event_id = t.event_id and r.registration_team_id = t.id and r.status = 'confirmed'
        );
    end if;
    if actual_name is null then
      raise exception using errcode = '23514', message = 'Published results can only name confirmed event participants or teams.';
    end if;
    new.participant_name := actual_name;
  end if;
  return new;
end;
$$;

create or replace function public.validate_event_winner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is not null and not exists (
    select 1 from public.event_registrations r
    where r.event_id = new.event_id and r.user_id = new.user_id and r.status = 'confirmed'
  ) then
    raise exception using errcode = '23514', message = 'Only confirmed participants can be published as winners.';
  end if;
  if new.team_id is not null and not exists (
    select 1 from public.event_registrations r
    where r.event_id = new.event_id and r.registration_team_id = new.team_id and r.status = 'confirmed'
  ) then
    raise exception using errcode = '23514', message = 'Only teams with confirmed participants can be published as winners.';
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_approved_event_publication on public.events;
create trigger enforce_approved_event_publication
  before insert or update of status on public.events
  for each row execute function public.enforce_approved_event_publication();
drop trigger if exists validate_published_event_result on public.event_results;
create trigger validate_published_event_result
  before insert or update of is_published, participant_user_id, team_id on public.event_results
  for each row execute function public.validate_published_event_result();
drop trigger if exists validate_event_winner on public.event_winners;
create trigger validate_event_winner
  before insert or update of event_id, user_id, team_id on public.event_winners
  for each row execute function public.validate_event_winner();

create or replace function public.register_for_event(target_event_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_event public.events%rowtype;
  next_status text;
begin
  if auth.uid() is null then
    raise exception using errcode = '28000', message = 'Authentication is required.';
  end if;
  if not public.is_active_account() then
    raise exception using errcode = '42501', message = 'An active account is required to register.';
  end if;

  select * into target_event from public.events where id = target_event_id for update;
  if not found or target_event.status not in ('Published', 'Ongoing') then
    raise exception using errcode = 'P0002', message = 'This event is not open for registration.';
  end if;
  if target_event.registration_mode <> 'individual' then
    raise exception using errcode = '23514', message = 'This event requires team registration.';
  end if;
  if target_event.starts_at <= pg_catalog.now() or target_event.registration_deadline <= pg_catalog.now() then
    raise exception using errcode = '23514', message = 'The registration deadline has passed.';
  end if;
  if exists (
    select 1 from public.event_registrations
    where event_id = target_event_id and user_id = auth.uid()
      and status in ('pending', 'confirmed', 'waitlisted')
  ) then
    raise exception using errcode = '23505', message = 'You already have an active registration for this event.';
  end if;
  if (select count(*) from public.event_registrations
      where event_id = target_event_id and status in ('pending', 'confirmed')) >= target_event.max_participants then
    raise exception using errcode = '23514', message = 'This event has reached its participant limit.';
  end if;

  next_status := case when target_event.registration_review_required then 'pending' else 'confirmed' end;
  insert into public.event_registrations (event_id, user_id, status)
  values (target_event_id, auth.uid(), next_status)
  on conflict (event_id, user_id) do update
    set status = excluded.status, updated_at = pg_catalog.now(),
        review_notes = '', reviewed_by = null, reviewed_at = null;
  return next_status;
end;
$$;

create or replace function public.register_event_team(target_event_id uuid, team_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_event public.events%rowtype;
  created_team_id uuid;
  next_status text;
begin
  if auth.uid() is null then
    raise exception using errcode = '28000', message = 'Authentication is required.';
  end if;
  if not public.is_active_account() then
    raise exception using errcode = '42501', message = 'An active account is required to register.';
  end if;
  if char_length(btrim(coalesce(team_name, ''))) not between 2 and 120 then
    raise exception using errcode = '22023', message = 'Team name must be between 2 and 120 characters.';
  end if;
  select * into target_event from public.events where id = target_event_id for update;
  if not found or target_event.status not in ('Published', 'Ongoing')
    or target_event.registration_mode <> 'team' then
    raise exception using errcode = 'P0002', message = 'This event is not accepting team registrations.';
  end if;
  if target_event.registration_deadline <= pg_catalog.now() or target_event.starts_at <= pg_catalog.now() then
    raise exception using errcode = '23514', message = 'The registration deadline has passed.';
  end if;
  if exists (
    select 1 from public.event_registrations
    where event_id = target_event_id and user_id = auth.uid()
      and status in ('pending', 'confirmed', 'waitlisted')
  ) then
    raise exception using errcode = '23505', message = 'You already have an active registration for this event.';
  end if;
  if (select count(*) from public.event_registrations
      where event_id = target_event_id and status in ('pending', 'confirmed')) >= target_event.max_participants then
    raise exception using errcode = '23514', message = 'This event has reached its participant limit.';
  end if;

  insert into public.event_registration_teams (event_id, name, leader_id)
  values (target_event_id, btrim(team_name), auth.uid())
  returning id into created_team_id;
  next_status := case when target_event.registration_review_required then 'pending' else 'confirmed' end;
  insert into public.event_registrations (event_id, user_id, registration_team_id, status)
  values (target_event_id, auth.uid(), created_team_id, next_status)
  on conflict (event_id, user_id) do update
    set registration_team_id = excluded.registration_team_id,
        status = excluded.status, updated_at = pg_catalog.now(),
        review_notes = '', reviewed_by = null, reviewed_at = null;
  return created_team_id;
end;
$$;

create or replace function public.join_event_team(target_team_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_event public.events%rowtype;
  target_team public.event_registration_teams%rowtype;
  next_status text;
begin
  if auth.uid() is null then
    raise exception using errcode = '28000', message = 'Authentication is required.';
  end if;
  if not public.is_active_account() then
    raise exception using errcode = '42501', message = 'An active account is required to register.';
  end if;
  select * into target_team from public.event_registration_teams where id = target_team_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'The team could not be found.'; end if;
  select * into target_event from public.events where id = target_team.event_id for update;
  if target_event.status not in ('Published', 'Ongoing')
    or target_event.registration_deadline <= pg_catalog.now() or target_event.starts_at <= pg_catalog.now() then
    raise exception using errcode = '23514', message = 'Team registration is closed.';
  end if;
  if exists (
    select 1 from public.event_registrations
    where event_id = target_event.id and user_id = auth.uid()
      and status in ('pending', 'confirmed', 'waitlisted')
  ) then
    raise exception using errcode = '23505', message = 'You already have an active registration for this event.';
  end if;
  if (select count(*) from public.event_registrations
      where event_id = target_event.id and status in ('pending', 'confirmed')) >= target_event.max_participants then
    raise exception using errcode = '23514', message = 'This event has reached its participant limit.';
  end if;
  if (select count(*) from public.event_registrations
      where registration_team_id = target_team_id and status in ('pending', 'confirmed')) >= target_event.team_max_size then
    raise exception using errcode = '23514', message = 'This team has reached its size limit.';
  end if;
  next_status := case when target_event.registration_review_required then 'pending' else 'confirmed' end;
  insert into public.event_registrations (event_id, user_id, registration_team_id, status)
  values (target_event.id, auth.uid(), target_team_id, next_status)
  on conflict (event_id, user_id) do update
    set registration_team_id = excluded.registration_team_id,
        status = excluded.status, updated_at = pg_catalog.now(),
        review_notes = '', reviewed_by = null, reviewed_at = null;
  return next_status;
end;
$$;

create or replace function public.save_event_registration_answers(
  target_event_id uuid,
  target_user_id uuid,
  form_answers jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  field_row record;
  submitted_answer jsonb;
  answer_text text;
  answer_count integer;
begin
  if auth.uid() is null or auth.uid() <> target_user_id then
    raise exception using errcode = '42501', message = 'You can only submit your own registration answers.';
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

  delete from public.event_registration_answers old_answer
  where old_answer.event_id = target_event_id and old_answer.user_id = target_user_id
    and not exists (
      select 1 from jsonb_array_elements(form_answers) answer
      where answer ->> 'field_id' = old_answer.field_id::text
    );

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
    values (target_event_id, target_user_id, field_row.id, answer_text)
    on conflict (event_id, user_id, field_id) do update set answer = excluded.answer;
  end loop;

  select count(*) into answer_count from jsonb_array_elements(form_answers);
  if answer_count <> (
    select count(*) from public.event_registration_answers
    where event_id = target_event_id and user_id = target_user_id
  ) then
    raise exception using errcode = '22023', message = 'A submitted registration field is unavailable.';
  end if;
end;
$$;

create or replace function public.register_for_event_with_answers(target_event_id uuid, form_answers jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  registration_result text;
begin
  registration_result := public.register_for_event(target_event_id);
  perform public.save_event_registration_answers(target_event_id, auth.uid(), form_answers);
  return registration_result;
end;
$$;

create or replace function public.register_event_team_with_answers(
  target_event_id uuid,
  team_name text,
  form_answers jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  created_team_id uuid;
begin
  created_team_id := public.register_event_team(target_event_id, team_name);
  perform public.save_event_registration_answers(target_event_id, auth.uid(), form_answers);
  return created_team_id;
end;
$$;

create or replace function public.join_event_team_with_answers(target_event_id uuid, target_team_id uuid, form_answers jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  registration_result text;
  actual_event_id uuid;
begin
  select event_id into actual_event_id
  from public.event_registration_teams where id = target_team_id;
  if not found then raise exception using errcode = 'P0002', message = 'The team could not be found.'; end if;
  if actual_event_id <> target_event_id then
    raise exception using errcode = '22023', message = 'That team does not belong to this event.';
  end if;
  registration_result := public.join_event_team(target_team_id);
  perform public.save_event_registration_answers(actual_event_id, auth.uid(), form_answers);
  return registration_result;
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
    and status in ('pending', 'confirmed', 'waitlisted');
  if not found then
    raise exception using errcode = 'P0002', message = 'No active registration was found.';
  end if;
  return 'cancelled';
end;
$$;

create or replace function public.review_event_registration(
  target_event_id uuid,
  target_user_id uuid,
  next_status text,
  reviewer_notes text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_event public.events%rowtype;
  current_status text;
  target_team_id uuid;
  target_team_size integer;
  target_team_confirmed integer;
begin
  if not public.is_active_account() or not (
    public.is_super_admin() or public.is_event_manager(target_event_id)
  ) then
    raise exception using errcode = '42501', message = 'Event manager or Super Admin access is required.';
  end if;
  if next_status not in ('confirmed', 'rejected', 'waitlisted') then
    raise exception using errcode = '22023', message = 'Choose a valid registration decision.';
  end if;
  if char_length(coalesce(reviewer_notes, '')) > 2000 then
    raise exception using errcode = '22023', message = 'Review notes are too long.';
  end if;
  select * into target_event from public.events where id = target_event_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Event not found.'; end if;
  select status, registration_team_id into current_status, target_team_id from public.event_registrations
  where event_id = target_event_id and user_id = target_user_id for update;
  if not found or current_status not in ('pending', 'waitlisted', 'confirmed') then
    raise exception using errcode = 'P0002', message = 'An active registration was not found.';
  end if;
  if target_team_id is not null then
    select count(*) into target_team_size from public.event_registrations
    where event_id = target_event_id and registration_team_id = target_team_id
      and status in ('pending', 'confirmed');
    select count(*) into target_team_confirmed from public.event_registrations
    where event_id = target_event_id and registration_team_id = target_team_id and status = 'confirmed';
    if next_status = 'confirmed' and target_team_size < target_event.team_min_size then
      raise exception using errcode = '23514', message = 'The team has not reached its minimum registration size.';
    end if;
    if next_status = 'confirmed' and target_team_confirmed < target_team_size
      and (select count(*) from public.event_registrations
        where event_id = target_event_id and status = 'confirmed') + target_team_size - target_team_confirmed > target_event.max_participants then
      raise exception using errcode = '23514', message = 'The participant limit does not have room for the full team.';
    end if;
    update public.event_registrations
    set status = next_status, review_notes = coalesce(reviewer_notes, ''),
        reviewed_by = auth.uid(), reviewed_at = pg_catalog.now(), updated_at = pg_catalog.now()
    where event_id = target_event_id and registration_team_id = target_team_id
      and status in ('pending', 'waitlisted', 'confirmed');
  else
    if next_status = 'confirmed' and current_status <> 'confirmed'
      and (select count(*) from public.event_registrations
        where event_id = target_event_id and status = 'confirmed') >= target_event.max_participants then
      raise exception using errcode = '23514', message = 'The participant limit has been reached.';
    end if;
    update public.event_registrations
    set status = next_status, review_notes = coalesce(reviewer_notes, ''),
        reviewed_by = auth.uid(), reviewed_at = pg_catalog.now(), updated_at = pg_catalog.now()
    where event_id = target_event_id and user_id = target_user_id;
  end if;
end;
$$;

create or replace function public.set_event_attendance(
  target_event_id uuid,
  target_user_id uuid,
  is_present boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_active_account() or not (
    public.is_super_admin() or public.is_event_manager(target_event_id)
  ) then
    raise exception using errcode = '42501', message = 'Event manager or Super Admin access is required.';
  end if;
  update public.event_registrations
  set attended_at = case when is_present then pg_catalog.now() else null end
  where event_id = target_event_id and user_id = target_user_id and status = 'confirmed';
  if not found then raise exception using errcode = 'P0002', message = 'A confirmed participant was not found.'; end if;
end;
$$;

alter table public.event_registration_teams enable row level security;
alter table public.event_schedule enable row level security;
alter table public.event_winners enable row level security;
alter table public.event_certificates enable row level security;
alter table public.event_registration_documents enable row level security;

drop policy if exists "Participants and event managers view registration answers" on public.event_registration_answers;
create policy "Participants and event managers view registration answers"
  on public.event_registration_answers for select to authenticated
  using (user_id = auth.uid() or public.is_super_admin() or public.is_event_manager(event_id));

drop policy if exists "Users and managers can view registration status" on public.event_registrations;
create policy "Users and managers can view registration status"
  on public.event_registrations for select to authenticated
  using (user_id = auth.uid() or public.is_event_manager(event_id) or public.is_event_admin());

drop policy if exists "Super admins manage event registrations" on public.event_registrations;

create policy "Participants and managers view event teams"
  on public.event_registration_teams for select to authenticated
  using (
    leader_id = auth.uid() or public.is_event_manager(event_id) or public.is_event_admin()
    or exists (
      select 1 from public.event_registrations r
      where r.event_id = event_registration_teams.event_id
        and r.registration_team_id = event_registration_teams.id
        and r.user_id = auth.uid()
    )
    or exists (
      select 1 from public.event_winners w
      where w.event_id = event_registration_teams.event_id
        and w.team_id = event_registration_teams.id
        and w.is_published
    )
  );

create policy "Super admins manage event organizer assignments"
  on public.event_organizers for all to authenticated
  using (public.is_event_admin())
  with check (public.is_event_admin());

create policy "Public views published event schedules"
  on public.event_schedule for select to anon, authenticated
  using (exists (
    select 1 from public.events e where e.id = event_id
      and e.status in ('Published', 'Ongoing', 'Completed')
  ));
create policy "Event managers manage event schedules"
  on public.event_schedule for all to authenticated
  using (public.is_event_admin() or public.is_event_manager(event_id))
  with check (public.is_event_admin() or public.is_event_manager(event_id));

create policy "Public views published event winners"
  on public.event_winners for select to anon, authenticated
  using (is_published and exists (
    select 1 from public.events e where e.id = event_id
      and e.status in ('Published', 'Ongoing', 'Completed')
  ));
create policy "Event managers manage event winners"
  on public.event_winners for all to authenticated
  using (public.is_event_admin() or public.is_event_manager(event_id))
  with check (public.is_event_admin() or public.is_event_manager(event_id));

create policy "Participants and admins view certificates"
  on public.event_certificates for select to authenticated
  using (user_id = auth.uid() or public.is_event_admin());
create policy "Event managers issue certificates"
  on public.event_certificates for insert to authenticated
  with check (
    issued_by = auth.uid() and (public.is_event_admin() or public.is_event_manager(event_id))
    and exists (
      select 1 from public.event_registrations r
      where r.event_id = event_id and r.user_id = user_id and r.status = 'confirmed'
    )
  );

create policy "Participants and event managers view submitted documents"
  on public.event_registration_documents for select to authenticated
  using (user_id = auth.uid() or public.is_event_admin() or public.is_event_manager(event_id));
create policy "Participants submit their own documents"
  on public.event_registration_documents for insert to authenticated
  with check (
    user_id = auth.uid()
    and storage_path ~ ('^' || event_id::text || '/' || user_id::text || '/' || document_key || '[.](pdf|jpg|png|webp)$')
    and exists (
      select 1 from public.events e
      where e.id = event_id
        and e.required_documents @> jsonb_build_array(jsonb_build_object('key', document_key))
        and e.status in ('Published', 'Ongoing')
    )
    and exists (
      select 1 from public.event_registrations r
      where r.event_id = event_id and r.user_id = auth.uid()
        and r.status in ('pending', 'confirmed')
    )
  );
create policy "Participants replace their own documents"
  on public.event_registration_documents for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and storage_path ~ ('^' || event_id::text || '/' || user_id::text || '/' || document_key || '[.](pdf|jpg|png|webp)$')
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'event-registration-documents',
  'event-registration-documents',
  false,
  10485760,
  array['application/pdf','image/jpeg','image/png','image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 10485760,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Participants upload event registration documents" on storage.objects;
create policy "Participants upload event registration documents"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'event-registration-documents'
    and split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and split_part(name, '/', 2) = auth.uid()::text
    and exists (
      select 1
      from public.events e
      join public.event_registrations r on r.event_id = e.id and r.user_id = auth.uid()
      where e.id::text = split_part(name, '/', 1)
        and e.required_documents @> jsonb_build_array(jsonb_build_object(
          'key', regexp_replace(split_part(name, '/', 3), '[.][^.]+$', '')
        ))
        and r.status in ('pending', 'confirmed')
    )
  );
drop policy if exists "Participants and event organizers view registration documents" on storage.objects;
create policy "Participants and event organizers view registration documents"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'event-registration-documents'
    and split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and (
      split_part(name, '/', 2) = auth.uid()::text
      or public.is_event_admin()
      or case
        when split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.is_event_manager(split_part(name, '/', 1)::uuid)
        else false
      end
    )
  );
drop policy if exists "Participants replace event registration documents" on storage.objects;
create policy "Participants replace event registration documents"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'event-registration-documents'
    and split_part(name, '/', 2) = auth.uid()::text
  )
  with check (
    bucket_id = 'event-registration-documents'
    and split_part(name, '/', 2) = auth.uid()::text
  );
drop policy if exists "Participants and event organizers delete registration documents" on storage.objects;
create policy "Participants and event organizers delete registration documents"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'event-registration-documents'
    and split_part(name, '/', 2) = auth.uid()::text
  );

grant select on public.event_registration_teams, public.event_schedule, public.event_winners,
  public.event_certificates, public.event_registration_documents to authenticated;
grant insert, update, delete on public.event_organizers to authenticated;
grant select on public.event_schedule, public.event_winners to anon;
grant insert, update, delete on public.event_schedule, public.event_winners to authenticated;
grant insert on public.event_certificates to authenticated;
grant insert, update, select on public.event_registration_documents to authenticated;
grant update (logo_url, gallery_urls, objectives, event_format, district, institution,
  registration_mode, team_min_size, team_max_size, registration_review_required, eligibility,
  required_documents) on public.events to authenticated;
grant insert (logo_url, gallery_urls, objectives, event_format, district, institution,
  registration_mode, team_min_size, team_max_size, registration_review_required, eligibility,
  required_documents) on public.events to authenticated;

revoke all on function public.register_for_event(uuid) from public, anon;
revoke all on function public.register_for_event(uuid) from authenticated;
revoke all on function public.register_event_team(uuid, text) from public, anon;
revoke all on function public.register_event_team(uuid, text) from authenticated;
revoke all on function public.register_event_team_with_answers(uuid, text, jsonb) from public, anon;
revoke all on function public.join_event_team(uuid) from public, anon, authenticated;
revoke all on function public.join_event_team_with_answers(uuid, uuid, jsonb) from public, anon;
revoke all on function public.save_event_registration_answers(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.cancel_event_registration(uuid) from public, anon;
revoke all on function public.review_event_registration(uuid, uuid, text, text) from public, anon;
revoke all on function public.set_event_attendance(uuid, uuid, boolean) from public, anon;
grant execute on function public.register_event_team_with_answers(uuid, text, jsonb) to authenticated;
grant execute on function public.join_event_team_with_answers(uuid, uuid, jsonb) to authenticated;
grant execute on function public.register_for_event_with_answers(uuid, jsonb) to authenticated;
grant execute on function public.cancel_event_registration(uuid) to authenticated;
grant execute on function public.review_event_registration(uuid, uuid, text, text) to authenticated;
grant execute on function public.set_event_attendance(uuid, uuid, boolean) to authenticated;
revoke all on function public.enforce_approved_event_publication() from public, anon, authenticated;
revoke all on function public.validate_published_event_result() from public, anon, authenticated;
revoke all on function public.validate_event_winner() from public, anon, authenticated;
