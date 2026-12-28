begin;

create table if not exists public.community_calendar_events (
  community_id uuid not null references public.communities (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  added_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default pg_catalog.now(),
  primary key (community_id, event_id)
);

create index if not exists community_calendar_events_event_idx
  on public.community_calendar_events (event_id, community_id);

alter table public.community_calendar_events enable row level security;

revoke all on public.community_calendar_events from public, anon, authenticated;
grant select on public.community_calendar_events to authenticated;

drop policy if exists "Community members read official calendar links" on public.community_calendar_events;
create policy "Community members read official calendar links"
  on public.community_calendar_events for select to authenticated
  using (public.is_authenticated_community_member(community_id));

create or replace function public.add_community_calendar_event(
  target_community_id uuid,
  target_event_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = off
as $$
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '28000', message = 'An active authenticated account is required.';
  end if;
  if not public.is_authenticated_community_member(target_community_id) then
    raise exception using errcode = '42501', message = 'Only community members can add calendar events.';
  end if;
  if not exists (
    select 1
    from public.events e
    where e.id = target_event_id
      and e.status in ('Published', 'Ongoing')
  ) then
    raise exception using errcode = '42501', message = 'Only currently published official events can be added.';
  end if;

  insert into public.community_calendar_events (community_id, event_id, added_by)
  values (target_community_id, target_event_id, auth.uid())
  on conflict (community_id, event_id) do nothing;
end;
$$;

create or replace function public.remove_community_calendar_event(
  target_community_id uuid,
  target_event_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
set row_security = off
as $$
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '28000', message = 'An active authenticated account is required.';
  end if;
  if not public.is_authenticated_community_member(target_community_id) then
    raise exception using errcode = '42501', message = 'Only community members can remove calendar events.';
  end if;

  delete from public.community_calendar_events
  where community_id = target_community_id
    and event_id = target_event_id;
end;
$$;

revoke all on function public.add_community_calendar_event(uuid, uuid) from public, anon;
revoke all on function public.remove_community_calendar_event(uuid, uuid) from public, anon;
grant execute on function public.add_community_calendar_event(uuid, uuid) to authenticated;
grant execute on function public.remove_community_calendar_event(uuid, uuid) to authenticated;

drop policy if exists "Community or event administrators create events" on public.events;
drop policy if exists "Community or event administrators may create events" on public.events;
drop policy if exists "Event administrators create events" on public.events;
drop policy if exists "Event administrators may create events" on public.events;
drop policy if exists "Users can create their own events" on public.events;

create policy "Only official event administrators create Eventify events"
  on public.events as restrictive for insert to authenticated
  with check (public.is_event_admin());

create policy "Event administrators may create official events"
  on public.events for insert to authenticated
  with check (
    organizer_id = auth.uid()
    and registration_count = 0
    and public.is_event_admin()
  );

notify pgrst, 'reload schema';

commit;
