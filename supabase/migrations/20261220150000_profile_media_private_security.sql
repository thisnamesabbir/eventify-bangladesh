-- Make profile media private and preserve existing bucket configuration.
-- Additive migration only. This migration intentionally does not apply changes automatically.

alter table public.profiles
  add column if not exists profile_visibility text not null default 'public'
  check (profile_visibility in ('public', 'followers', 'private'));

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'profile-media',
  'profile-media',
  false,
  5242880,
  array['image/jpeg','image/png','image/webp','image/gif']
)
on conflict (id) do update
set public = false;

drop policy if exists "Public can read profile media" on storage.objects;
drop policy if exists "Users can upload own profile media" on storage.objects;
drop policy if exists "Users can update own profile media" on storage.objects;
drop policy if exists "Users can delete own profile media" on storage.objects;
drop policy if exists "Authorized users can read profile media" on storage.objects;

create policy "Users can upload own profile media"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'profile-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users can update own profile media"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'profile-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'profile-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users can delete own profile media"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'profile-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Authorized users can read profile media"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'profile-media'
    and exists (
      select 1
      from public.profiles owner_profile
      where owner_profile.id::text = (storage.foldername(name))[1]
        and (
          owner_profile.id = auth.uid()
          or owner_profile.profile_visibility = 'public'
          or (
            owner_profile.profile_visibility = 'followers'
            and exists (
              select 1
              from public.user_follows follower
              where follower.follower_id = auth.uid()
                and follower.following_id = owner_profile.id
            )
          )
        )
    )
  );
