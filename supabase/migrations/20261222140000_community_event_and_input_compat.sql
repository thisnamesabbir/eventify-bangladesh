begin;

alter table public.communities
  drop constraint if exists communities_name_check,
  drop constraint if exists communities_description_check;

alter table public.communities
  add constraint communities_name_check
    check (char_length(btrim(name)) between 3 and 100),
  add constraint communities_description_check
    check (char_length(description) <= 8000);

create or replace function public.is_event_manager(target_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and public.is_active_account()
    and (
      exists (
        select 1 from public.event_organizers eo
        where eo.event_id = target_event_id and eo.user_id = auth.uid()
      )
      or public.is_community_admin_for_event(target_event_id)
    );
$$;

drop policy if exists "Community or event administrators create events" on public.events;
create policy "Community or event administrators create events"
  on public.events as restrictive for insert to authenticated
  with check (
    public.is_event_admin()
    or community_id is null
    or public.is_community_admin(community_id)
  );

drop policy if exists "Community or event administrators may create events" on public.events;
create policy "Community or event administrators may create events"
  on public.events for insert to authenticated
  with check (
    organizer_id = auth.uid()
    and registration_count = 0
    and (
      public.is_event_admin()
      or (
        community_id is not null
        and public.is_community_admin(community_id)
        and rejection_reason is null
        and reviewed_by is null
        and reviewed_at is null
        and published_at is null
        and status in ('Draft', 'Pending Approval')
      )
    )
  );

notify pgrst, 'reload schema';

commit;
