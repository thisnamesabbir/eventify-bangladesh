-- Pre-deployment security patch:
-- 1. Harden private community membership approval and moderator checks.
-- 2. Add narrowly scoped Super Admin moderation visibility RPCs without weakening posts RLS,
--    and enforce user block restrictions in can_access_social_post.
-- 3. Prevent self-deletion/leaving of EVENTIFY OFFICIAL membership (including Super Admins)
--    while preserving legitimate Super Admin moderation of other members.

create or replace function public.is_community_moderator(target_community_id uuid)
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
      from public.community_members cm
      join public.communities c on c.id = cm.community_id and c.status = 'active'
      where cm.community_id = target_community_id
        and cm.user_id = auth.uid()
        and cm.role in ('owner', 'moderator')
    );
$$;

revoke all on function public.is_community_moderator(uuid) from public, anon;
grant execute on function public.is_community_moderator(uuid) to authenticated;

create or replace function public.respond_private_community_membership(
  target_request_id uuid,
  approve_request boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_row public.community_join_requests%rowtype;
  community_row public.communities%rowtype;
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '28000', message = 'An active account is required.';
  end if;

  select * into request_row
  from public.community_join_requests
  where id = target_request_id
  for update;

  if request_row.id is null then
    raise exception using errcode = 'P0002', message = 'Join request not found.';
  end if;

  if not public.is_community_moderator(request_row.community_id) then
    raise exception using errcode = '42501', message = 'Only active community moderators can respond.';
  end if;

  select * into community_row
  from public.communities
  where id = request_row.community_id
  for share;

  if community_row.id is null or community_row.status <> 'active' then
    raise exception using errcode = 'P0002', message = 'This community is unavailable.';
  end if;

  if not community_row.is_private then
    raise exception using errcode = '42501', message = 'This community is not private.';
  end if;

  if request_row.status <> 'pending' then
    raise exception using errcode = '22023', message = 'Only pending join requests can be processed.';
  end if;

  if approve_request then
    if not exists (
      select 1
      from public.profiles p
      where p.id = request_row.user_id
        and p.account_status = 'active'
    ) then
      raise exception using errcode = '42501', message = 'Only active user accounts can be approved.';
    end if;

    if exists (
      select 1
      from public.community_bans b
      where b.community_id = request_row.community_id
        and b.user_id = request_row.user_id
    ) then
      raise exception using errcode = '42501', message = 'This user is banned from the community.';
    end if;

    if exists (
      select 1
      from public.community_members cm
      where cm.community_id = request_row.community_id
        and cm.user_id = request_row.user_id
    ) then
      raise exception using errcode = '23505', message = 'This user is already a community member.';
    end if;
  end if;

  update public.community_join_requests
  set status = case when approve_request then 'approved' else 'rejected' end,
      responded_at = pg_catalog.now()
  where id = target_request_id
    and status = 'pending';

  if not found then
    raise exception using errcode = '22023', message = 'Only pending join requests can be processed.';
  end if;

  if approve_request then
    insert into public.community_members (community_id, user_id, role)
    values (request_row.community_id, request_row.user_id, 'member')
    on conflict (community_id, user_id) do nothing;
  end if;

  insert into public.notifications (user_id, actor_id, kind, title, body, href, entity_id)
  values (
    request_row.user_id,
    auth.uid(),
    case when approve_request then 'community_join_approved' else 'community_join_rejected' end,
    case when approve_request then 'Community join request approved' else 'Community join request rejected' end,
    case when approve_request then 'You can now join the community conversation.' else 'The community moderators declined your request.' end,
    '/community',
    request_row.community_id
  );
end;
$$;

revoke all on function public.respond_private_community_membership(uuid, boolean) from public, anon;
grant execute on function public.respond_private_community_membership(uuid, boolean) to authenticated;

create or replace function public.can_access_social_post(target_post_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.posts p
    where p.id = target_post_id
      and not p.is_moderated
      and public.is_active_account()
      and not exists (
        select 1
        from public.blocked_users b
        where (b.blocker_id = auth.uid() and b.blocked_id = p.author_id)
          or (b.blocker_id = p.author_id and b.blocked_id = auth.uid())
      )
      and (
        (p.visibility = 'public' and p.community_id is null)
        or (
          p.visibility = 'community'
          and p.community_id is not null
          and exists (
            select 1 from public.communities c
            where c.id = p.community_id and c.status = 'active'
          )
          and public.is_community_member(p.community_id)
        )
      )
  );
$$;

revoke all on function public.can_access_social_post(uuid) from public, anon;
grant execute on function public.can_access_social_post(uuid) to authenticated;

create or replace function public.admin_list_moderation_posts(
  include_reported boolean default true,
  page_size integer default 50,
  page_offset integer default 0
)
returns table (
  id uuid,
  author_id uuid,
  author_username text,
  author_full_name text,
  caption text,
  category text,
  visibility text,
  community_id uuid,
  community_name text,
  is_moderated boolean,
  report_count bigint,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_super_admin() then
    raise exception using errcode = '42501', message = 'Super administrator access is required.';
  end if;

  return query
  select
    p.id,
    p.author_id,
    pr.username as author_username,
    pr.full_name as author_full_name,
    p.caption,
    p.category,
    p.visibility,
    p.community_id,
    c.name as community_name,
    p.is_moderated,
    (
      select count(*)
      from public.post_reports r
      where r.post_id = p.id
    ) as report_count,
    p.created_at,
    p.updated_at
  from public.posts p
  left join public.profiles pr on pr.id = p.author_id
  left join public.communities c on c.id = p.community_id
  where p.is_moderated
    or (
      coalesce(include_reported, true)
      and exists (
        select 1
        from public.post_reports r
        where r.post_id = p.id
      )
    )
  order by p.updated_at desc, p.created_at desc
  limit greatest(1, least(coalesce(page_size, 50), 100))
  offset greatest(0, coalesce(page_offset, 0));
end;
$$;

revoke all on function public.admin_list_moderation_posts(boolean, integer, integer) from public, anon;
grant execute on function public.admin_list_moderation_posts(boolean, integer, integer) to authenticated;

create or replace function public.admin_inspect_moderated_post(target_post_id uuid)
returns table (
  id uuid,
  author_id uuid,
  caption text,
  category text,
  visibility text,
  community_id uuid,
  is_moderated boolean,
  is_featured boolean,
  is_pinned boolean,
  report_count bigint,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_super_admin() then
    raise exception using errcode = '42501', message = 'Super administrator access is required.';
  end if;

  return query
  select
    p.id,
    p.author_id,
    p.caption,
    p.category,
    p.visibility,
    p.community_id,
    p.is_moderated,
    p.is_featured,
    p.is_pinned,
    (
      select count(*)
      from public.post_reports r
      where r.post_id = p.id
    ) as report_count,
    p.created_at,
    p.updated_at
  from public.posts p
  where p.id = target_post_id
    and (
      p.is_moderated
      or p.visibility = 'community'
      or exists (
        select 1
        from public.post_reports r
        where r.post_id = p.id
      )
    );
end;
$$;

revoke all on function public.admin_inspect_moderated_post(uuid) from public, anon;
grant execute on function public.admin_inspect_moderated_post(uuid) to authenticated;

drop policy if exists "Only super admins remove official community members" on public.community_members;
create policy "Only super admins remove official community members"
  on public.community_members as restrictive for delete to authenticated
  using (
    not exists (
      select 1 from public.communities c
      where c.id = community_id and c.is_official
    )
    or (
      public.is_super_admin()
      and user_id <> auth.uid()
      and role <> 'owner'
    )
  );

create or replace function public.guard_official_community_membership_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.communities c
    where c.id = old.community_id
      and c.is_official
  ) then
    if old.role = 'owner' then
      raise exception using errcode = '42501', message = 'The official community owner membership cannot be removed.';
    end if;

    if auth.uid() is not null and old.user_id = auth.uid() then
      raise exception using errcode = '42501', message = 'Members cannot leave or self-delete their official community membership.';
    end if;

    if auth.uid() is not null and not public.is_super_admin() then
      raise exception using errcode = '42501', message = 'Only an active Super Admin can remove official community members.';
    end if;
  end if;

  return old;
end;
$$;

revoke all on function public.guard_official_community_membership_delete() from public, anon, authenticated;

drop trigger if exists guard_official_community_membership_delete on public.community_members;
create trigger guard_official_community_membership_delete
  before delete on public.community_members
  for each row execute function public.guard_official_community_membership_delete();
