begin;

do $$
begin
  if to_regclass('public.communities') is null then
    raise exception 'public.communities is missing; apply 20261222100000_restore_community_system.sql first.';
  end if;
end
$$;

alter table public.communities
  add column if not exists is_private boolean not null default false,
  add column if not exists status text not null default 'active';

update public.communities
set is_private = (visibility = 'private'),
    status = case when is_active then 'active' else 'suspended' end
where is_private is distinct from (visibility = 'private')
   or status is distinct from case when is_active then 'active' else 'suspended' end;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.communities'::regclass
      and conname = 'communities_status_check'
  ) then
    alter table public.communities
      add constraint communities_status_check
      check (status in ('active', 'suspended'));
  end if;
end
$$;

commit;
