alter table public.profiles
  add column if not exists department text,
  add column if not exists district text,
  add column if not exists github_url text,
  add column if not exists linkedin_url text,
  add column if not exists portfolio_url text,
  add column if not exists gaming_interests text[] not null default '{}';

grant update (department, district, github_url, linkedin_url, portfolio_url, gaming_interests)
  on table public.profiles to authenticated;

create table if not exists public.user_follows (
  follower_id uuid not null references auth.users (id) on delete cascade,
  following_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

create index if not exists user_follows_following_idx
  on public.user_follows (following_id, created_at desc);

alter table public.user_follows enable row level security;
revoke all on table public.user_follows from anon, authenticated;
grant select, insert, delete on table public.user_follows to authenticated;

drop policy if exists "Users can view follows" on public.user_follows;
create policy "Users can view follows"
  on public.user_follows for select to authenticated using (true);

drop policy if exists "Users can follow others" on public.user_follows;
create policy "Users can follow others"
  on public.user_follows for insert to authenticated
  with check (auth.uid() = follower_id and follower_id <> following_id);

drop policy if exists "Users can unfollow" on public.user_follows;
create policy "Users can unfollow"
  on public.user_follows for delete to authenticated
  using (auth.uid() = follower_id);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users (id) on delete cascade,
  caption text not null check (char_length(btrim(caption)) between 1 and 5000),
  category text not null default 'Other ICT-related topics'
    check (category in (
      'Programming','Web Development','App Development','Cybersecurity','Ethical Hacking',
      'AI & Machine Learning','Robotics','Electronics','IoT','Software Engineering',
      'Game Development','Gaming','Esports','Technology News','Innovation','Student Projects',
      'Tutorials','Questions & Discussions','Other ICT-related topics'
    )),
  hashtags text[] not null default '{}',
  external_link text check (external_link is null or char_length(external_link) <= 2048),
  visibility text not null default 'public' check (visibility in ('public','followers','community')),
  community_id uuid references public.communities (id) on delete set null,
  is_featured boolean not null default false,
  is_moderated boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists posts_feed_idx on public.posts (created_at desc) where not is_moderated;
create index if not exists posts_author_idx on public.posts (author_id, created_at desc);
create index if not exists posts_category_idx on public.posts (category, created_at desc);
create index if not exists posts_community_idx on public.posts (community_id, created_at desc);
create index if not exists posts_search_idx on public.posts using gin (to_tsvector('simple', caption));

create table if not exists public.post_attachments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  storage_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 255),
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm')),
  file_size bigint not null check (file_size between 1 and 20971520),
  position integer not null default 0 check (position >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.post_likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  parent_id uuid references public.post_comments (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  is_moderated boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists post_comments_post_idx
  on public.post_comments (post_id, created_at asc);

create table if not exists public.saved_posts (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.post_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  status text not null default 'open' check (status in ('open','reviewed','dismissed','actioned')),
  created_at timestamptz not null default now(),
  unique (post_id, reporter_id)
);

alter table public.posts enable row level security;
alter table public.post_attachments enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_comments enable row level security;
alter table public.saved_posts enable row level security;
alter table public.post_reports enable row level security;

revoke all on public.posts, public.post_attachments, public.post_likes, public.post_comments,
  public.saved_posts, public.post_reports from anon, authenticated;
grant select, insert, update, delete on public.posts to authenticated;
grant select, insert, delete on public.post_attachments to authenticated;
grant select, insert, delete on public.post_likes to authenticated;
grant select, insert, update, delete on public.post_comments to authenticated;
grant select, insert, delete on public.saved_posts to authenticated;
grant select, insert on public.post_reports to authenticated;

drop policy if exists "Users can view public posts" on public.posts;
create policy "Users can view public posts"
  on public.posts for select to authenticated
  using (not is_moderated and visibility = 'public');

drop policy if exists "Users can create posts" on public.posts;
create policy "Users can create posts"
  on public.posts for insert to authenticated
  with check (auth.uid() = author_id);

drop policy if exists "Authors can edit their posts" on public.posts;
create policy "Authors can edit their posts"
  on public.posts for update to authenticated
  using (auth.uid() = author_id)
  with check (auth.uid() = author_id);

drop policy if exists "Authors can delete their posts" on public.posts;
create policy "Authors can delete their posts"
  on public.posts for delete to authenticated
  using (auth.uid() = author_id);

drop policy if exists "Users can view attachments" on public.post_attachments;
create policy "Users can view attachments"
  on public.post_attachments for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id and p.visibility = 'public'));

drop policy if exists "Authors can add attachments" on public.post_attachments;
create policy "Authors can add attachments"
  on public.post_attachments for insert to authenticated
  with check (exists (select 1 from public.posts p where p.id = post_id and p.author_id = auth.uid()));

drop policy if exists "Authors can remove attachments" on public.post_attachments;
create policy "Authors can remove attachments"
  on public.post_attachments for delete to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id and p.author_id = auth.uid()));

drop policy if exists "Users can view likes" on public.post_likes;
create policy "Users can view likes" on public.post_likes for select to authenticated using (true);
drop policy if exists "Users can like posts" on public.post_likes;
create policy "Users can like posts"
  on public.post_likes for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users can unlike posts" on public.post_likes;
create policy "Users can unlike posts"
  on public.post_likes for delete to authenticated using (auth.uid() = user_id);

drop policy if exists "Users can view comments" on public.post_comments;
create policy "Users can view comments"
  on public.post_comments for select to authenticated using (not is_moderated);
drop policy if exists "Users can comment" on public.post_comments;
create policy "Users can comment"
  on public.post_comments for insert to authenticated with check (auth.uid() = author_id);
drop policy if exists "Authors can edit comments" on public.post_comments;
create policy "Authors can edit comments"
  on public.post_comments for update to authenticated
  using (auth.uid() = author_id) with check (auth.uid() = author_id);
drop policy if exists "Authors can delete comments" on public.post_comments;
create policy "Authors can delete comments"
  on public.post_comments for delete to authenticated using (auth.uid() = author_id);

drop policy if exists "Users can view saved posts" on public.saved_posts;
create policy "Users can view saved posts"
  on public.saved_posts for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Users can save posts" on public.saved_posts;
create policy "Users can save posts"
  on public.saved_posts for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users can unsave posts" on public.saved_posts;
create policy "Users can unsave posts"
  on public.saved_posts for delete to authenticated using (auth.uid() = user_id);

drop policy if exists "Users can report posts" on public.post_reports;
create policy "Users can report posts"
  on public.post_reports for insert to authenticated with check (auth.uid() = reporter_id);
drop policy if exists "Users can view own reports" on public.post_reports;
create policy "Users can view own reports"
  on public.post_reports for select to authenticated using (auth.uid() = reporter_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'post-attachments',
  'post-attachments',
  false,
  20971520,
  array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm']
) on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Post attachment public read" on storage.objects;

drop policy if exists "Users can upload post attachments" on storage.objects;
create policy "Users can upload post attachments"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'post-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can delete own post attachments" on storage.objects;
create policy "Users can delete own post attachments"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'post-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Privileged roles must belong to active accounts.
create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and public.is_active_account()
    and exists (
      select 1 from public.user_roles ur
      where ur.user_id = auth.uid() and ur.role = 'super_admin'
    );
$$;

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
      select 1 from public.user_roles
      where user_id = auth.uid() and role in ('admin', 'super_admin')
    );
$$;

drop policy if exists "Super admins can update posts" on public.posts;
create policy "Super admins can update posts"
  on public.posts for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "Super admins can delete posts" on public.posts;
create policy "Super admins can delete posts"
  on public.posts for delete to authenticated
  using (public.is_super_admin());

drop policy if exists "Super admins can view reports" on public.post_reports;
create policy "Super admins can view reports"
  on public.post_reports for select to authenticated
  using (public.is_super_admin());

drop policy if exists "Super admins can moderate comments" on public.post_comments;
create policy "Super admins can moderate comments"
  on public.post_comments for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "Super admins can delete comments" on public.post_comments;
create policy "Super admins can delete comments"
  on public.post_comments for delete to authenticated
  using (public.is_super_admin());

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_request_accepted', 'direct_message',
  'team_join_request', 'team_join_accepted', 'team_invitation',
  'community_invitation', 'community_join_request', 'community_join_approved', 'community_join_rejected',
  'event_registration', 'event_update', 'event_approved', 'event_rejected',
  'official_announcement', 'new_follower', 'post_like', 'post_comment', 'post_reply'
));

create table if not exists public.community_join_requests (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (community_id, user_id)
);

create index if not exists community_join_requests_pending_idx
  on public.community_join_requests (community_id, created_at desc) where status = 'pending';

alter table public.community_join_requests enable row level security;
revoke all on table public.community_join_requests from anon, authenticated;
grant select, insert on table public.community_join_requests to authenticated;

drop policy if exists "Users view own community requests" on public.community_join_requests;
create policy "Users view own community requests"
  on public.community_join_requests for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Community moderators view join requests" on public.community_join_requests;
create policy "Community moderators view join requests"
  on public.community_join_requests for select to authenticated
  using (public.is_community_moderator(community_id));

drop policy if exists "Users request private community membership" on public.community_join_requests;
create policy "Users request private community membership"
  on public.community_join_requests for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (select 1 from public.communities c where c.id = community_id and c.is_private)
  );

create or replace function public.request_private_community_membership(target_community_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_id uuid;
begin
  if auth.uid() is null then raise exception using errcode = '28000', message = 'Authentication is required.'; end if;
  if not exists (
    select 1 from public.communities
    where id = target_community_id and is_private and status = 'active'
  ) then raise exception using errcode = 'P0002', message = 'This private community is unavailable.'; end if;
  if exists (select 1 from public.community_bans where community_id = target_community_id and user_id = auth.uid()) then
    raise exception using errcode = '42501', message = 'You are banned from this community.';
  end if;
  if exists (select 1 from public.community_members where community_id = target_community_id and user_id = auth.uid()) then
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

create or replace function public.respond_private_community_membership(target_request_id uuid, approve_request boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_row public.community_join_requests%rowtype;
begin
  select * into request_row from public.community_join_requests where id = target_request_id for update;
  if request_row.id is null then raise exception using errcode = 'P0002', message = 'Join request not found.'; end if;
  if not public.is_community_moderator(request_row.community_id) then
    raise exception using errcode = '42501', message = 'Only community moderators can respond.';
  end if;
  update public.community_join_requests
  set status = case when approve_request then 'approved' else 'rejected' end,
      responded_at = pg_catalog.now()
  where id = target_request_id;
  if approve_request then
    insert into public.community_members (community_id, user_id, role)
    values (request_row.community_id, request_row.user_id, 'member')
    on conflict (community_id, user_id) do nothing;
  end if;
  insert into public.notifications (user_id, actor_id, kind, title, body, href, entity_id)
  select request_row.user_id, auth.uid(),
    case when approve_request then 'community_join_approved' else 'community_join_rejected' end,
    case when approve_request then 'Community join request approved' else 'Community join request rejected' end,
    case when approve_request then 'You can now join the community conversation.' else 'The community moderators declined your request.' end,
    '/community', request_row.community_id;
end;
$$;

revoke all on function public.request_private_community_membership(uuid) from public, anon;
revoke all on function public.respond_private_community_membership(uuid, boolean) from public, anon;
grant execute on function public.request_private_community_membership(uuid) to authenticated;
grant execute on function public.respond_private_community_membership(uuid, boolean) to authenticated;

create or replace function public.notify_social_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  post_author uuid;
  post_caption text;
begin
  if tg_table_name = 'user_follows' then
    insert into public.notifications (user_id, actor_id, kind, title, body, href)
    values (new.following_id, new.follower_id, 'new_follower', 'New follower', 'A member started following you.', '/feed')
    on conflict do nothing;
  elsif tg_table_name = 'post_likes' then
    select author_id, caption into post_author, post_caption from public.posts where id = new.post_id;
    if post_author is not null and post_author <> new.user_id then
      insert into public.notifications (user_id, actor_id, kind, title, body, href, entity_id)
      values (post_author, new.user_id, 'post_like', 'Someone liked your post', left(post_caption, 120), '/feed', new.post_id);
    end if;
  elsif tg_table_name = 'post_comments' then
    select author_id, caption into post_author, post_caption from public.posts where id = new.post_id;
    if post_author is not null and post_author <> new.author_id then
      insert into public.notifications (user_id, actor_id, kind, title, body, href, entity_id)
      values (post_author, new.author_id,
        case when new.parent_id is null then 'post_comment' else 'post_reply' end,
        case when new.parent_id is null then 'New comment on your post' else 'New reply to your comment' end,
        left(new.body, 120), '/feed', new.post_id);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists notify_follow on public.user_follows;
create trigger notify_follow
after insert on public.user_follows
for each row execute function public.notify_social_activity();

drop trigger if exists notify_post_like on public.post_likes;
create trigger notify_post_like
after insert on public.post_likes
for each row execute function public.notify_social_activity();

drop trigger if exists notify_post_comment on public.post_comments;
create trigger notify_post_comment
after insert on public.post_comments
for each row execute function public.notify_social_activity();

create or replace function public.moderate_social_content(
  content_type text,
  content_id uuid,
  action text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_super_admin() then
    raise exception using errcode = '42501', message = 'Super administrator access is required.';
  end if;
  if content_type = 'post' and action = 'moderate' then
    update public.posts set is_moderated = true, updated_at = pg_catalog.now() where id = content_id;
  elsif content_type = 'post' and action = 'restore' then
    update public.posts set is_moderated = false, updated_at = pg_catalog.now() where id = content_id;
  elsif content_type = 'post' and action = 'delete' then
    delete from public.posts where id = content_id;
  elsif content_type = 'comment' and action = 'moderate' then
    update public.post_comments set is_moderated = true, updated_at = pg_catalog.now() where id = content_id;
  elsif content_type = 'comment' and action = 'delete' then
    delete from public.post_comments where id = content_id;
  elsif content_type = 'report' then
    update public.post_reports
    set status = case when action = 'dismiss' then 'dismissed' when action = 'action' then 'actioned' else 'reviewed' end
    where id = content_id;
  else
    raise exception using errcode = '22023', message = 'Unsupported social moderation action.';
  end if;
end;
$$;

revoke all on function public.moderate_social_content(text, uuid, text) from public, anon;
grant execute on function public.moderate_social_content(text, uuid, text) to authenticated;
