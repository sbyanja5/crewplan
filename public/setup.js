// Race Setup page: create a race, then add its aid stations

const raceId = getRaceId();
let map = null;
let markers = null;
let newPin = null;

function valueOf(id) {
  return document.getElementById(id).value;
}

// ---------- Step 1: the race ----------

async function saveRace(event) {
  event.preventDefault();
  showError('');
  const button = event.submitter;
  button.disabled = true;
  try {
    const race = await api('/api/races', 'POST', {
      name: valueOf('raceName'),
      location: valueOf('raceLocation'),
      start_time: valueOf('raceStart'),
      timezone: valueOf('raceTimezone'),
      distance_miles: valueOf('raceDistance'),
      target_hours: valueOf('raceTarget'),
      cutoff_hours: valueOf('raceCutoff'),
    });
    window.location.href = `setup.html?race=${race.id}`;
  } catch (error) {
    showError(error.message);
    button.disabled = false;
  }
}

// ---------- Step 2: the stations ----------

function setCoordinates(latitude, longitude) {
  document.getElementById('stationLatitude').value = latitude.toFixed(5);
  document.getElementById('stationLongitude').value = longitude.toFixed(5);
  if (!map) {
    return;
  }
  if (newPin) {
    newPin.remove();
  }
  newPin = L.marker([latitude, longitude]).addTo(map);
  map.setView([latitude, longitude], Math.max(map.getZoom(), 10));
}

async function searchPlaces(event) {
  event.preventDefault();
  const list = document.getElementById('searchResults');
  const button = event.submitter;
  list.replaceChildren();
  showError('', 'searchMessage');
  button.disabled = true;
  try {
    const places = await api(
      `/api/geocode?q=${encodeURIComponent(valueOf('searchText'))}`
    );
    if (places.length === 0) {
      showError('No places found. Try a nearby town or click the map.', 'searchMessage');
    }
    places.forEach((place) => {
      const choice = make('button', place.name);
      choice.type = 'button';
      choice.addEventListener('click', () => {
        setCoordinates(place.latitude, place.longitude);
        const nameBox = document.getElementById('stationName');
        if (!nameBox.value) {
          nameBox.value = place.name.split(',')[0];
        }
        list.replaceChildren();
      });
      const item = make('li');
      item.append(choice);
      list.append(item);
    });
  } catch (error) {
    showError(error.message, 'searchMessage');
  }
  button.disabled = false;
}

async function saveStation(event) {
  event.preventDefault();
  const button = event.submitter;
  showError('', 'stationMessage');
  button.disabled = true;
  try {
    await api('/api/stations', 'POST', {
      race_id: raceId,
      name: valueOf('stationName'),
      mile: valueOf('stationMile'),
      latitude: valueOf('stationLatitude'),
      longitude: valueOf('stationLongitude'),
      crew_access: valueOf('stationAccess'),
      cutoff_hours: valueOf('stationCutoff'),
      notes: valueOf('stationNotes'),
    });
    document.getElementById('stationForm').reset();
    if (newPin) {
      newPin.remove();
    }
    await loadStations();
  } catch (error) {
    showError(error.message, 'stationMessage');
  }
  button.disabled = false;
}

function makeAccessPicker(station) {
  const picker = document.getElementById('stationAccess').cloneNode(true);
  picker.removeAttribute('id');
  picker.setAttribute('aria-label', `Crew access at ${station.name}`);
  picker.value = station.crew_access;
  picker.addEventListener('change', async () => {
    try {
      await api(`/api/stations/${station.id}`, 'PATCH', { crew_access: picker.value });
      await loadStations();
    } catch (error) {
      picker.value = station.crew_access;
      showError(error.message);
    }
  });
  return picker;
}

function makeRemoveButton(station) {
  const button = make('button', 'Remove', 'plain small');
  button.setAttribute('aria-label', `Remove ${station.name}`);
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await api(`/api/stations/${station.id}`, 'DELETE');
      await loadStations();
    } catch (error) {
      showError(error.message);
      button.disabled = false;
    }
  });
  return button;
}

async function loadStations() {
  const { race, stations } = await api(`/api/stations?race_id=${raceId}`);

  document.getElementById('pageTitle').textContent = race.name;
  document.getElementById('pageSubtitle').textContent =
    `${formatDate(race.start_time)} start · ${race.distance_miles} mi · ${race.cutoff_hours}-hour cutoff`;
  document.getElementById('stationMile').max = race.distance_miles;
  document.getElementById('scheduleLink').href = `schedule.html?race=${race.id}`;
  document.getElementById('stationSection').hidden = false;

  const rows = document.getElementById('stationRows');
  rows.replaceChildren();
  if (stations.length === 0) {
    const row = make('tr');
    addCell(row, 'No stations yet. Add the start line first (mile 0).').colSpan = 5;
    rows.append(row);
  }
  stations.forEach((station) => {
    const row = make('tr');
    addCell(row, station.mile.toFixed(1), 'number');
    addCell(row, station.name).append(make('small', station.notes || ''));
    addCell(
      row,
      `${station.latitude.toFixed(4)}, ${station.longitude.toFixed(4)}`,
      'number'
    );
    addCell(row, makeAccessPicker(station));
    addCell(row, makeRemoveButton(station));
    rows.append(row);
  });

  if (!map) {
    map = drawMap([]);
    if (map) {
      map.on('click', (event) => setCoordinates(event.latlng.lat, event.latlng.lng));
    }
  }
  if (map) {
    if (markers) {
      markers.remove();
    }
    markers = addMarkers(map, stations);
  }
}

// ---------- Start ----------

document.getElementById('raceForm').addEventListener('submit', saveRace);
document.getElementById('searchForm').addEventListener('submit', searchPlaces);
document.getElementById('stationForm').addEventListener('submit', saveStation);

if (raceId) {
  loadStations().catch((error) => showError(error.message));
} else {
  document.getElementById('raceForm').hidden = false;
}
