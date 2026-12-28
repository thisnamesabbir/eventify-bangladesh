begin;

do $$
declare
  required_column text;
begin
  foreach required_column in array array[
    'short_description', 'logo_url', 'cover_image_url', 'category', 'rules',
    'visibility', 'location', 'website_url', 'discord_url', 'is_active'
  ] loop
    if not exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'communities'
        and column_name = required_column
    ) then
      raise exception 'Required Community discovery column public.communities.% is missing.', required_column;
    end if;
  end loop;

  if exists (
    select 1
    from public.communities
    where char_length(btrim(short_description)) not between 10 and 240
       or category not in (
         'Technology', 'Programming', 'AI & Machine Learning', 'Cybersecurity',
         'Robotics', 'Entrepreneurship', 'Design', 'Gaming', 'Education',
         'Science', 'Other'
       )
       or visibility not in ('public', 'private')
  ) then
    raise exception 'Community discovery data contains invalid values.';
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.communities'::regclass
      and conname = 'communities_short_description_length'
  ) or not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.events'::regclass
      and conname = 'events_community_id_fkey'
      and confrelid = 'public.communities'::regclass
  ) then
    raise exception 'Community description constraint or event link is missing.';
  end if;

  if not exists (
    select 1
    from pg_trigger
    where tgrelid = 'public.communities'::regclass
      and tgname = 'sync_community_legacy_fields'
      and not tgisinternal
  ) then
    raise exception 'Legacy privacy and active-state synchronization is missing.';
  end if;

  if not has_column_privilege('authenticated', 'public.communities', 'short_description', 'SELECT')
    or not has_column_privilege('authenticated', 'public.communities', 'short_description', 'INSERT')
    or not has_column_privilege('authenticated', 'public.communities', 'short_description', 'UPDATE') then
    raise exception 'Authenticated Community discovery access is incomplete.';
  end if;
end
$$;

rollback;
