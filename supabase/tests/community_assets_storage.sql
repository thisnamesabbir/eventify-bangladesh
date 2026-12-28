begin;

do $$
declare
  bucket storage.buckets%rowtype;
begin
  select * into bucket
  from storage.buckets
  where id = 'community-assets';

  if not found
    or bucket.name <> 'community-assets'
    or not bucket.public
    or bucket.file_size_limit <> 10485760
    or bucket.allowed_mime_types <> array[
      'image/jpeg', 'image/png', 'image/webp', 'image/avif'
    ] then
    raise exception 'Community asset bucket configuration does not match the application upload contract.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Public reads community assets'
      and cmd = 'SELECT'
      and 'anon' = any(roles)
      and qual like '%community-assets%'
  ) then
    raise exception 'Public Community image reads are not configured.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Users upload community assets to their own folder'
      and cmd = 'INSERT'
      and 'authenticated' = any(roles)
      and with_check like '%community-assets%'
      and with_check like '%foldername(name)%'
      and with_check like '%auth.uid()%'
      and with_check like '%is_active_account()%'
  ) then
    raise exception 'Authenticated Community image uploads are not restricted to active users own folders.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Users update community assets in their own folder'
      and cmd = 'UPDATE'
      and qual like '%foldername(name)%'
      and qual like '%auth.uid()%'
      and with_check like '%foldername(name)%'
      and with_check like '%auth.uid()%'
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Users delete community assets in their own folder'
      and cmd = 'DELETE'
      and qual like '%foldername(name)%'
      and qual like '%auth.uid()%'
  ) then
    raise exception 'Community image updates or deletes are not restricted to the owning user folder.';
  end if;
end
$$;

rollback;
