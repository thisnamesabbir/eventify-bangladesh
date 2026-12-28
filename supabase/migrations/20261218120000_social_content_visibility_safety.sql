drop policy if exists "Users can create posts" on public.posts;
create policy "Users can create posts"
  on public.posts for insert to authenticated
  with check (
    auth.uid() = author_id
    and public.is_active_account()
    and visibility = 'public'
    and community_id is null
    and not is_moderated
    and not is_featured
  );

drop policy if exists "Authors can edit their posts" on public.posts;
create policy "Authors can edit their posts"
  on public.posts for update to authenticated
  using (auth.uid() = author_id and not is_moderated)
  with check (auth.uid() = author_id and not is_moderated);

drop policy if exists "Users can view likes" on public.post_likes;
create policy "Users can view likes"
  on public.post_likes for select to authenticated
  using (
    exists (
      select 1
      from public.posts p
      where p.id = post_id
        and p.visibility = 'public'
        and not p.is_moderated
    )
  );

drop policy if exists "Users can like posts" on public.post_likes;
create policy "Users can like posts"
  on public.post_likes for insert to authenticated
  with check (
    auth.uid() = user_id
    and public.is_active_account()
    and exists (
      select 1
      from public.posts p
      where p.id = post_id
        and p.visibility = 'public'
        and not p.is_moderated
    )
  );

drop policy if exists "Users can view comments" on public.post_comments;
create policy "Users can view comments"
  on public.post_comments for select to authenticated
  using (
    not is_moderated
    and exists (
      select 1
      from public.posts p
      where p.id = post_id
        and p.visibility = 'public'
        and not p.is_moderated
    )
  );

drop policy if exists "Users can comment" on public.post_comments;
create policy "Users can comment"
  on public.post_comments for insert to authenticated
  with check (
    auth.uid() = author_id
    and public.is_active_account()
    and not is_moderated
    and exists (
      select 1
      from public.posts p
      where p.id = post_id
        and p.visibility = 'public'
        and not p.is_moderated
    )
    and (
      parent_id is null
      or exists (
        select 1
        from public.post_comments parent
        where parent.id = post_comments.parent_id
          and parent.post_id = post_comments.post_id
          and not parent.is_moderated
      )
    )
  );

drop policy if exists "Authors can edit comments" on public.post_comments;
create policy "Authors can edit comments"
  on public.post_comments for update to authenticated
  using (auth.uid() = author_id and not is_moderated)
  with check (auth.uid() = author_id and not is_moderated);

drop policy if exists "Users can save posts" on public.saved_posts;
create policy "Users can save posts"
  on public.saved_posts for insert to authenticated
  with check (
    auth.uid() = user_id
    and public.is_active_account()
    and exists (
      select 1
      from public.posts p
      where p.id = post_id
        and p.visibility = 'public'
        and not p.is_moderated
    )
  );

drop policy if exists "Users can report posts" on public.post_reports;
create policy "Users can report posts"
  on public.post_reports for insert to authenticated
  with check (
    auth.uid() = reporter_id
    and public.is_active_account()
    and exists (
      select 1
      from public.posts p
      where p.id = post_id
        and p.visibility = 'public'
        and not p.is_moderated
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
      or new.created_at is distinct from old.created_at then
      raise exception using errcode = '42501', message = 'Post ownership, visibility, and moderation fields cannot be changed.';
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

drop trigger if exists protect_social_post_updates on public.posts;
create trigger protect_social_post_updates
  before update on public.posts
  for each row execute function public.protect_social_content_updates();

drop trigger if exists protect_social_comment_updates on public.post_comments;
create trigger protect_social_comment_updates
  before update on public.post_comments
  for each row execute function public.protect_social_content_updates();
