// common.js: helpers shared by every page

// Calls our own backend and returns the JSON. Throws an Error with the
// server's message when something goes wrong.
async function api(path, method = 'GET', body = null) {
  const options = { method };
  if (body) {
    options.headers = { 'content-type': 'application/json' };
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new Error("Can't reach the CrewPlan server. Check your connection.");
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(result.message || 'Something went wrong. Try again.');
  }
  return result;
}

// Makes an element. Text goes in with textContent, never innerHTML, so a race
// named "<script>" shows up as plain text and can't run.
function make(tag, text = '', className = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) {
    element.className = className;
  }
  return element;
}

// Adds a cell to a table row. Content can be text or another element.
function addCell(row, content, className = '') {
  const cell = make('td', '', className);
  cell.append(content);
  row.append(cell);
  return cell;
}

function showError(message, id = 'pageError') {
  document.getElementById(id).textContent = message;
}

// The race being viewed is kept in the address bar: schedule.html?race=3
function getRaceId() {
  return new URLSearchParams(window.location.search).get('race');
}

// Times come from the server as local race time, like "2026-10-09T06:00".
// Reading and printing them as UTC keeps the clock time exactly the same.
function formatTime(localTime) {
  return new Date(`${localTime.slice(0, 16)}:00Z`).toLocaleString('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatDate(localTime) {
  return new Date(`${localTime.slice(0, 16)}:00Z`).toLocaleString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function accessBadge(access) {
  const colors = {
    'Crew access': 'green',
    'Shuttle only': 'blue',
    'Group draw': 'amber',
    'No crew': '',
  };
  return make('span', access, `badge ${colors[access]}`);
}

// Explains which kind of weather the server sent back.
function weatherSourceText(source) {
  if (source === 'recorded') {
    return 'This race has already happened, so this is the recorded weather.';
  }
  if (source === 'last-year') {
    return 'This race is too far away for a forecast, so this is recorded weather from the same week in an earlier year. Check back two weeks before the race.';
  }
  return 'Live forecast for race week.';
}

function describeRain(hour) {
  if (hour.rain_chance !== null) {
    return `${hour.rain_chance}% rain`;
  }
  return hour.rain_inches > 0 ? `${hour.rain_inches.toFixed(2)} in rain` : 'No rain';
}

// Draws a map with a marker for each station. Returns null if Leaflet didn't load.
function drawMap(stations) {
  if (typeof L === 'undefined') {
    document.getElementById('map').textContent = 'The map could not load.';
    return null;
  }
  const map = L.map('map', { scrollWheelZoom: false }).setView([39.5, -98.35], 4);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '&copy; OpenStreetMap contributors',
  }).addTo(map);
  addMarkers(map, stations);
  return map;
}

function addMarkers(map, stations) {
  const layer = L.layerGroup().addTo(map);
  stations.forEach((station) => {
    L.circleMarker([station.latitude, station.longitude], {
      radius: 8,
      color: '#ffffff',
      weight: 2,
      fillColor: station.crew_access === 'No crew' ? '#6d7a74' : '#005345',
      fillOpacity: 1,
    })
      .bindPopup(make('span', `Mile ${station.mile}: ${station.name}`))
      .addTo(layer);
  });
  if (stations.length > 0) {
    map.fitBounds(
      stations.map((station) => [station.latitude, station.longitude]),
      { padding: [30, 30], maxZoom: 12 }
    );
  }
  return layer;
}

// Fills the race dropdown. Returns the chosen race, or null if there are none.
async function setUpRacePicker() {
  const picker = document.getElementById('racePicker');
  const races = await api('/api/races');
  if (races.length === 0) {
    picker.closest('label').hidden = true;
    document.getElementById('noRace').hidden = false;
    return null;
  }

  races.forEach((race) => {
    const option = make('option', race.name);
    option.value = race.id;
    picker.append(option);
  });

  const race = races.find((item) => String(item.id) === getRaceId()) || races[0];
  picker.value = race.id;
  picker.addEventListener('change', () => {
    window.location.search = `?race=${picker.value}`;
  });
  keepRaceInLinks(race.id);
  return race;
}

// Keeps you on the same race when you move between pages.
function keepRaceInLinks(raceId) {
  document.querySelectorAll('a[data-keep-race]').forEach((link) => {
    link.href = `${link.getAttribute('href').split('?')[0]}?race=${raceId}`;
  });
}

if (getRaceId()) {
  keepRaceInLinks(encodeURIComponent(getRaceId()));
}
