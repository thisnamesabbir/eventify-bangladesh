begin;

-- Forward reconciliation for databases that may already have recorded the
-- earlier repair version while retaining a drifted team_join_requests schema.
alter table public.team_join_requests
  add column if not exists application_reason text not null default '',
  add column if not exists applicant_skills text[] not null default '{}',
  add column if not exists experience_level text not null default 'any';

alter table public.team_join_requests
  alter column application_reason drop default,
  alter column applicant_skills drop default,
  alter column experience_level drop default;

alter table public.team_join_requests
  drop constraint if exists team_join_requests_details_check;

do $$
begin
  if (
    select attribute.atttypid
    from pg_catalog.pg_attribute attribute
    where attribute.attrelid = 'public.team_join_requests'::regclass
      and attribute.attname = 'application_reason'
      and not attribute.attisdropped
  ) <> 'text'::regtype then
    alter table public.team_join_requests
      alter column application_reason type text using application_reason::text;
  end if;

  if (
    select attribute.atttypid
    from pg_catalog.pg_attribute attribute
    where attribute.attrelid = 'public.team_join_requests'::regclass
      and attribute.attname = 'applicant_skills'
      and not attribute.attisdropped
  ) <> 'text[]'::regtype then
    alter table public.team_join_requests
      alter column applicant_skills type text[] using applicant_skills::text[];
  end if;

  if (
    select attribute.atttypid
    from pg_catalog.pg_attribute attribute
    where attribute.attrelid = 'public.team_join_requests'::regclass
      and attribute.attname = 'experience_level'
      and not attribute.attisdropped
  ) <> 'text'::regtype then
    alter table public.team_join_requests
      alter column experience_level type text using experience_level::text;
  end if;
end;
$$;

update public.team_join_requests
set application_reason = coalesce(application_reason, ''),
    applicant_skills = coalesce(applicant_skills, '{}'),
    experience_level = coalesce(experience_level, 'any')
where application_reason is null
   or applicant_skills is null
   or experience_level is null;

alter table public.team_join_requests
  alter column application_reason set default '',
  alter column application_reason set not null,
  alter column applicant_skills set default '{}',
  alter column applicant_skills set not null,
  alter column experience_level set default 'any',
  alter column experience_level set not null;

alter table public.team_join_requests
  add constraint team_join_requests_details_check check (
    char_length(application_reason) <= 1000
    and cardinality(applicant_skills) <= 30
    and array_position(applicant_skills, null) is null
    and experience_level in ('beginner', 'intermediate', 'advanced', 'any')
  );

notify pgrst, 'reload schema';

commit;