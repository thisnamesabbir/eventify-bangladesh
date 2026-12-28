begin;

do $$
begin
  if to_regclass('public.communities') is null then
    raise exception 'public.communities is missing; apply 20261222100000_restore_community_system.sql first.';
  end if;
end
$$;

alter table public.communities
  add column if not exists short_description text;

alter table public.communities
  add column if not exists logo_url text,
  add column if not exists cover_image_url text,
  add column if not exists category text not null default 'Other',
  add column if not exists rules text not null default '',
  add column if not exists visibility text not null default 'public',
  add column if not exists location text,
  add column if not exists website_url text,
  add column if not exists discord_url text,
  add column if not exists is_active boolean not null default true;

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'communities'
      and column_name = 'description'
  ) then
    execute $statement$
      update public.communities
      set short_description = case
        when char_length(btrim(description)) between 10 and 240
          then btrim(description)
        when char_length(btrim(description)) > 240
          then left(btrim(description), 240)
        else 'Discover ' || btrim(name) || ' community'
      end
      where short_description is null
        or char_length(btrim(short_description)) not between 10 and 240
    $statement$;
  else
    update public.communities
    set short_description = 'Discover ' || btrim(name) || ' community'
    where short_description is null
      or char_length(btrim(short_description)) not between 10 and 240;
  end if;
end
$$;

update public.communities
set visibility = case when is_private then 'private' else 'public' end,
    is_active = (status = 'active')
where visibility is distinct from case when is_private then 'private' else 'public' end
   or is_active is distinct from (status = 'active');

update public.communities
set category = 'Other'
where category is null
   or category not in (
     'Technology', 'Programming', 'AI & Machine Learning', 'Cybersecurity',
     'Robotics', 'Entrepreneurship', 'Design', 'Gaming', 'Education',
     'Science', 'Other'
   );

update public.communities
set rules = ''
where rules is null;

update public.communities c
set category = cc.name
from public.community_categories cc
where c.category_id = cc.id
  and cc.name in (
    'Technology', 'Programming', 'AI & Machine Learning', 'Cybersecurity',
    'Robotics', 'Entrepreneurship', 'Design', 'Gaming', 'Education',
    'Science', 'Other'
  )
  and c.category = 'Other';

alter table public.communities
  alter column short_description set not null,
  alter column category set default 'Other',
  alter column category set not null,
  alter column rules set default '',
  alter column rules set not null,
  alter column visibility set default 'public',
  alter column visibility set not null,
  alter column is_active set default true,
  alter column is_active set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.communities'::regclass
      and conname = 'communities_short_description_length'
  ) then
    alter table public.communities
      add constraint communities_short_description_length
      check (char_length(btrim(short_description)) between 10 and 240);
  end if;
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.communities'::regclass
      and conname = 'communities_category_check'
  ) then
    alter table public.communities
      add constraint communities_category_check
      check (category in (
        'Technology', 'Programming', 'AI & Machine Learning', 'Cybersecurity',
        'Robotics', 'Entrepreneurship', 'Design', 'Gaming', 'Education',
        'Science', 'Other'
      )) not valid;
  end if;
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.communities'::regclass
      and conname = 'communities_visibility_check'
  ) then
    alter table public.communities
      add constraint communities_visibility_check
      check (visibility in ('public', 'private')) not valid;
  end if;
end
$$;

create or replace function public.sync_community_legacy_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.is_private := new.visibility = 'private';
    new.status := case when new.is_active then 'active' else 'suspended' end;
  else
    if new.visibility is distinct from old.visibility then
      new.is_private := new.visibility = 'private';
    elsif new.is_private is distinct from old.is_private then
      new.visibility := case when new.is_private then 'private' else 'public' end;
    end if;

    if new.is_active is distinct from old.is_active then
      new.status := case when new.is_active then 'active' else 'suspended' end;
    elsif new.status is distinct from old.status then
      new.is_active := new.status = 'active';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists sync_community_legacy_fields on public.communities;
create trigger sync_community_legacy_fields
  before insert or update on public.communities
  for each row execute function public.sync_community_legacy_fields();

alter table public.events
  add column if not exists community_id uuid;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.events'::regclass
      and conname = 'events_community_id_fkey'
  ) then
    alter table public.events
      add constraint events_community_id_fkey
      foreign key (community_id) references public.communities (id) on delete set null;
  end if;
end
$$;

create index if not exists events_community_schedule_idx
  on public.events (community_id, starts_at desc) where community_id is not null;
create index if not exists communities_discovery_category_name_idx
  on public.communities (category, name) where is_active and visibility = 'public';

grant select on public.communities to anon, authenticated;
grant insert (
  short_description, logo_url, cover_image_url, category, rules, visibility,
  location, website_url, discord_url, is_active
) on public.communities to authenticated;
grant update (
  short_description, logo_url, cover_image_url, category, rules, visibility,
  location, website_url, discord_url, is_active
) on public.communities to authenticated;
grant insert (community_id) on public.events to authenticated;
grant update (community_id) on public.events to authenticated;

notify pgrst, 'reload schema';

commit;
