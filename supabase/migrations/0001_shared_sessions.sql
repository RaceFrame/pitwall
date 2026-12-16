-- PITWALL Web — Shared telemetry sessions schema & storage bucket
-- Apply once in the Supabase SQL Editor (or via `supabase db push`).
--
-- Architecture:
--   * Full 60 Hz lap traces are compressed client-side as `.json.gz` (~50-150 KB)
--     and uploaded to the `telemetry-sessions` Object Storage bucket.
--   * Postgres stores only lightweight session metadata for instant `/s/:id`
--     lookups, Open Graph previews, and future track/car leaderboards.

-- 1. Metadata table for shared sessions (/s/:id)
create table if not exists public.shared_sessions (
  id text primary key check (id ~ '^[a-zA-Z0-9_-]{6,64}$'),
  source text not null check (source in ('lmu', 'iracing', 'acc', 'mock')),
  track_name text not null check (char_length(track_name) between 1 and 160),
  car_name text not null check (char_length(car_name) between 1 and 160),
  session_type text not null default 'unknown'
    check (session_type in ('practice', 'qualifying', 'race', 'unknown')),
  started_at_ms bigint not null,
  best_lap_ms integer,
  lap_count integer not null check (lap_count between 1 and 500),
  track_temp_c real not null default 28,
  air_temp_c real not null default 22,
  storage_path text not null check (storage_path ~ '^public/[a-zA-Z0-9_-]{6,64}\.json(\.gz)?$'),
  visibility text not null default 'unlisted' check (visibility in ('unlisted', 'public')),
  created_at timestamptz not null default now()
);

create index if not exists idx_shared_sessions_lookup
  on public.shared_sessions (source, track_name, car_name, best_lap_ms);

create index if not exists idx_shared_sessions_created_at
  on public.shared_sessions (created_at desc);

alter table public.shared_sessions enable row level security;

-- Anyone with the link (/s/:id) can read unlisted or public session metadata.
drop policy if exists "shared_sessions_select_public" on public.shared_sessions;
create policy "shared_sessions_select_public"
  on public.shared_sessions
  for select
  to anon, authenticated
  using (visibility in ('unlisted', 'public'));

-- Opt-in upload from PITWALL Desktop or Web creates an unlisted/public share row.
-- Note: UPDATE and DELETE are intentionally omitted for anon so shared links are immutable.
drop policy if exists "shared_sessions_insert_anon" on public.shared_sessions;
create policy "shared_sessions_insert_anon"
  on public.shared_sessions
  for insert
  to anon, authenticated
  with check (visibility in ('unlisted', 'public'));

-- 2. Object Storage bucket for compressed `.json.gz` telemetry files (5 MB cap)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'telemetry-sessions',
  'telemetry-sessions',
  true,
  5242880,
  array['application/gzip', 'application/json', 'application/octet-stream']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Public read access for shared payloads stored under `public/`
drop policy if exists "telemetry_sessions_read_public" on storage.objects;
create policy "telemetry_sessions_read_public"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'telemetry-sessions' and (storage.foldername(name))[1] = 'public');

-- Allow creating new share objects under `public/` (no overwrite/delete for anon)
drop policy if exists "telemetry_sessions_insert_public" on storage.objects;
create policy "telemetry_sessions_insert_public"
  on storage.objects
  for insert
  to anon, authenticated
  with check (bucket_id = 'telemetry-sessions' and (storage.foldername(name))[1] = 'public');
