-- Optional sample race so the site isn't empty. Run AFTER schema.sql.
--
-- Miles, crew access and the 112-hour cutoff are from the 2026 Moab 240 plan.
-- COORDINATES ARE APPROXIMATE. Geyser Pass, Shay Mountain and Monticello Lake
-- use the mapped landmark, not the aid station tent. The ones marked
-- "estimate" are rough. Check them against the runner manual before driving.

with race as (
  insert into races (name, location, start_time, timezone, distance_miles, target_hours, cutoff_hours)
  values ('Moab 240', 'Moab, UT', '2026-10-09 06:00', 'America/Denver', 241.8, 95, 112)
  returning id
), new_stations as (
  insert into stations (race_id, name, mile, latitude, longitude, crew_access, notes)
  select race.id, s.name, s.mile, s.latitude, s.longitude, s.crew_access, s.notes
  from race, (values
    ('Start: Moab',       0.0, 38.5988, -109.5735, 'Crew access',  'Race check-in and start line'),     -- estimate
    ('Amasa Back',       16.8, 38.5285, -109.5955, 'Shuttle only', 'Crew rides the race shuttle in'),   -- estimate
    ('Indian Creek',     67.8, 38.1500, -109.6300, 'No crew',      'Pacer drop-off only'),              -- estimate
    ('Shay Mountain',   114.2, 37.9358, -109.5490, 'Group draw',   'Crews are assigned here or Monticello Lake'),
    ('Monticello Lake', 126.4, 37.8949, -109.4682, 'Group draw',   'Crews are assigned here or Shay Mountain'),
    ('Dry Valley',      143.8, 38.0700, -109.4200, 'Crew access',  null),                               -- estimate
    ('Road 46',         171.1, 38.3100, -109.2800, 'Crew access',  null),                               -- estimate
    ('Geyser Pass',     202.7, 38.4864, -109.2319, 'Crew access',  'High mountain pass, pack warm layers'),
    ('Finish: Moab',    241.8, 38.5988, -109.5735, 'Crew access',  null)                                -- estimate
  ) as s (name, mile, latitude, longitude, crew_access, notes)
  returning id
)
insert into checklist_items (race_id, name, quantity)
select race.id, i.name, i.quantity
from race, (values
  ('Headlamp + spare batteries', 2),
  ('Dry socks', 6),
  ('Warm jacket', 1)
) as i (name, quantity);
