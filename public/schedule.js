// Crew Schedule page: the aid station timeline

let currentRace = null;
let map = null;
let mapLayers = [];

function formatDrive(leg) {
  const hours = Math.floor(Math.round(leg.minutes) / 60);
  const minutes = Math.round(leg.minutes) % 60;
  return hours > 0 ? `${hours} hr ${minutes} min` : `${minutes} min`;
}

function formatMiles(blackout) {
  if (!blackout) {
    return 'None';
  }
  const low = Math.round(blackout.min_miles);
  const high = Math.round(blackout.max_miles);
  return low === high ? `${low} mi` : `${low}–${high} mi`;
}

function showSummary(race, summary) {
  const pace = Math.round(summary.minutes_per_mile * 60);
  const paceText = `${Math.floor(pace / 60)}:${String(pace % 60).padStart(2, '0')}`;
  const margin = summary.margin_hours;

  document.getElementById('pageTitle').textContent = race.name;
  document.getElementById('pageSubtitle').textContent =
    `${formatDate(race.start_time)} start · ${race.distance_miles} mi · ${paceText} per mile · cutoff ${formatTime(summary.cutoff_time)}`;
  document.getElementById('targetHours').value = race.target_hours;
  document.getElementById('crewStops').textContent = summary.crew_stops;
  document.getElementById('blackoutMiles').textContent = formatMiles(summary.blackout);
  document.getElementById('projectedFinish').textContent = formatTime(
    summary.projected_finish
  );
  document.getElementById('cutoffMargin').textContent =
    margin >= 0 ? `${+margin.toFixed(1)} hr` : `${+Math.abs(margin).toFixed(1)} hr over`;
  document.getElementById('marginTile').classList.toggle('alert', margin < 0);
}

function makeBlackoutRow(blackout) {
  const row = make('tr', '', 'blackout');
  const cell = addCell(row, make('strong', `Crew blackout: ${formatMiles(blackout)}`));
  cell.colSpan = 7;
  const end =
    blackout.to_mile === blackout.to_mile_max
      ? `mile ${blackout.to_mile}`
      : `mile ${blackout.to_mile} or ${blackout.to_mile_max}, depending on your group draw`;
  cell.append(
    make('div', `No crew access from mile ${blackout.from_mile} to ${end}. Pack drop bags before this stretch.`)
  );
  return row;
}

function showTimeline(stations, blackout) {
  const rows = document.getElementById('timelineRows');
  rows.replaceChildren();
  if (stations.length === 0) {
    const row = make('tr');
    addCell(row, 'No aid stations yet. Use Edit stations to add them.').colSpan = 7;
    rows.append(row);
  }

  stations.forEach((station) => {
    const row = make('tr');
    const isCrewStop = station.crew_access !== 'No crew';

    addCell(row, station.mile.toFixed(1), 'number');
    addCell(row, make('strong', station.name)).append(make('small', station.notes || ''));

    const eta = addCell(row, make('span', formatTime(station.eta), 'number'));
    if (station.cutoff_time) {
      const late = station.eta > station.cutoff_time;
      eta.append(
        make('small', `${late ? 'Misses cutoff' : 'Cutoff'} ${formatTime(station.cutoff_time)}`)
      );
    }

    addCell(row, accessBadge(station.crew_access));

    // These three are filled in when their own API call finishes.
    const waiting = isCrewStop ? 'Loading...' : '—';
    addCell(row, waiting, 'no-wrap').id = `drive-${station.id}`;
    addCell(row, waiting, 'no-wrap').id = `headlamp-${station.id}`;
    addCell(row, 'Loading...', 'no-wrap').id = `weather-${station.id}`;
    rows.append(row);

    if (blackout && station.mile === blackout.from_mile && blackout.max_miles > 0) {
      rows.append(makeBlackoutRow(blackout));
    }
  });
}

function fillCell(id, ...content) {
  const cell = document.getElementById(id);
  if (cell) {
    cell.replaceChildren(...content);
  }
}

async function loadDriveTimes(stations) {
  const crewStops = stations.filter((station) => station.crew_access !== 'No crew');
  crewStops.forEach((stop) => fillCell(`drive-${stop.id}`, '—'));

  const { legs, route } = await api(`/api/drive-times?race_id=${currentRace.id}`);
  legs.forEach((leg) => {
    fillCell(
      `drive-${leg.to_station_id}`,
      formatDrive(leg),
      make('small', `${leg.miles.toFixed(1)} mi`)
    );
  });
  if (map && route) {
    const line = L.geoJSON(route, { style: { color: '#005345', weight: 4 } }).addTo(map);
    line.bringToBack();
    mapLayers.push(line);
  }
}

async function loadDaylight() {
  const colors = {
    'Dark on arrival': 'badge blue',
    'Dark before next stop': 'badge amber',
    Daylight: 'badge green',
  };
  const stops = await api(`/api/daylight?race_id=${currentRace.id}`);
  stops.forEach((stop) => {
    fillCell(
      `headlamp-${stop.station_id}`,
      make('span', stop.headlamp, colors[stop.headlamp]),
      make('small', `Light ${formatTime(stop.sunrise).slice(4)} to ${formatTime(stop.sunset).slice(4)}`)
    );
  });
}

async function loadWeather() {
  const { source, stations } = await api(`/api/weather?race_id=${currentRace.id}`);
  document.getElementById('weatherNote').textContent = weatherSourceText(source);
  stations.forEach((station) => {
    const hour = station.at_eta;
    if (!hour || hour.temperature === null) {
      fillCell(`weather-${station.station_id}`, 'Not available');
      return;
    }
    fillCell(
      `weather-${station.station_id}`,
      make('span', `${Math.round(hour.temperature)}°F`, 'number'),
      make('small', `${describeRain(hour)}, ${Math.round(hour.wind)} mph wind`)
    );
  });
}

async function loadSchedule() {
  showError('', 'extraErrors');
  const { race, stations, summary } = await api(
    `/api/stations?race_id=${currentRace.id}`
  );
  document.getElementById('plan').hidden = false;
  document.getElementById('editLink').href = `setup.html?race=${race.id}`;
  showSummary(race, summary);
  showTimeline(stations, summary.blackout);

  if (!map) {
    map = drawMap([]);
  }
  mapLayers.forEach((layer) => layer.remove());
  mapLayers = map ? [addMarkers(map, stations)] : [];

  if (stations.length === 0) {
    return;
  }

  // Run these at the same time. If one API is down, the others still show.
  const jobs = [
    { prefix: 'drive', work: loadDriveTimes(stations) },
    { prefix: 'headlamp', work: loadDaylight() },
    { prefix: 'weather', work: loadWeather() },
  ];
  const results = await Promise.allSettled(jobs.map((job) => job.work));
  const errors = [];
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      errors.push(result.reason.message);
      document
        .querySelectorAll(`[id^="${jobs[index].prefix}-"]`)
        .forEach((cell) => cell.replaceChildren('Not available'));
    }
  });
  showError(errors.join(' '), 'extraErrors');
}

async function changePace(event) {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  showError('');
  try {
    await api(`/api/races/${currentRace.id}`, 'PATCH', {
      target_hours: document.getElementById('targetHours').value,
    });
    await loadSchedule();
  } catch (error) {
    showError(error.message);
  }
  button.disabled = false;
}

async function start() {
  try {
    currentRace = await setUpRacePicker();
    if (currentRace) {
      await loadSchedule();
    }
  } catch (error) {
    showError(error.message);
  }
}

document.getElementById('paceForm').addEventListener('submit', changePace);
start();
