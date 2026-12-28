begin;

-- Notification DELETE rows are not subscribed to because Postgres Changes does
-- not apply source-table RLS to DELETE payloads. Restore the normal identity.
alter table public.notifications replica identity default;

commit;
