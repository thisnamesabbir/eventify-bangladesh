begin;

create table if not exists public.user_follows (
  follower_id uuid not null references auth.users (id) on delete cascade,
  following_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

create index if not exists user_follows_following_idx
  on public.user_follows (following_id, created_at desc);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users (id) on delete cascade,
  caption text not null check (char_length(btrim(caption)) between 1 and 5000),
  category text not null default 'Other ICT-related topics'
    check (category in (
      'Programming','Web Development','App Development','Cybersecurity','Ethical Hacking',
      'AI & Machine Learning','Robotics','Electronics','IoT','Software Engineering',
      'Game Development','Gaming','Esports','Technology News','Innovation','Student Projects',
      'Research','Tutorials','Questions & Discussions','Other ICT-related topics'
    )),
  hashtags text[] not null default '{}',
  external_link text check (external_link is null or char_length(external_link) <= 2048),
  visibility text not null default 'public' check (visibility in ('public','followers','community')),
  community_id uuid references public.communities (id) on delete set null,
  is_featured boolean not null default false,
  is_pinned boolean not null default false,
  is_moderated boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.posts
  add column if not exists is_pinned boolean not null default false;
alter table public.posts drop constraint if exists posts_category_check;
alter table public.posts add constraint posts_category_check check (category in (
  'Programming','Web Development','App Development','Cybersecurity','Ethical Hacking',
  'AI & Machine Learning','Robotics','Electronics','IoT','Software Engineering',
  'Game Development','Gaming','Esports','Technology News','Innovation','Student Projects',
  'Research','Tutorials','Questions & Discussions','Other ICT-related topics'
)) not valid;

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

create index if not exists post_attachments_post_position_idx
  on public.post_attachments (post_id, position, created_at);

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
create index if not exists post_comments_parent_idx
  on public.post_comments (parent_id, created_at asc) where parent_id is not null;

create table if not exists public.saved_posts (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create index if not exists saved_posts_user_created_idx
  on public.saved_posts (user_id, created_at desc);

create table if not exists public.post_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  status text not null default 'open' check (status in ('open','reviewed','dismissed','actioned')),
  created_at timestamptz not null default now(),
  unique (post_id, reporter_id)
);

create index if not exists post_reports_status_created_idx
  on public.post_reports (status, created_at desc);

create or replace function public.can_access_social_post(target_post_id uuid)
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
      from public.posts p
      where p.id = target_post_id
        and not p.is_moderated
        and not exists (
          select 1 from public.blocked_users b
          where (b.blocker_id = auth.uid() and b.blocked_id = p.author_id)
             or (b.blocker_id = p.author_id and b.blocked_id = auth.uid())
        )
        and (
          (p.visibility = 'public' and p.community_id is null)
          or (
            p.visibility = 'community'
            and p.community_id is not null
            and public.is_community_member(p.community_id)
          )
        )
    );
$$;

revoke all on function public.can_access_social_post(uuid) from public, anon;
grant execute on function public.can_access_social_post(uuid) to authenticated;

alter table public.user_follows enable row level security;
alter table public.posts enable row level security;
alter table public.post_attachments enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_comments enable row level security;
alter table public.saved_posts enable row level security;
alter table public.post_reports enable row level security;

revoke all on public.user_follows, public.posts, public.post_attachments, public.post_likes,
  public.post_comments, public.saved_posts, public.post_reports from anon, authenticated;
grant select, insert, delete on public.user_follows to authenticated;
grant select, insert, update, delete on public.posts to authenticated;
grant select, insert, delete on public.post_attachments, public.post_likes to authenticated;
grant select, insert, update, delete on public.post_comments to authenticated;
grant select, insert, delete on public.saved_posts to authenticated;
grant select, insert on public.post_reports to authenticated;

-- Remove permissive policies from the historical Social core before applying the
-- consolidated access rules. These drops are safe when those policies are absent.
drop policy if exists "Users can view follows" on public.user_follows;
drop policy if exists "Users can follow others" on public.user_follows;
drop policy if exists "Users can unfollow" on public.user_follows;
drop policy if exists "Users can view public posts" on public.posts;
drop policy if exists "Users can create posts" on public.posts;
drop policy if exists "Authors can edit their posts" on public.posts;
drop policy if exists "Authors can delete their posts" on public.posts;
drop policy if exists "Community members view community posts" on public.posts;
drop policy if exists "Restrict post reads to accessible posts" on public.posts;
drop policy if exists "Super admins can update posts" on public.posts;
drop policy if exists "Super admins can delete posts" on public.posts;
drop policy if exists "Users can view attachments" on public.post_attachments;
drop policy if exists "Authors can add attachments" on public.post_attachments;
drop policy if exists "Authors can remove attachments" on public.post_attachments;
drop policy if exists "Users can view likes" on public.post_likes;
drop policy if exists "Users can like posts" on public.post_likes;
drop policy if exists "Users can unlike posts" on public.post_likes;
drop policy if exists "Users can view comments" on public.post_comments;
drop policy if exists "Users can comment" on public.post_comments;
drop policy if exists "Authors can edit comments" on public.post_comments;
drop policy if exists "Authors can delete comments" on public.post_comments;
drop policy if exists "Super admins can moderate comments" on public.post_comments;
drop policy if exists "Super admins can delete comments" on public.post_comments;
drop policy if exists "Users can view saved posts" on public.saved_posts;
drop policy if exists "Users can save posts" on public.saved_posts;
drop policy if exists "Users can unsave posts" on public.saved_posts;
drop policy if exists "Users can report posts" on public.post_reports;
drop policy if exists "Users can view own reports" on public.post_reports;
drop policy if exists "Super admins can view reports" on public.post_reports;

create policy "Members can view follow relationships"
  on public.user_follows for select to authenticated using (auth.uid() is not null);
create policy "Active members can follow unblocked users"
  on public.user_follows for insert to authenticated
  with check (
    auth.uid() = follower_id
    and follower_id <> following_id
    and public.is_active_account()
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = follower_id and b.blocked_id = following_id)
         or (b.blocker_id = following_id and b.blocked_id = follower_id)
    )
  );
create policy "Members can remove their own follows"
  on public.user_follows for delete to authenticated using (auth.uid() = follower_id);

create policy "Members can view accessible posts"
  on public.posts for select to authenticated using (public.can_access_social_post(id));
create policy "Active members can create public or community posts"
  on public.posts for insert to authenticated
  with check (
    auth.uid() = author_id
    and public.is_active_account()
    and not is_moderated and not is_featured and not is_pinned
    and (
      (visibility = 'public' and community_id is null)
      or (visibility = 'community' and community_id is not null and public.is_community_member(community_id))
    )
  );
create policy "Authors can edit accessible posts"
  on public.posts for update to authenticated
  using (auth.uid() = author_id and not is_moderated and public.can_access_social_post(id))
  with check (auth.uid() = author_id and not is_moderated);
create policy "Authors can delete posts"
  on public.posts for delete to authenticated using (auth.uid() = author_id);
create policy "Super admins can update posts"
  on public.posts for update to authenticated using (public.is_super_admin())
  with check (public.is_super_admin());
create policy "Super admins can delete posts"
  on public.posts for delete to authenticated using (public.is_super_admin());

create policy "Members can view accessible post attachments"
  on public.post_attachments for select to authenticated using (public.can_access_social_post(post_id));
create policy "Authors can attach media to their posts"
  on public.post_attachments for insert to authenticated
  with check (
    exists (
      select 1 from public.posts p
      where p.id = post_id and p.author_id = auth.uid()
        and (public.can_access_social_post(p.id)
          or (p.visibility = 'community' and public.is_community_member(p.community_id)))
    )
  );
create policy "Authors can remove their post attachments"
  on public.post_attachments for delete to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id and p.author_id = auth.uid()));

create policy "Members can view reactions on accessible posts"
  on public.post_likes for select to authenticated using (public.can_access_social_post(post_id));
create policy "Active members can like accessible posts"
  on public.post_likes for insert to authenticated
  with check (user_id = auth.uid() and public.is_active_account() and public.can_access_social_post(post_id));
create policy "Members can remove their own likes"
  on public.post_likes for delete to authenticated using (user_id = auth.uid());

create policy "Members can view comments on accessible posts"
  on public.post_comments for select to authenticated
  using (not is_moderated and public.can_access_social_post(post_id));
create policy "Active members can comment on accessible posts"
  on public.post_comments for insert to authenticated
  with check (
    author_id = auth.uid() and public.is_active_account() and not is_moderated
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
create policy "Authors can edit their comments"
  on public.post_comments for update to authenticated
  using (author_id = auth.uid() and not is_moderated)
  with check (author_id = auth.uid() and not is_moderated);
create policy "Authors can delete their comments"
  on public.post_comments for delete to authenticated using (author_id = auth.uid());
create policy "Super admins can moderate comments"
  on public.post_comments for update to authenticated using (public.is_super_admin())
  with check (public.is_super_admin());
create policy "Super admins can delete comments"
  on public.post_comments for delete to authenticated using (public.is_super_admin());

create policy "Members can view their saved posts"
  on public.saved_posts for select to authenticated using (user_id = auth.uid());
create policy "Members can save accessible posts"
  on public.saved_posts for insert to authenticated
  with check (user_id = auth.uid() and public.is_active_account() and public.can_access_social_post(post_id));
create policy "Members can unsave their posts"
  on public.saved_posts for delete to authenticated using (user_id = auth.uid());

create policy "Members can report accessible posts"
  on public.post_reports for insert to authenticated
  with check (reporter_id = auth.uid() and public.is_active_account() and public.can_access_social_post(post_id));
create policy "Super admins can view post reports"
  on public.post_reports for select to authenticated using (public.is_super_admin());

create or replace function public.protect_social_content_updates()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_super_admin() then return new; end if;
  if tg_table_name = 'posts' then
    if new.id is distinct from old.id
      or new.author_id is distinct from old.author_id
      or new.visibility is distinct from old.visibility
      or new.community_id is distinct from old.community_id
      or new.is_moderated is distinct from old.is_moderated
      or new.is_featured is distinct from old.is_featured
      or new.is_pinned is distinct from old.is_pinned
      or new.created_at is distinct from old.created_at then
      raise exception using errcode = '42501', message = 'Post ownership and access fields cannot be changed.';
    end if;
    new.updated_at := pg_catalog.now();
  elsif tg_table_name = 'post_comments' then
    if new.id is distinct from old.id
      or new.post_id is distinct from old.post_id
      or new.author_id is distinct from old.author_id
      or new.parent_id is distinct from old.parent_id
      or new.is_moderated is distinct from old.is_moderated
      or new.created_at is distinct from old.created_at then
      raise exception using errcode = '42501', message = 'Comment ownership and parent fields cannot be changed.';
    end if;
    new.updated_at := pg_catalog.now();
  end if;
  return new;
end;
$$;
revoke all on function public.protect_social_content_updates() from public, anon, authenticated;
drop trigger if exists protect_social_post_updates on public.posts;
create trigger protect_social_post_updates before update on public.posts
  for each row execute function public.protect_social_content_updates();
drop trigger if exists protect_social_comment_updates on public.post_comments;
create trigger protect_social_comment_updates before update on public.post_comments
  for each row execute function public.protect_social_content_updates();

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request','friend_request_accepted','direct_message',
  'team_join_request','team_join_accepted','team_invitation',
  'community_invitation','community_join_request','community_join_approved','community_join_rejected',
  'event_registration','event_update','event_approved','event_rejected',
  'official_announcement','new_follower','post_like','post_comment','post_reply'
));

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
    values (new.following_id, new.follower_id, 'new_follower', 'New follower', 'A member started following you.', '/feed');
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
revoke all on function public.notify_social_activity() from public, anon, authenticated;
drop trigger if exists notify_follow on public.user_follows;
create trigger notify_follow after insert on public.user_follows
  for each row execute function public.notify_social_activity();
drop trigger if exists notify_post_like on public.post_likes;
create trigger notify_post_like after insert on public.post_likes
  for each row execute function public.notify_social_activity();
drop trigger if exists notify_post_comment on public.post_comments;
create trigger notify_post_comment after insert on public.post_comments
  for each row execute function public.notify_social_activity();

create or replace function public.moderate_social_content(content_type text, content_id uuid, action text)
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
    raise exception using errcode = '22023', message = 'Unsupported moderation action.';
  end if;
end;
$$;
revoke all on function public.moderate_social_content(text, uuid, text) from public, anon;
grant execute on function public.moderate_social_content(text, uuid, text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-attachments','post-attachments',false,20971520,
  array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Post attachment public read" on storage.objects;
drop policy if exists "Users can upload post attachments" on storage.objects;
drop policy if exists "Users can delete own post attachments" on storage.objects;
drop policy if exists "Members read post attachment objects" on storage.objects;
create policy "Members read authorized post attachment objects"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'post-attachments'
    and exists (
      select 1 from public.post_attachments pa
      where pa.storage_path = name and public.can_access_social_post(pa.post_id)
    )
  );
create policy "Authors upload own post attachment objects"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'post-attachments' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Authors delete own post attachment objects"
  on storage.objects for delete to authenticated
  using (bucket_id = 'post-attachments' and (storage.foldername(name))[1] = auth.uid()::text);

notify pgrst, 'reload schema';
commit;
