-- Lunch Buzz schema. Run once in the Supabase SQL Editor (or psql against any Postgres 14+).
-- Safe to re-run: it only creates what is missing.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Question pool (submissions + seed questions)
-- ---------------------------------------------------------------------------
create table if not exists questions (
  id               uuid primary key default gen_random_uuid(),
  category         text not null,
  prompt           text not null,
  correct_answer   text not null,
  wrong_answers    text[] not null,
  explanation      text not null default '',
  media_url        text,
  author_name      text not null default '',
  author_device_id text,
  status           text not null default 'approved' check (status in ('approved', 'rejected')),
  is_seed          boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- One-row settings table
create table if not exists app_settings (
  id               int primary key default 1 check (id = 1),
  submissions_open boolean not null default true,
  question_count   int not null default 20,
  answer_ms        int not null default 30000,
  leaderboard_every int not null default 5
);
insert into app_settings (id) values (1) on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Games
-- ---------------------------------------------------------------------------
create table if not exists games (
  id                uuid primary key default gen_random_uuid(),
  status            text not null default 'lobby' check (status in ('lobby', 'playing', 'finished')),
  phase             text not null default 'lobby'
                    check (phase in ('lobby', 'question', 'reveal', 'leaderboard', 'finished')),
  round             int not null default -1,
  total_rounds      int not null,
  deadline_at       timestamptz,
  opened_at         timestamptz,
  settings          jsonb not null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table if not exists game_questions (
  game_id        uuid not null references games(id) on delete cascade,
  idx            int not null,
  question_id    uuid references questions(id) on delete set null,
  category       text not null,
  prompt         text not null,
  options        text[] not null,
  correct_option int not null,
  explanation    text not null,
  media_url      text,
  author_name    text not null default '',
  author_device_id text,
  primary key (game_id, idx)
);

create table if not exists players (
  id            uuid primary key default gen_random_uuid(),
  game_id       uuid not null references games(id) on delete cascade,
  name          text not null,
  name_key      text not null,
  avatar        text not null,
  device_id     text,
  token_hash    text not null,
  score         int not null default 0,
  correct_count int not null default 0,
  wrong_count   int not null default 0,
  answer_ms_total bigint not null default 0,
  streak        int not null default 0,
  best_streak   int not null default 0,
  joined_at     timestamptz not null default now(),
  unique (game_id, name_key)
);
create index if not exists players_game_idx on players(game_id);

-- One row per player per question. Players can change their pick until time is up.
create table if not exists answers (
  game_id     uuid not null references games(id) on delete cascade,
  round       int not null,
  player_id   uuid not null references players(id) on delete cascade,
  option      int not null check (option between 0 and 3),
  answered_at timestamptz not null default now(),
  primary key (game_id, round, player_id)
);

-- ---------------------------------------------------------------------------
-- Upgrade path: if you ran the earlier (buzz-in) version of this file, these
-- bring the tables in line. Harmless on a fresh database.
-- ---------------------------------------------------------------------------
alter table app_settings drop column if exists correct_points;
alter table app_settings drop column if exists wrong_penalty;
alter table app_settings drop column if exists read_ms;
alter table app_settings drop column if exists buzz_ms;
update app_settings set answer_ms = 30000 where answer_ms = 10000;
alter table games drop constraint if exists games_phase_check;
update games set status = 'finished', phase = 'finished'
  where phase not in ('lobby', 'question', 'reveal', 'leaderboard', 'finished');
alter table games add constraint games_phase_check
  check (phase in ('lobby', 'question', 'reveal', 'leaderboard', 'finished'));
alter table games drop column if exists buzz_remaining_ms;
alter table games drop column if exists buzzed_player_id;
alter table games drop column if exists locked_player_ids;
alter table games drop column if exists last_result;
alter table players add column if not exists answer_ms_total bigint not null default 0;
alter table players drop column if exists buzz_count;
alter table players drop column if exists buzz_ms_total;
drop table if exists events;

-- ---------------------------------------------------------------------------
-- Realtime "poke" table. Browsers subscribe to changes here and then re-fetch
-- /api/state. It holds no secrets, so it is the only table anon can read.
-- ---------------------------------------------------------------------------
create table if not exists game_signals (
  game_id    uuid primary key,
  version    bigint not null default 0,
  updated_at timestamptz not null default now()
);

create or replace function bump_game_signal() returns trigger language plpgsql as $$
declare gid uuid;
begin
  if tg_table_name = 'games' then
    gid := coalesce(new.id, old.id);
  else
    gid := coalesce(new.game_id, old.game_id);
  end if;
  insert into game_signals (game_id, version, updated_at) values (gid, 1, now())
  on conflict (game_id) do update set version = game_signals.version + 1, updated_at = now();
  return null;
end $$;

drop trigger if exists games_signal on games;
create trigger games_signal after insert or update on games
  for each row execute function bump_game_signal();

drop trigger if exists players_signal on players;
create trigger players_signal after insert or update or delete on players
  for each row execute function bump_game_signal();

drop trigger if exists answers_signal on answers;
create trigger answers_signal after insert or update on answers
  for each row execute function bump_game_signal();

-- ---------------------------------------------------------------------------
-- Row level security: the app server connects as the database owner and
-- bypasses RLS. Browsers (Supabase anon key) can only read game_signals.
-- ---------------------------------------------------------------------------
alter table questions      enable row level security;
alter table app_settings   enable row level security;
alter table games          enable row level security;
alter table game_questions enable row level security;
alter table players        enable row level security;
alter table answers        enable row level security;
alter table game_signals   enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    drop policy if exists "anon reads signals" on game_signals;
    create policy "anon reads signals" on game_signals for select to anon using (true);
  end if;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and tablename = 'game_signals') then
    alter publication supabase_realtime add table game_signals;
  end if;
end $$;
