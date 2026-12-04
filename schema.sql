-- LFT schema. Paste into the Neon SQL Editor and run once.
-- Tables start with lft_ so this can share a database with other apps (like Piring) safely.
-- No video or images are ever stored: only numbers and the coaching text.

create table if not exists lft_users (
  id          uuid primary key,
  name        text not null,
  height_cm   smallint,
  created_at  timestamptz not null default now()
);

create table if not exists lft_credentials (
  id          text primary key,
  user_id     uuid not null references lft_users(id) on delete cascade,
  public_key  text not null,
  counter     bigint not null default 0,
  transports  text not null default '',
  created_at  timestamptz not null default now()
);

create index if not exists lft_credentials_user on lft_credentials(user_id);

create table if not exists lft_sets (
  id          uuid primary key,
  user_id     uuid not null references lft_users(id) on delete cascade,
  lift        text not null check (lift in ('squat', 'bench', 'deadlift')),
  view        text not null check (view in ('side', 'front')),
  load_kg     numeric(6, 1),
  reps        smallint not null,
  mean_speed  numeric(4, 2),
  verdict     text,
  analysis    jsonb not null,
  coach       jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists lft_sets_user_time on lft_sets(user_id, created_at desc);
