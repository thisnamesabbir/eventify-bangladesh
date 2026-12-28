begin;

create or replace function public.is_authenticated_community_member(target_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select auth.uid() is not null
    and public.is_active_account()
    and exists (
      select 1
      from public.community_members cm
      join public.communities c on c.id = cm.community_id
      where cm.community_id = target_community_id
        and cm.user_id = auth.uid()
        and c.is_active
        and c.status = 'active'
    );
$$;

create or replace function public.is_community_admin(target_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select auth.uid() is not null
    and public.is_active_account()
    and exists (
      select 1
      from public.community_members cm
      join public.communities c on c.id = cm.community_id
      where cm.community_id = target_community_id
        and cm.user_id = auth.uid()
        and cm.role in ('owner', 'admin')
        and c.is_active
        and c.status = 'active'
    );
$$;

create or replace function public.is_community_moderator(target_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select auth.uid() is not null
    and public.is_active_account()
    and exists (
      select 1
      from public.community_members cm
      join public.communities c on c.id = cm.community_id
      where cm.community_id = target_community_id
        and cm.user_id = auth.uid()
        and cm.role in ('owner', 'admin', 'moderator')
        and c.is_active
        and c.status = 'active'
    );
$$;

create or replace function public.can_access_community_channel(target_channel_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select auth.uid() is not null
    and public.is_active_account()
    and exists (
      select 1
      from public.community_channels ch
      join public.communities c on c.id = ch.community_id
      where ch.id = target_channel_id
        and c.is_active
        and c.status = 'active'
        and public.is_authenticated_community_member(ch.community_id)
        and (
          not ch.is_private
          or public.is_community_moderator(ch.community_id)
          or exists (
            select 1
            from public.community_channel_members ccm
            where ccm.channel_id = ch.id
              and ccm.user_id = auth.uid()
          )
        )
    );
$$;

create or replace function public.can_moderate_community_channel(target_channel_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select auth.uid() is not null
    and public.is_active_account()
    and exists (
      select 1
      from public.community_channels ch
      join public.communities c on c.id = ch.community_id
      where ch.id = target_channel_id
        and c.is_active
        and c.status = 'active'
        and public.is_community_moderator(ch.community_id)
    );
$$;

create or replace function public.can_send_community_message(target_channel_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select public.can_write_community_channel(target_channel_id)
    and not exists (
      select 1
      from public.community_channels ch
      join public.community_members cm
        on cm.community_id = ch.community_id
       and cm.user_id = auth.uid()
      where ch.id = target_channel_id
        and cm.muted_until > pg_catalog.now()
    );
$$;

create or replace function public.is_super_admin_with_reported_community_message(target_message_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select auth.uid() is not null
    and public.is_super_admin()
    and exists (
      select 1
      from public.community_message_reports r
      where r.message_id = target_message_id
    );
$$;

create or replace function public.prevent_community_message_identity_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.author_id is distinct from old.author_id
    or new.channel_id is distinct from old.channel_id
    or pg_catalog.to_jsonb(new) -> 'community_id'
      is distinct from pg_catalog.to_jsonb(old) -> 'community_id' then
    raise exception using
      errcode = '42501',
      message = 'A community message author and channel cannot be changed.';
  end if;
  return new;
end;
$$;

drop trigger if exists prevent_community_message_identity_change on public.community_messages;
create trigger prevent_community_message_identity_change
  before update on public.community_messages
  for each row execute function public.prevent_community_message_identity_change();

do $$
declare
  existing_policy record;
begin
  for existing_policy in
    select policyname
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename = 'community_messages'
      and permissive = 'PERMISSIVE'
  loop
    execute pg_catalog.format(
      'drop policy %I on public.community_messages',
      existing_policy.policyname
    );
  end loop;
end
$$;

create policy "Community members read accessible messages"
  on public.community_messages for select to authenticated
  using (
    public.can_access_community_channel(channel_id)
    or public.is_super_admin_with_reported_community_message(id)
  );

create policy "Community members send messages to accessible channels"
  on public.community_messages for insert to authenticated
  with check (
    author_id = auth.uid()
    and public.can_send_community_message(channel_id)
  );

create policy "Authors and moderators update accessible messages"
  on public.community_messages for update to authenticated
  using (
    public.can_write_community_channel(channel_id)
    and (
      author_id = auth.uid()
      or public.can_moderate_community_channel(channel_id)
    )
  )
  with check (
    public.can_write_community_channel(channel_id)
    and (
      author_id = auth.uid()
      or public.can_moderate_community_channel(channel_id)
    )
  );

create policy "Authors and moderators delete accessible messages"
  on public.community_messages for delete to authenticated
  using (
    public.can_write_community_channel(channel_id)
    and (
      author_id = auth.uid()
      or public.can_moderate_community_channel(channel_id)
    )
  );

drop policy if exists "Members report messages in accessible channels" on public.community_message_reports;
create policy "Members report messages in accessible channels"
  on public.community_message_reports for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and exists (
      select 1
      from public.community_messages m
      where m.id = message_id
        and public.can_access_community_channel(m.channel_id)
    )
  );

drop policy if exists "Moderators review message reports" on public.community_message_reports;
create policy "Moderators review message reports"
  on public.community_message_reports for select to authenticated
  using (
    exists (
      select 1
      from public.community_messages m
      where m.id = message_id
        and public.can_moderate_community_channel(m.channel_id)
    )
  );

drop policy if exists "Moderators update message reports" on public.community_message_reports;
create policy "Moderators update message reports"
  on public.community_message_reports for update to authenticated
  using (
    exists (
      select 1
      from public.community_messages m
      where m.id = message_id
        and public.can_moderate_community_channel(m.channel_id)
    )
  )
  with check (
    exists (
      select 1
      from public.community_messages m
      where m.id = message_id
        and public.can_moderate_community_channel(m.channel_id)
    )
  );

drop policy if exists "Super admins view community reports" on public.community_message_reports;
create policy "Super admins view community reports"
  on public.community_message_reports for select to authenticated
  using (public.is_super_admin());

drop policy if exists "Super admins update community reports" on public.community_message_reports;
create policy "Super admins update community reports"
  on public.community_message_reports for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

revoke all on function public.is_authenticated_community_member(uuid) from public, anon;
revoke all on function public.is_community_admin(uuid) from public, anon;
revoke all on function public.is_community_moderator(uuid) from public, anon;
revoke all on function public.can_access_community_channel(uuid) from public, anon;
revoke all on function public.can_moderate_community_channel(uuid) from public, anon;
revoke all on function public.can_send_community_message(uuid) from public, anon;
revoke all on function public.is_super_admin_with_reported_community_message(uuid) from public, anon;
revoke all on function public.prevent_community_message_identity_change() from public, anon, authenticated;

grant execute on function public.is_authenticated_community_member(uuid) to authenticated;
grant execute on function public.is_community_admin(uuid) to authenticated;
grant execute on function public.is_community_moderator(uuid) to authenticated;
grant execute on function public.can_access_community_channel(uuid) to authenticated;
grant execute on function public.can_moderate_community_channel(uuid) to authenticated;
grant execute on function public.can_send_community_message(uuid) to authenticated;
grant execute on function public.is_super_admin_with_reported_community_message(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
