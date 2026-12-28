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

create or replace function public.can_write_community_channel(target_channel_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select public.can_access_community_channel(target_channel_id)
    and exists (
      select 1
      from public.community_channels ch
      where ch.id = target_channel_id
        and ch.archived_at is null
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

alter table public.community_channels enable row level security;
alter table public.community_channel_members enable row level security;
alter table public.community_messages enable row level security;
alter table public.community_message_reactions enable row level security;
alter table public.community_message_reports enable row level security;
alter table public.community_channel_reads enable row level security;
alter table public.community_chat_notifications enable row level security;

drop policy if exists "Members read accessible community chat channels" on public.community_channels;
create policy "Members read accessible community chat channels"
  on public.community_channels for select to authenticated
  using (public.can_access_community_channel(id));

drop policy if exists "Community admins manage chat channels" on public.community_channels;
create policy "Community admins manage chat channels"
  on public.community_channels for all to authenticated
  using (public.is_community_admin(community_id))
  with check (public.is_community_admin(community_id));

drop policy if exists "Community members read accessible messages" on public.community_messages;
create policy "Community members read accessible messages"
  on public.community_messages for select to authenticated
  using (
    public.can_access_community_channel(channel_id)
    or public.is_super_admin_with_reported_community_message(id)
  );

drop policy if exists "Community members send messages to accessible channels" on public.community_messages;
create policy "Community members send messages to accessible channels"
  on public.community_messages for insert to authenticated
  with check (
    author_id = auth.uid()
    and public.can_send_community_message(channel_id)
  );

revoke all on function public.is_authenticated_community_member(uuid) from public, anon;
revoke all on function public.is_community_admin(uuid) from public, anon;
revoke all on function public.is_community_moderator(uuid) from public, anon;
revoke all on function public.can_access_community_channel(uuid) from public, anon;
revoke all on function public.can_moderate_community_channel(uuid) from public, anon;
revoke all on function public.can_write_community_channel(uuid) from public, anon;
revoke all on function public.can_send_community_message(uuid) from public, anon;

grant execute on function public.is_authenticated_community_member(uuid) to authenticated;
grant execute on function public.is_community_admin(uuid) to authenticated;
grant execute on function public.is_community_moderator(uuid) to authenticated;
grant execute on function public.can_access_community_channel(uuid) to authenticated;
grant execute on function public.can_moderate_community_channel(uuid) to authenticated;
grant execute on function public.can_write_community_channel(uuid) to authenticated;
grant execute on function public.can_send_community_message(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
