-- CrewPlan database setup
-- Run this once: Supabase dashboard > SQL Editor > New query > paste > Run

create table races (
  id             bigint generated always as identity primary key,
  name           text not null,
  location       text,
  start_time     timestamp not null,          -- local clock time at the race
  timezone       text not null,               -- e.g. America/Denver
  distance_miles double precision not null check (distance_miles > 0),
  target_hours   double precision not null check (target_hours > 0),
  cutoff_hours   double precision not null check (cutoff_hours > 0),
  created_at     timestamptz not null default now()
);

create table stations (
  id           bigint generated always as identity primary key,
  race_id      bigint not null references races (id) on delete cascade,
  name         text not null,
  mile         double precision not null check (mile >= 0),
  latitude     double precision not null check (latitude between -90 and 90),
  longitude    double precision not null check (longitude between -180 and 180),
  crew_access  text not null default 'Crew access'
               check (crew_access in ('Crew access', 'Shuttle only', 'Group draw', 'No crew')),
  cutoff_hours double precision,              -- hours after the start, optional
  notes        text
);

create table checklist_items (
  id         bigint generated always as identity primary key,
  race_id    bigint not null references races (id) on delete cascade,
  name       text not null,
  quantity   integer not null default 1 check (quantity > 0),
  packed     boolean not null default false,
  -- Nutrition for ONE serving. Empty for gear like headlamps.
  calories   double precision,
  carbs_g    double precision,
  sodium_mg  double precision
);

create index on stations (race_id);
create index on checklist_items (race_id);

-- Security: turn on row level security and add no public policies, so nobody
-- can read or change these tables from the browser. Only our server can,
-- because it uses the secret key (the "service_role").
alter table races enable row level security;
alter table stations enable row level security;
alter table checklist_items enable row level security;

-- Newer Supabase projects don't give the API access to new tables by default,
-- so the server needs to be granted access explicitly.
grant select, insert, update, delete on races, stations, checklist_items to service_role;
