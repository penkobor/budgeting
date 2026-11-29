-- Skin app ("Мой ебальник", served at /moj-ebalnik/).
-- A separate product that shares this Supabase project with the budget app.
-- Additive only: every table is prefixed skin_ and nothing existing is touched.
-- Idempotent: safe to run again.

-- ── Routine steps: what "Утро" and "Вечер" consist of ──────────────────────
create table if not exists public.skin_routine_steps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  slot text not null check (slot in ('morning', 'evening')),
  name text not null check (length(trim(name)) > 0),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists skin_routine_steps_user_idx on public.skin_routine_steps (user_id, slot, sort_order);

-- ── Treatments: an acne product with a start (and maybe end) date ──────────
create table if not exists public.skin_treatments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  started_on date not null default current_date,
  ended_on date,
  notes text,
  created_at timestamptz not null default now(),
  check (ended_on is null or ended_on >= started_on)
);
create index if not exists skin_treatments_user_idx on public.skin_treatments (user_id, started_on);

-- ── Day log: one row per user per local day ────────────────────────────────
create table if not exists public.skin_day_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  morning_done boolean not null default false,
  evening_done boolean not null default false,
  -- ids of skin_treatments applied that day (no FK on array elements; a deleted
  -- treatment simply stops matching)
  applied_treatment_ids uuid[] not null default '{}',
  -- one-tap tolerance flags: dryness, burning, peeling, redness
  irritation text[] not null default '{}',
  updated_at timestamptz not null default now(),
  unique (user_id, day)
);

-- ── Trackers: "Наволочка", "Полотенце", "LED", … with a reminder interval ──
create table if not exists public.skin_trackers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  emoji text,
  interval_days int check (interval_days is null or interval_days between 1 and 365),
  details text, -- e.g. LED device model, mode, session length
  sort_order int not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists skin_trackers_user_idx on public.skin_trackers (user_id, sort_order);

create table if not exists public.skin_tracker_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tracker_id uuid not null references public.skin_trackers(id) on delete cascade,
  done_on date not null default current_date,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists skin_tracker_events_tracker_idx on public.skin_tracker_events (tracker_id, done_on desc);
create index if not exists skin_tracker_events_user_idx on public.skin_tracker_events (user_id, done_on desc);

-- ── Weekly check: rough count of active inflamed spots ─────────────────────
create table if not exists public.skin_checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  checked_on date not null default current_date,
  inflamed_count int not null check (inflamed_count between 0 and 500),
  zones text[] not null default '{}',
  deep_nodules boolean not null default false,
  new_scars boolean not null default false,
  note text,
  created_at timestamptz not null default now(),
  unique (user_id, checked_on)
);

-- ── Notes: new cream, hair wax, helmet strap… (is_change → marker on chart) ─
create table if not exists public.skin_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  noted_on date not null default current_date,
  body text not null check (length(trim(body)) > 0),
  zone text,
  is_change boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists skin_notes_user_idx on public.skin_notes (user_id, noted_on desc);

-- ── RLS: owner-only, same four policies on every table ─────────────────────
do $$
declare t text;
begin
  foreach t in array array[
    'skin_routine_steps', 'skin_treatments', 'skin_day_logs', 'skin_trackers',
    'skin_checks', 'skin_notes'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%1$s: owner can select" on public.%1$I', t);
    execute format('drop policy if exists "%1$s: owner can insert" on public.%1$I', t);
    execute format('drop policy if exists "%1$s: owner can update" on public.%1$I', t);
    execute format('drop policy if exists "%1$s: owner can delete" on public.%1$I', t);
    execute format('create policy "%1$s: owner can select" on public.%1$I for select using (user_id = auth.uid())', t);
    execute format('create policy "%1$s: owner can insert" on public.%1$I for insert with check (user_id = auth.uid())', t);
    execute format('create policy "%1$s: owner can update" on public.%1$I for update using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('create policy "%1$s: owner can delete" on public.%1$I for delete using (user_id = auth.uid())', t);
  end loop;
end $$;

-- Tracker events additionally require the tracker to belong to the same user.
alter table public.skin_tracker_events enable row level security;
drop policy if exists "skin_tracker_events: owner can select" on public.skin_tracker_events;
drop policy if exists "skin_tracker_events: owner can insert" on public.skin_tracker_events;
drop policy if exists "skin_tracker_events: owner can update" on public.skin_tracker_events;
drop policy if exists "skin_tracker_events: owner can delete" on public.skin_tracker_events;
create policy "skin_tracker_events: owner can select" on public.skin_tracker_events
  for select using (user_id = auth.uid());
create policy "skin_tracker_events: owner can insert" on public.skin_tracker_events
  for insert with check (
    user_id = auth.uid()
    and exists (select 1 from public.skin_trackers t where t.id = tracker_id and t.user_id = auth.uid())
  );
create policy "skin_tracker_events: owner can update" on public.skin_tracker_events
  for update using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.skin_trackers t where t.id = tracker_id and t.user_id = auth.uid())
  );
create policy "skin_tracker_events: owner can delete" on public.skin_tracker_events
  for delete using (user_id = auth.uid());
