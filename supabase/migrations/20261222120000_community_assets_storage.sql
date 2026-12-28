begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'community-assets',
  'community-assets',
  true,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
on conflict (id) do update
set name = excluded.name,
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public reads community assets" on storage.objects;
drop policy if exists "Users upload community assets to their own folder" on storage.objects;
drop policy if exists "Users update community assets in their own folder" on storage.objects;
drop policy if exists "Users delete community assets in their own folder" on storage.objects;

create policy "Public reads community assets"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'community-assets');

create policy "Users upload community assets to their own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'community-assets'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_active_account()
  );

create policy "Users update community assets in their own folder"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'community-assets'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_active_account()
  )
  with check (
    bucket_id = 'community-assets'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_active_account()
  );

create policy "Users delete community assets in their own folder"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'community-assets'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_active_account()
  );

commit;
