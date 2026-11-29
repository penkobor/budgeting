-- Skin app v2: everything the user tracks is configurable.
--
-- * Routines ("Утро", "Вечер", "Бритьё"…) and all other trackers live in
--   skin_trackers, told apart by `kind`; kind-specific settings (schedule, steps,
--   unit, choice options…) go in `config` and are validated by the app.
-- * skin_tracker_events becomes "one entry per tracker per day" with an optional
--   numeric value and a list of item ids (ticked steps, chosen options).
-- * skin_settings holds per-user settings (weekly-check interval, zone list).
--
-- Additive only and idempotent. The v1 columns skin_day_logs.morning_done /
-- evening_done / irritation and the skin_routine_steps table are no longer used
-- by the app but are left in place: nothing is dropped.

-- ── Trackers: kind + config ────────────────────────────────────────────────
alter table public.skin_trackers add column if not exists kind text not null default 'last_time';
alter table public.skin_trackers add column if not exists config jsonb not null default '{}'::jsonb;

alter table public.skin_trackers drop constraint if exists skin_trackers_kind_check;
alter table public.skin_trackers add constraint skin_trackers_kind_check
  check (kind in ('routine', 'check', 'number', 'scale', 'choice', 'last_time'));

alter table public.skin_trackers drop constraint if exists skin_trackers_config_object;
alter table public.skin_trackers add constraint skin_trackers_config_object
  check (jsonb_typeof(config) = 'object');

-- v1 "last time" cards had their button label hard-coded by name; keep it.
update public.skin_trackers
set config = jsonb_build_object('action', case name when 'LED' then 'Был сеанс' else 'Поменял' end)
where kind = 'last_time' and config = '{}'::jsonb and name in ('Наволочка', 'Полотенце', 'LED');

-- ── Entries: one row per tracker per day ───────────────────────────────────
alter table public.skin_tracker_events add column if not exists value numeric;
alter table public.skin_tracker_events add column if not exists items text[] not null default '{}';
alter table public.skin_tracker_events add column if not exists updated_at timestamptz not null default now();

-- Keep only the newest row per (tracker, day) before adding the unique index
-- that the app's upserts rely on.
delete from public.skin_tracker_events e
using public.skin_tracker_events newer
where e.tracker_id = newer.tracker_id
  and e.done_on = newer.done_on
  and (newer.created_at, newer.id) > (e.created_at, e.id);

create unique index if not exists skin_tracker_events_tracker_day_key
  on public.skin_tracker_events (tracker_id, done_on);

-- ── Settings: one row per user ─────────────────────────────────────────────
create table if not exists public.skin_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  check_every_days int not null default 7 check (check_every_days between 1 and 60),
  -- [{ "id": "forehead", "label": "Лоб" }, …]; null → the app's default list
  zones jsonb check (zones is null or jsonb_typeof(zones) = 'array'),
  updated_at timestamptz not null default now()
);

alter table public.skin_settings enable row level security;
drop policy if exists "skin_settings: owner can select" on public.skin_settings;
drop policy if exists "skin_settings: owner can insert" on public.skin_settings;
drop policy if exists "skin_settings: owner can update" on public.skin_settings;
drop policy if exists "skin_settings: owner can delete" on public.skin_settings;
create policy "skin_settings: owner can select" on public.skin_settings
  for select using (user_id = auth.uid());
create policy "skin_settings: owner can insert" on public.skin_settings
  for insert with check (user_id = auth.uid());
create policy "skin_settings: owner can update" on public.skin_settings
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "skin_settings: owner can delete" on public.skin_settings
  for delete using (user_id = auth.uid());

notify pgrst, 'reload schema';
