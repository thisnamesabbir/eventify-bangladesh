alter table public.communities
  add column if not exists profile_image_url text,
  add column if not exists cover_image_url text,
  add column if not exists category text not null default 'Other',
  add column if not exists tags text[] not null default '{}',
  add column if not exists rules text[] not null default '{}',
  add column if not exists is_discoverable boolean not null default true;

alter table public.profiles
  add column if not exists profile_visibility text not null default 'public'
  check (profile_visibility in ('public', 'followers', 'private'));

grant update (profile_visibility) on public.profiles to authenticated;

drop policy if exists "Authenticated users can view profiles" on public.profiles;
create policy "Users view profiles allowed by privacy"
  on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or (
      account_status = 'active'
      and (
        profile_visibility = 'public'
        or (
          profile_visibility = 'followers'
          and exists (
            select 1 from public.user_follows f
            where f.follower_id = auth.uid() and f.following_id = id
          )
        )
      )
      and not exists (
        select 1 from public.blocked_users b
        where (b.blocker_id = auth.uid() and b.blocked_id = id)
          or (b.blocker_id = id and b.blocked_id = auth.uid())
      )
    )
  );

alter table public.communities
  add constraint communities_profile_image_url_length
    check (profile_image_url is null or char_length(profile_image_url) <= 2048) not valid,
  add constraint communities_cover_image_url_length
    check (cover_image_url is null or char_length(cover_image_url) <= 2048) not valid,
  add constraint communities_category_length
    check (char_length(btrim(category)) between 2 and 80) not valid,
  add constraint communities_tags_length
    check (cardinality(tags) <= 20 and array_position(tags, null) is null) not valid,
  add constraint communities_rules_length
    check (cardinality(rules) <= 20 and array_position(rules, null) is null) not valid;

grant insert (name, slug, description, is_private, owner_id, profile_image_url, cover_image_url, category, tags, rules, is_discoverable)
  on public.communities to authenticated;
grant update (name, slug, description, is_private, profile_image_url, cover_image_url, category, tags, rules, is_discoverable)
  on public.communities to authenticated;

create index if not exists communities_directory_category_idx
  on public.communities (category, created_at desc)
  where status = 'active' and (not is_private or is_discoverable);
create index if not exists communities_directory_tags_idx
  on public.communities using gin (tags)
  where status = 'active' and (not is_private or is_discoverable);

alter table public.posts
  add column if not exists is_pinned boolean not null default false;

alter table public.posts drop constraint if exists posts_category_check;
alter table public.posts add constraint posts_category_check
  check (category in (
    'Programming','Web Development','App Development','Cybersecurity','Ethical Hacking',
    'AI & Machine Learning','Robotics','Electronics','IoT','Software Engineering',
    'Game Development','Gaming','Esports','Technology News','Innovation','Student Projects',
    'Research','Tutorials','Questions & Discussions','Other ICT-related topics'
  ));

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
      and (
        (p.visibility = 'public' and p.community_id is null and public.is_active_account())
        or (
          p.visibility = 'community'
          and p.community_id is not null
          and public.is_active_account()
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

drop policy if exists "Community discovery respects visibility" on public.communities;
create policy "Community discovery respects visibility" on public.communities
  for select to authenticated
  using (
    status = 'active'
    and (not is_private or is_discoverable or public.is_community_member(id))
  );

drop policy if exists "Active users create communities they own" on public.communities;
create policy "Active users create communities they own" on public.communities
  for insert to authenticated
  with check (
    owner_id = auth.uid()
    and public.is_active_account()
    and not is_official
    and status = 'active'
  );

drop policy if exists "Owners and moderators edit communities" on public.communities;
create policy "Owners and moderators edit communities" on public.communities
  for update to authenticated
  using (public.is_community_moderator(id))
  with check (public.is_community_moderator(id) and not is_official);

drop policy if exists "Users request private community membership" on public.community_join_requests;
create policy "Users request private community membership"
  on public.community_join_requests as restrictive for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.is_active_account()
    and exists (
      select 1 from public.communities c
      where c.id = public.community_join_requests.community_id and c.is_private and c.status = 'active'
    )
    and not exists (
      select 1 from public.community_members cm
      where cm.community_id = public.community_join_requests.community_id and cm.user_id = auth.uid()
    )
    and not exists (
      select 1 from public.community_bans b
      where b.community_id = public.community_join_requests.community_id and b.user_id = auth.uid()
    )
  );

grant delete on public.community_join_requests to authenticated;
drop policy if exists "Users cancel their pending community requests" on public.community_join_requests;
create policy "Users cancel their pending community requests"
  on public.community_join_requests for delete to authenticated
  using (user_id = auth.uid() and status = 'pending');

create or replace function public.guard_banned_community_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.community_bans b
    where b.community_id = new.community_id and b.user_id = new.user_id
  ) then
    raise exception using errcode = '42501', message = 'This user is banned from the community.';
  end if;
  return new;
end;
$$;

drop trigger if exists reject_banned_community_members on public.community_members;
create trigger reject_banned_community_members
  before insert on public.community_members
  for each row execute function public.guard_banned_community_membership();
drop trigger if exists reject_banned_community_member_updates on public.community_members;
create trigger reject_banned_community_member_updates
  before update of community_id, user_id on public.community_members
  for each row execute function public.guard_banned_community_membership();
revoke all on function public.guard_banned_community_membership() from public, anon, authenticated;

drop policy if exists "Users can view public posts" on public.posts;
create policy "Users can view public posts"
  on public.posts for select to authenticated
  using (
    not is_moderated
    and visibility = 'public'
    and community_id is null
  );

drop policy if exists "Community members view community posts" on public.posts;
create policy "Community members view community posts"
  on public.posts for select to authenticated
  using (
    visibility = 'community'
    and community_id is not null
    and public.is_community_member(community_id)
    and not is_moderated
  );
drop policy if exists "Restrict post reads to accessible posts" on public.posts;
create policy "Restrict post reads to accessible posts"
  on public.posts as restrictive for select to authenticated
  using (public.can_access_social_post(id));

drop policy if exists "Users can create posts" on public.posts;
create policy "Users can create posts"
  on public.posts for insert to authenticated
  with check (
    auth.uid() = author_id
    and public.is_active_account()
    and not is_moderated
    and not is_featured
    and not is_pinned
    and (
      (visibility = 'public' and community_id is null)
      or (
        visibility = 'community'
        and community_id is not null
        and not exists (select 1 from public.communities c where c.id = community_id and c.is_official)
        and public.is_community_member(community_id)
        and not exists (
          select 1 from public.community_members cm
          where cm.community_id = community_id
            and cm.user_id = auth.uid()
            and cm.muted_until > pg_catalog.now()
        )
      )
    )
  );

drop policy if exists "Community moderators pin posts" on public.posts;
create policy "Community moderators pin posts"
  on public.posts for update to authenticated
  using (
    community_id is not null
    and public.is_community_moderator(community_id)
    and not is_moderated
  )
  with check (
    community_id is not null
    and public.is_community_moderator(community_id)
    and not is_moderated
  );

drop policy if exists "Users can view attachments" on public.post_attachments;
create policy "Users can view attachments"
  on public.post_attachments for select to authenticated
  using (public.can_access_social_post(post_id));
drop policy if exists "Authors can add attachments" on public.post_attachments;
create policy "Authors can add attachments"
  on public.post_attachments for insert to authenticated
  with check (
    exists (
      select 1 from public.posts p
      where p.id = post_id
        and p.author_id = auth.uid()
        and public.can_access_social_post(p.id)
    )
    or exists (
      select 1 from public.posts p
      where p.id = post_id
        and p.author_id = auth.uid()
        and p.visibility = 'community'
        and p.community_id is not null
        and public.is_community_member(p.community_id)
    )
  );
drop policy if exists "Authors can remove attachments" on public.post_attachments;
create policy "Authors can remove attachments"
  on public.post_attachments for delete to authenticated
  using (
    exists (
      select 1 from public.posts p
      where p.id = post_id and p.author_id = auth.uid()
        and (public.can_access_social_post(p.id) or (
          p.visibility = 'community' and public.is_community_member(p.community_id)
        ))
    )
  );

drop policy if exists "Users can view likes" on public.post_likes;
create policy "Users can view likes"
  on public.post_likes for select to authenticated
  using (public.can_access_social_post(post_id));
drop policy if exists "Users can like posts" on public.post_likes;
create policy "Users can like posts"
  on public.post_likes for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.is_active_account()
    and public.can_access_social_post(post_id)
  );
drop policy if exists "Users can view comments" on public.post_comments;
create policy "Users can view comments"
  on public.post_comments for select to authenticated
  using (not is_moderated and public.can_access_social_post(post_id));
drop policy if exists "Users can comment" on public.post_comments;
create policy "Users can comment"
  on public.post_comments for insert to authenticated
  with check (
    author_id = auth.uid()
    and public.is_active_account()
    and not is_moderated
    and public.can_access_social_post(post_id)
    and (
      parent_id is null
      or exists (
        select 1 from public.post_comments parent
        where parent.id = post_comments.parent_id
          and parent.post_id = post_comments.post_id
          and not parent.is_moderated
      )
    )
  );
drop policy if exists "Users can save posts" on public.saved_posts;
create policy "Users can save posts"
  on public.saved_posts for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.is_active_account()
    and public.can_access_social_post(post_id)
  );
drop policy if exists "Users can report posts" on public.post_reports;
create policy "Users can report posts"
  on public.post_reports for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and public.is_active_account()
    and public.can_access_social_post(post_id)
  );

drop policy if exists "Members read post attachment objects" on storage.objects;
create policy "Members read post attachment objects"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'post-attachments'
    and exists (
      select 1 from public.post_attachments pa
      where pa.storage_path = name
        and public.can_access_social_post(pa.post_id)
    )
  );

create or replace function public.protect_social_content_updates()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_super_admin() then
    return new;
  end if;

  if tg_table_name = 'posts' then
    if new.id is distinct from old.id
      or new.author_id is distinct from old.author_id
      or new.visibility is distinct from old.visibility
      or new.community_id is distinct from old.community_id
      or new.is_moderated is distinct from old.is_moderated
      or new.is_featured is distinct from old.is_featured
      or new.is_pinned is distinct from old.is_pinned
      or new.created_at is distinct from old.created_at then
      if not (
        new.is_pinned is distinct from old.is_pinned
        and new.id is not distinct from old.id
        and new.author_id is not distinct from old.author_id
        and new.visibility is not distinct from old.visibility
        and new.community_id is not distinct from old.community_id
        and new.is_moderated is not distinct from old.is_moderated
        and new.is_featured is not distinct from old.is_featured
        and new.created_at is not distinct from old.created_at
        and new.community_id is not null
        and public.is_community_moderator(new.community_id)
      ) then
        raise exception using errcode = '42501', message = 'Post ownership, visibility, and moderation fields cannot be changed.';
      end if;
    end if;
    new.updated_at := pg_catalog.now();
  elsif tg_table_name = 'post_comments' then
    if new.id is distinct from old.id
      or new.post_id is distinct from old.post_id
      or new.author_id is distinct from old.author_id
      or new.parent_id is distinct from old.parent_id
      or new.is_moderated is distinct from old.is_moderated
      or new.created_at is distinct from old.created_at then
      raise exception using errcode = '42501', message = 'Comment ownership, post association, and moderation fields cannot be changed.';
    end if;
    new.updated_at := pg_catalog.now();
  end if;
  return new;
end;
$$;

revoke all on function public.protect_social_content_updates() from public, anon, authenticated;

create or replace function public.get_community_directory_member_counts(target_community_ids uuid[])
returns table (community_id uuid, member_count bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, count(cm.user_id)
  from public.communities c
  left join public.community_members cm on cm.community_id = c.id
  where c.id = any(coalesce(target_community_ids, '{}'::uuid[]))
    and c.status = 'active'
    and (
      not c.is_private
      or c.is_discoverable
      or public.is_community_member(c.id)
    )
  group by c.id;
$$;

revoke all on function public.get_community_directory_member_counts(uuid[]) from public, anon;
grant execute on function public.get_community_directory_member_counts(uuid[]) to authenticated;

create or replace function public.search_community_directory(
  search_term text default '',
  category_filter text default null,
  tag_filter text default null,
  visibility_filter text default 'all',
  sort_by text default 'latest',
  page_size integer default 12,
  page_offset integer default 0
)
returns table (
  id uuid,
  name text,
  slug text,
  description text,
  is_private boolean,
  profile_image_url text,
  cover_image_url text,
  category text,
  tags text[],
  rules text[],
  created_at timestamptz,
  owner_id uuid,
  member_count bigint,
  is_member boolean,
  has_pending_request boolean,
  total_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with visible_communities as (
    select c.*
    from public.communities c
    where auth.uid() is not null
      and public.is_active_account()
      and c.status = 'active'
      and not c.is_official
      and (not c.is_private or c.is_discoverable or public.is_community_member(c.id))
      and (
        coalesce(visibility_filter, 'all') not in ('public', 'private')
        or (visibility_filter = 'private' and c.is_private)
        or (visibility_filter = 'public' and not c.is_private)
      )
      and (coalesce(btrim(search_term), '') = '' or c.name ilike '%' || left(btrim(search_term), 80) || '%')
      and (category_filter is null or c.category = category_filter)
      and (
        tag_filter is null
        or exists (select 1 from unnest(c.tags) tag where lower(tag) = lower(tag_filter))
      )
  ),
  counted as (
    select c.*,
      (select count(*) from public.community_members cm where cm.community_id = c.id) as member_count,
      exists (
        select 1 from public.community_members cm
        where cm.community_id = c.id and cm.user_id = auth.uid()
      ) as is_member,
      exists (
        select 1 from public.community_join_requests r
        where r.community_id = c.id and r.user_id = auth.uid() and r.status = 'pending'
      ) as has_pending_request,
      count(*) over () as total_count
    from visible_communities c
  )
  select c.id, c.name, c.slug, c.description, c.is_private,
    c.profile_image_url, c.cover_image_url, c.category, c.tags, c.rules,
    c.created_at, c.owner_id, c.member_count, c.is_member,
    c.has_pending_request, c.total_count
  from counted c
  order by
    case when sort_by = 'members' then c.member_count end desc nulls last,
    c.created_at desc
  limit greatest(1, least(coalesce(page_size, 12), 50))
  offset greatest(0, coalesce(page_offset, 0));
$$;

revoke all on function public.search_community_directory(text, text, text, text, text, integer, integer) from public, anon;
grant execute on function public.search_community_directory(text, text, text, text, text, integer, integer) to authenticated;

create or replace function public.search_public_people(search_term text, result_limit integer default 20)
returns table (
  id uuid,
  username text,
  full_name text,
  avatar_url text,
  institution text,
  is_following boolean,
  is_friend boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.username, p.full_name, p.avatar_url, p.institution,
    exists (
      select 1 from public.user_follows f
      where f.follower_id = auth.uid() and f.following_id = p.id
    ),
    public.are_friends(p.id)
  from public.profiles p
  where auth.uid() is not null
    and public.is_active_account()
    and p.account_status = 'active'
    and p.id <> auth.uid()
    and p.profile_visibility = 'public'
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = auth.uid() and b.blocked_id = p.id)
        or (b.blocker_id = p.id and b.blocked_id = auth.uid())
    )
    and (
      coalesce(btrim(search_term), '') = ''
      or p.username ilike '%' || left(btrim(search_term), 80) || '%'
      or p.full_name ilike '%' || left(btrim(search_term), 80) || '%'
    )
  order by p.full_name, p.username
  limit greatest(1, least(coalesce(result_limit, 20), 50));
$$;

revoke all on function public.search_public_people(text, integer) from public, anon;
grant execute on function public.search_public_people(text, integer) to authenticated;

create or replace function public.join_public_community(target_community_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '28000', message = 'An active account is required.';
  end if;
  if not exists (
    select 1 from public.communities c
    where c.id = target_community_id
      and not c.is_private
      and c.status = 'active'
  ) then
    raise exception using errcode = '42501', message = 'This community is unavailable.';
  end if;
  if exists (
    select 1 from public.community_bans b
    where b.community_id = target_community_id and b.user_id = auth.uid()
  ) then
    raise exception using errcode = '42501', message = 'You are banned from this community.';
  end if;
  insert into public.community_members (community_id, user_id)
  values (target_community_id, auth.uid())
  on conflict (community_id, user_id) do nothing;
end;
$$;

revoke all on function public.join_public_community(uuid) from public, anon;
grant execute on function public.join_public_community(uuid) to authenticated;

create or replace function public.request_private_community_membership(target_community_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_id uuid;
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception using errcode = '28000', message = 'An active account is required.';
  end if;
  if not exists (
    select 1 from public.communities
    where id = target_community_id
      and is_private
      and status = 'active'
  ) then
    raise exception using errcode = 'P0002', message = 'This private community is unavailable.';
  end if;
  if exists (
    select 1 from public.community_bans
    where community_id = target_community_id and user_id = auth.uid()
  ) then
    raise exception using errcode = '42501', message = 'You are banned from this community.';
  end if;
  if exists (
    select 1 from public.community_members
    where community_id = target_community_id and user_id = auth.uid()
  ) then
    raise exception using errcode = '23505', message = 'You are already a community member.';
  end if;
  insert into public.community_join_requests (community_id, user_id)
  values (target_community_id, auth.uid())
  on conflict (community_id, user_id) do update
  set status = 'pending', responded_at = null, created_at = pg_catalog.now()
  returning id into request_id;
  insert into public.notifications (user_id, actor_id, kind, title, body, href, entity_id)
  select c.owner_id, auth.uid(), 'community_join_request', 'New community join request',
    'A member requested to join your private community.', '/community', c.id
  from public.communities c where c.id = target_community_id;
  return request_id;
end;
$$;

revoke all on function public.request_private_community_membership(uuid) from public, anon;
grant execute on function public.request_private_community_membership(uuid) to authenticated;

create or replace function public.can_access_community_channel(target_channel_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.community_channels ch
    join public.communities c on c.id = ch.community_id
    join public.community_members cm on cm.community_id = ch.community_id and cm.user_id = auth.uid()
    where ch.id = target_channel_id
      and c.status = 'active'
      and public.is_active_account()
      and (
        not ch.is_restricted
        or cm.role in ('owner', 'moderator')
        or exists (
          select 1 from public.community_channel_members ccm
          where ccm.channel_id = ch.id and ccm.user_id = auth.uid()
        )
      )
  );
$$;

revoke all on function public.can_access_community_channel(uuid) from public, anon;
grant execute on function public.can_access_community_channel(uuid) to authenticated;
