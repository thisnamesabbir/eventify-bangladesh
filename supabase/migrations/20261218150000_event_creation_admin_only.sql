create or replace function public.is_event_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and public.is_active_account()
    and exists (
      select 1
      from public.user_roles
      where user_id = auth.uid()
        and role in ('admin', 'super_admin')
    );
$$;

revoke all on function public.is_event_admin() from public, anon;
grant execute on function public.is_event_admin() to authenticated;

drop policy if exists "Users can create their own events" on public.events;
create policy "Event administrators create events"
  on public.events as restrictive for insert to authenticated
  with check (public.is_event_admin());
create policy "Event administrators may create events"
  on public.events for insert to authenticated
  with check (public.is_event_admin());
