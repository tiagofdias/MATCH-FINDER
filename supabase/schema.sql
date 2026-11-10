-- Match Finder: one row of preferences per person (followed clubs, national teams,
-- starred games, hidden sports/competitions). Paste into Supabase → SQL Editor → Run.
-- Safe to run more than once.

create table if not exists public.preferences (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  -- Keep rows small: a few hundred team names at most.
  constraint preferences_size check (pg_column_size(data) < 32768)
);

-- Row-level security: each signed-in person can read and write only their own row.
-- The public "anon" key in the website cannot read anyone else's data.
alter table public.preferences enable row level security;

drop policy if exists "read own preferences" on public.preferences;
create policy "read own preferences" on public.preferences
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "insert own preferences" on public.preferences;
create policy "insert own preferences" on public.preferences
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "update own preferences" on public.preferences;
create policy "update own preferences" on public.preferences
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "delete own preferences" on public.preferences;
create policy "delete own preferences" on public.preferences
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.preferences from anon;
grant select, insert, update, delete on public.preferences to authenticated;
