// Tests for the race math in planner.js. Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const planner = require('../planner');

const race = {
  start_time: '2026-10-09T06:00:00',
  distance_miles: 241.8,
  target_hours: 95,
  cutoff_hours: 112,
};
const station = (mile, crew_access) => ({ mile, crew_access, cutoff_hours: null });
const moab = [
  station(0, 'Crew access'),
  station(16.8, 'Shuttle only'),
  station(67.8, 'No crew'),
  station(114.2, 'Group draw'),
  station(126.4, 'Group draw'),
  station(143.8, 'Crew access'),
  station(171.1, 'Crew access'),
  station(202.7, 'Crew access'),
  station(241.8, 'Crew access'),
];

test('ETAs use the target pace and come back in mile order', () => {
  const result = planner.addEtas(race, [moab[8], moab[0], moab[1]]);
  assert.deepEqual(
    result.map((item) => item.eta),
    ['2026-10-09T06:00', '2026-10-09T12:36', '2026-10-13T05:00']
  );
});

test('station cutoffs turn into clock times', () => {
  const [result] = planner.addEtas(race, [{ ...moab[1], cutoff_hours: 8 }]);
  assert.equal(result.cutoff_time, '2026-10-09T14:00');
});

test('summary counts a group draw as one crew stop', () => {
  const summary = planner.summarize(race, moab);
  assert.equal(summary.crew_stops, 6);
  assert.equal(summary.margin_hours, 17);
  assert.equal(summary.projected_finish, '2026-10-13T05:00');
});

test('the longest blackout is a range when a group draw ends it', () => {
  const blackout = planner.findBlackout(moab, 241.8);
  assert.equal(blackout.from_mile, 16.8);
  assert.equal(Math.round(blackout.min_miles), 97);
  assert.equal(Math.round(blackout.max_miles), 110);
});

test('a race with no crew stops after the start is one long blackout', () => {
  const blackout = planner.findBlackout([moab[0]], 50);
  assert.equal(blackout.max_miles, 50);
  assert.equal(planner.findBlackout([], 50), null);
});

test('headlamp status covers dark, daylight, and dark before the next stop', () => {
  const sunrise = '2026-10-09T07:21';
  const sunset = '2026-10-09T18:48';
  const check = (eta, next) => planner.headlampStatus(eta, next, sunrise, sunset);
  assert.equal(check('2026-10-09T06:00', null), 'Dark on arrival');
  assert.equal(check('2026-10-09T18:48', null), 'Dark on arrival');
  assert.equal(check('2026-10-09T12:36', '2026-10-11T02:52'), 'Dark before next stop');
  assert.equal(check('2026-10-09T12:36', '2026-10-09T15:00'), 'Daylight');
});

test('UTC sun times become local race time', () => {
  // Real Sunrise-Sunset values for Moab on October 9, 2026
  assert.equal(
    planner.utcToLocal('2026-10-10T00:48:56+00:00', 'America/Denver'),
    '2026-10-09T18:48'
  );
});

test('weather comes from the right place for past, near and far races', () => {
  const choose = (start, end) =>
    planner.chooseWeatherSource(start, end, '2026-12-16');
  assert.deepEqual(choose('2026-10-09', '2026-10-13'), {
    source: 'recorded',
    shift_days: 0,
  });
  assert.deepEqual(choose('2026-12-20', '2026-12-20'), {
    source: 'forecast',
    shift_days: 0,
  });
  assert.deepEqual(choose('2027-03-20', '2027-03-20'), {
    source: 'last-year',
    shift_days: 364,
  });
  assert.equal(choose('2028-10-09', '2028-10-13').shift_days, 728);
});
