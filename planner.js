// planner.js
// All of the race math lives here: arrival times, crew gaps, headlamp needs,
// and which Open-Meteo endpoint to use. Nothing in this file talks to the
// database or the internet, which makes it easy to test (see tests/).
//
// Times are the race's LOCAL clock time, stored as text like "2026-10-09T06:00".

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

// Adds hours to a local time. The "Z" keeps JavaScript from shifting the time
// into the server's own timezone. We only ever treat it as a clock on the wall.
function addHours(localTime, hours) {
  const start = Date.parse(`${localTime.slice(0, 16)}:00Z`);
  return new Date(start + Math.round(hours * 60) * 60 * 1000)
    .toISOString()
    .slice(0, 16);
}

function addDays(date, days) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY)
    .toISOString()
    .slice(0, 10);
}

// Turns a UTC time from Sunrise-Sunset into local time at the race.
function utcToLocal(utcTime, timezone) {
  return new Date(utcTime)
    .toLocaleString('sv-SE', { timeZone: timezone })
    .slice(0, 16)
    .replace(' ', 'T');
}

// Sorts stations by mile and adds an ETA to each one.
// ETA = start time + mile x (target hours / total miles)
function addEtas(race, stations) {
  const hoursPerMile = race.target_hours / race.distance_miles;
  return [...stations]
    .sort((a, b) => a.mile - b.mile)
    .map((station) => ({
      ...station,
      eta: addHours(race.start_time, station.mile * hoursPerMile),
      cutoff_time:
        station.cutoff_hours === null || station.cutoff_hours === undefined
          ? null
          : addHours(race.start_time, station.cutoff_hours),
    }));
}

// Any station the crew can get to, including shuttle-only and group-draw ones.
function isCrewStop(station) {
  return station.crew_access !== 'No crew';
}

// Finds the longest stretch where the crew can't reach the runner.
// Back-to-back "Group draw" stations count as ONE stop because each crew is
// assigned just one of them. That makes the gap a range, like 97 to 110 miles.
function findBlackout(stations, finishMile) {
  const stops = stations.filter(isCrewStop);
  // The crew can always meet the runner at the finish, even if it isn't saved.
  if (stops.length > 0 && stops[stops.length - 1].mile < finishMile) {
    stops.push({ mile: finishMile, crew_access: 'Crew access' });
  }
  let longest = null;
  let i = 0;

  while (i < stops.length - 1) {
    const from = stops[i];
    let next = i + 1;
    const firstOption = stops[next];
    let lastOption = firstOption;

    if (firstOption.crew_access === 'Group draw') {
      while (stops[next + 1] && stops[next + 1].crew_access === 'Group draw') {
        next += 1;
        lastOption = stops[next];
      }
    }

    const gap = {
      from_mile: from.mile,
      to_mile: firstOption.mile,
      to_mile_max: lastOption.mile,
      min_miles: firstOption.mile - from.mile,
      max_miles: lastOption.mile - from.mile,
    };
    if (!longest || gap.max_miles > longest.max_miles) {
      longest = gap;
    }
    i = next;
  }
  return longest;
}

// The numbers at the top of the Crew Schedule page.
function summarize(race, stations) {
  // Skip the start line, and count a run of group-draw stations once.
  const isDraw = (stop) => stop !== undefined && stop.crew_access === 'Group draw';
  const stops = stations.filter(isCrewStop);
  const crewStops = stops.filter(
    (stop, index) => stop.mile > 0 && !(isDraw(stop) && isDraw(stops[index - 1]))
  );

  return {
    crew_stops: crewStops.length,
    minutes_per_mile: (race.target_hours * 60) / race.distance_miles,
    projected_finish: addHours(race.start_time, race.target_hours),
    cutoff_time: addHours(race.start_time, race.cutoff_hours),
    margin_hours: race.cutoff_hours - race.target_hours,
    blackout: findBlackout(stations, race.distance_miles),
  };
}

// Compares the arrival time with sunrise and sunset at that station.
// nextEta is the arrival at the next crew stop, so we can warn the crew when
// the runner leaves in daylight but will be in the dark before they meet again.
function headlampStatus(eta, nextEta, sunrise, sunset) {
  if (eta < sunrise || eta >= sunset) {
    return 'Dark on arrival';
  }
  if (nextEta && nextEta > sunset) {
    return 'Dark before next stop';
  }
  return 'Daylight';
}

// Picks where the weather should come from:
//  - race in the next two weeks: the real forecast
//  - race already happened:      recorded weather
//  - race further away:          recorded weather 52 weeks earlier
function chooseWeatherSource(startDate, endDate, today) {
  if (endDate < addDays(today, -7)) {
    return { source: 'recorded', shift_days: 0 };
  }
  if (endDate <= addDays(today, 14)) {
    return { source: 'forecast', shift_days: 0 };
  }
  let shift = 364;
  while (addDays(endDate, -shift) >= addDays(today, -7)) {
    shift += 364;
  }
  return { source: 'last-year', shift_days: shift };
}

module.exports = {
  addHours,
  addDays,
  utcToLocal,
  addEtas,
  isCrewStop,
  findBlackout,
  summarize,
  headlampStatus,
  chooseWeatherSource,
};
