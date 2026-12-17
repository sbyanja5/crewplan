const express = require('express');
const bodyParser = require('body-parser');
const supabaseClient = require('@supabase/supabase-js');
const dotenv = require('dotenv');
const planner = require('./planner');

dotenv.config();
const app = express();
const port = process.env.PORT || 3000;

app.use(bodyParser.json());
app.use(express.static(__dirname + '/public'));

// Initialize Supabase Client
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;
const supabase =
  supabaseUrl && supabaseKey
    ? supabaseClient.createClient(supabaseUrl, supabaseKey)
    : null;

const CREW_ACCESS = ['Crew access', 'Shuttle only', 'Group draw', 'No crew'];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// An error with a message that is safe to show the user.
function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// Returns the database client, or explains what's missing from the setup.
function db() {
  if (!supabase) {
    throw httpError(
      500,
      'The database is not set up. Add SUPABASE_URL and SUPABASE_KEY.'
    );
  }
  return supabase;
}

// Supabase returns { data, error }. This hands back the data or throws.
function checkResult({ data, error }) {
  if (error) {
    console.log(`Database error: ${JSON.stringify(error)}`);
    throw httpError(500, 'The database could not complete that request.');
  }
  return data;
}

function requireId(value, label) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) {
    throw httpError(400, `${label} must be a whole number above 0.`);
  }
  return id;
}

function requireText(value, label) {
  if (typeof value !== 'string' || !value.trim() || value.length > 200) {
    throw httpError(400, `${label} is required (200 characters at most).`);
  }
  return value.trim();
}

function requireNumber(value, label, min, max) {
  const number =
    value === '' || value === null || value === undefined ? NaN : Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw httpError(400, `${label} must be a number from ${min} to ${max}.`);
  }
  return number;
}

function optionalNumber(value, label, min, max) {
  if (value === '' || value === null || value === undefined) {
    return null;
  }
  return requireNumber(value, label, min, max);
}

function requireTimezone(value) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value || 'missing' });
    return value;
  } catch {
    throw httpError(400, 'Timezone is not valid. Example: America/Denver');
  }
}

function requireAccess(value) {
  if (!CREW_ACCESS.includes(value)) {
    throw httpError(400, `Crew access must be one of: ${CREW_ACCESS.join(', ')}`);
  }
  return value;
}

// Gets JSON from an outside API. Any failure becomes a clear 502 message.
async function getJson(url, apiName) {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'CrewPlan/1.0 (INST377 student project)' },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      throw new Error(`status ${response.status}`);
    }
    return await response.json();
  } catch (error) {
    console.log(`${apiName} failed: ${error.message}`);
    throw httpError(502, `${apiName} is not responding right now. Try again soon.`);
  }
}

// Loads a race and its stations with arrival times already worked out.
async function loadPlan(raceIdText) {
  const raceId = requireId(raceIdText, 'race_id');
  const race = checkResult(
    await db().from('races').select().eq('id', raceId).maybeSingle()
  );
  if (!race) {
    throw httpError(404, 'That race does not exist.');
  }
  const rows = checkResult(
    await db().from('stations').select().eq('race_id', raceId)
  );
  return { race, stations: planner.addEtas(race, rows) };
}

// ---------------------------------------------------------------------------
// Races
// ---------------------------------------------------------------------------

app.get('/api/races', async (req, res) => {
  const races = checkResult(
    await db().from('races').select().order('start_time', { ascending: false })
  );
  const stations = checkResult(await db().from('stations').select());

  res.json(
    races.map((race) => {
      const raceStations = planner.addEtas(
        race,
        stations.filter((station) => station.race_id === race.id)
      );
      return {
        ...race,
        station_count: raceStations.length,
        crew_stops: planner.summarize(race, raceStations).crew_stops,
      };
    })
  );
});

app.post('/api/races', async (req, res) => {
  const body = req.body || {};
  const startTime = String(body.start_time || '');
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(startTime) ||
    Number.isNaN(Date.parse(`${startTime}:00Z`))
  ) {
    throw httpError(400, 'Start time is required. Example: 2026-10-09T06:00');
  }

  const race = checkResult(
    await db()
      .from('races')
      .insert([
        {
          name: requireText(body.name, 'Race name'),
          location: body.location ? requireText(body.location, 'Location') : null,
          start_time: startTime,
          timezone: requireTimezone(body.timezone),
          distance_miles: requireNumber(body.distance_miles, 'Distance', 1, 1000),
          target_hours: requireNumber(body.target_hours, 'Target finish', 0.5, 500),
          cutoff_hours: requireNumber(body.cutoff_hours, 'Race cutoff', 0.5, 500),
        },
      ])
      .select()
      .single()
  );
  res.status(201).json(race);
});

// Changes the target finish time, which moves every ETA.
app.patch('/api/races/:id', async (req, res) => {
  const id = requireId(req.params.id, 'Race id');
  const targetHours = requireNumber(
    (req.body || {}).target_hours,
    'Target finish',
    0.5,
    500
  );
  const rows = checkResult(
    await db()
      .from('races')
      .update({ target_hours: targetHours })
      .eq('id', id)
      .select()
  );
  if (rows.length === 0) {
    throw httpError(404, 'That race does not exist.');
  }
  res.json(rows[0]);
});

// ---------------------------------------------------------------------------
// Aid stations
// ---------------------------------------------------------------------------

app.get('/api/stations', async (req, res) => {
  const { race, stations } = await loadPlan(req.query.race_id);
  res.json({ race, stations, summary: planner.summarize(race, stations) });
});

app.post('/api/stations', async (req, res) => {
  const body = req.body || {};
  const { race } = await loadPlan(body.race_id);

  const station = checkResult(
    await db()
      .from('stations')
      .insert([
        {
          race_id: race.id,
          name: requireText(body.name, 'Station name'),
          mile: requireNumber(body.mile, 'Mile', 0, race.distance_miles),
          latitude: requireNumber(body.latitude, 'Latitude', -90, 90),
          longitude: requireNumber(body.longitude, 'Longitude', -180, 180),
          crew_access: requireAccess(body.crew_access),
          cutoff_hours: optionalNumber(body.cutoff_hours, 'Station cutoff', 0, 500),
          notes: body.notes ? requireText(body.notes, 'Notes') : null,
        },
      ])
      .select()
      .single()
  );
  res.status(201).json(station);
});

app.patch('/api/stations/:id', async (req, res) => {
  const id = requireId(req.params.id, 'Station id');
  const rows = checkResult(
    await db()
      .from('stations')
      .update({ crew_access: requireAccess((req.body || {}).crew_access) })
      .eq('id', id)
      .select()
  );
  if (rows.length === 0) {
    throw httpError(404, 'That station does not exist.');
  }
  res.json(rows[0]);
});

app.delete('/api/stations/:id', async (req, res) => {
  const id = requireId(req.params.id, 'Station id');
  checkResult(await db().from('stations').delete().eq('id', id));
  res.json({ deleted: id });
});

// ---------------------------------------------------------------------------
// Packing checklist (gear and food)
// ---------------------------------------------------------------------------

app.get('/api/checklist', async (req, res) => {
  const raceId = requireId(req.query.race_id, 'race_id');
  res.json(
    checkResult(
      await db().from('checklist_items').select().eq('race_id', raceId).order('id')
    )
  );
});

app.post('/api/checklist', async (req, res) => {
  const body = req.body || {};
  const { race } = await loadPlan(body.race_id);
  const quantity = requireNumber(body.quantity, 'Quantity', 1, 999);
  if (!Number.isInteger(quantity)) {
    throw httpError(400, 'Quantity must be a whole number.');
  }

  const item = checkResult(
    await db()
      .from('checklist_items')
      .insert([
        {
          race_id: race.id,
          name: requireText(body.name, 'Item name'),
          quantity,
          calories: optionalNumber(body.calories, 'Calories', 0, 100000),
          carbs_g: optionalNumber(body.carbs_g, 'Carbs', 0, 100000),
          sodium_mg: optionalNumber(body.sodium_mg, 'Sodium', 0, 1000000),
        },
      ])
      .select()
      .single()
  );
  res.status(201).json(item);
});

app.patch('/api/checklist/:id', async (req, res) => {
  const id = requireId(req.params.id, 'Item id');
  const packed = (req.body || {}).packed;
  if (typeof packed !== 'boolean') {
    throw httpError(400, 'packed must be true or false.');
  }
  const rows = checkResult(
    await db().from('checklist_items').update({ packed }).eq('id', id).select()
  );
  if (rows.length === 0) {
    throw httpError(404, 'That item does not exist.');
  }
  res.json(rows[0]);
});

app.delete('/api/checklist/:id', async (req, res) => {
  const id = requireId(req.params.id, 'Item id');
  checkResult(await db().from('checklist_items').delete().eq('id', id));
  res.json({ deleted: id });
});

// ---------------------------------------------------------------------------
// Outside APIs. The browser never calls these directly, only through here.
// ---------------------------------------------------------------------------

// Nominatim: place name -> coordinates
app.get('/api/geocode', async (req, res) => {
  const params = new URLSearchParams({
    q: requireText(req.query.q, 'Search text'),
    format: 'json',
    limit: '5',
  });
  const places = await getJson(
    `https://nominatim.openstreetmap.org/search?${params}`,
    'Nominatim (place search)'
  );
  res.json(
    places.map((place) => ({
      name: place.display_name,
      latitude: Number(place.lat),
      longitude: Number(place.lon),
    }))
  );
});

// OSRM: drive time and distance between each crew stop
app.get('/api/drive-times', async (req, res) => {
  const { stations } = await loadPlan(req.query.race_id);
  const stops = stations.filter(planner.isCrewStop);
  if (stops.length < 2) {
    res.json({ legs: [], route: null });
    return;
  }

  // OSRM wants longitude first, then latitude.
  const points = stops
    .map((stop) => `${stop.longitude},${stop.latitude}`)
    .join(';');
  const result = await getJson(
    `https://router.project-osrm.org/route/v1/driving/${points}?overview=simplified&geometries=geojson`,
    'OSRM (drive times)'
  );
  const route = result.routes[0];

  res.json({
    legs: route.legs.map((leg, index) => ({
      from_station_id: stops[index].id,
      to_station_id: stops[index + 1].id,
      miles: leg.distance / 1609.344,
      minutes: leg.duration / 60,
    })),
    route: route.geometry,
  });
});

// Sunrise-Sunset: does the runner need a headlamp at each crew stop?
app.get('/api/daylight', async (req, res) => {
  const { race, stations } = await loadPlan(req.query.race_id);
  const stops = stations.filter(planner.isCrewStop);

  const results = await Promise.all(
    stops.map(async (stop, index) => {
      const params = new URLSearchParams({
        lat: stop.latitude,
        lng: stop.longitude,
        date: stop.eta.slice(0, 10),
        formatted: '0',
      });
      const sun = await getJson(
        `https://api.sunrise-sunset.org/json?${params}`,
        'Sunrise-Sunset'
      );
      const sunrise = planner.utcToLocal(sun.results.sunrise, race.timezone);
      const sunset = planner.utcToLocal(sun.results.sunset, race.timezone);
      const nextStop = stops[index + 1];
      return {
        station_id: stop.id,
        sunrise,
        sunset,
        headlamp: planner.headlampStatus(
          stop.eta,
          nextStop ? nextStop.eta : null,
          sunrise,
          sunset
        ),
      };
    })
  );
  res.json(results);
});

// Open-Meteo: hourly weather at every station, plus the hour the runner arrives
app.get('/api/weather', async (req, res) => {
  const { race, stations } = await loadPlan(req.query.race_id);
  if (stations.length === 0) {
    res.json({ source: 'forecast', stations: [] });
    return;
  }

  const raceStart = race.start_time.slice(0, 10);
  const raceEnd = planner.addHours(race.start_time, race.target_hours).slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  const { source, shift_days: shift } = planner.chooseWeatherSource(
    raceStart,
    raceEnd,
    today
  );

  const hourly = ['temperature_2m', 'precipitation', 'wind_speed_10m'];
  if (source === 'forecast') {
    hourly.push('precipitation_probability');
  }
  const params = new URLSearchParams({
    latitude: stations.map((station) => station.latitude).join(','),
    longitude: stations.map((station) => station.longitude).join(','),
    start_date: planner.addDays(raceStart, -shift),
    end_date: planner.addDays(raceEnd, -shift),
    hourly: hourly.join(','),
    temperature_unit: 'fahrenheit',
    wind_speed_unit: 'mph',
    precipitation_unit: 'inch',
    timezone: race.timezone,
  });
  const host =
    source === 'forecast'
      ? 'https://api.open-meteo.com/v1/forecast'
      : 'https://archive-api.open-meteo.com/v1/archive';
  const result = await getJson(`${host}?${params}`, 'Open-Meteo (weather)');

  // Several stations come back as a list. A single station is one object.
  const places = Array.isArray(result) ? result : [result];

  res.json({
    source,
    stations: stations.map((station, index) => {
      const data = places[index].hourly;
      const hours = data.time.map((time, hour) => ({
        time: planner.addHours(time, shift * 24),
        temperature: data.temperature_2m[hour],
        rain_inches: data.precipitation[hour],
        rain_chance: data.precipitation_probability
          ? data.precipitation_probability[hour]
          : null,
        wind: data.wind_speed_10m[hour],
      }));
      const etaHour = `${station.eta.slice(0, 13)}:00`;
      return {
        station_id: station.id,
        name: station.name,
        mile: station.mile,
        eta: station.eta,
        at_eta: hours.find((hour) => hour.time === etaHour) || null,
        hours,
      };
    }),
  });
});

// USDA FoodData Central: calories, carbs and sodium per serving
app.get('/api/foods', async (req, res) => {
  const params = new URLSearchParams({
    query: requireText(req.query.q, 'Search text'),
    pageSize: '8',
    dataType: 'Branded,SR Legacy',
    api_key: process.env.USDA_API_KEY || 'DEMO_KEY',
  });
  const result = await getJson(
    `https://api.nal.usda.gov/fdc/v1/foods/search?${params}`,
    'USDA FoodData Central'
  );

  res.json(
    result.foods.map((food) => {
      // USDA lists nutrients per 100 g, so scale them to one serving.
      const serving = food.servingSize || 100;
      const perServing = (nutrientNumber) => {
        const nutrient = food.foodNutrients.find(
          (item) => String(item.nutrientNumber) === nutrientNumber
        );
        return nutrient && Number.isFinite(nutrient.value)
          ? Math.round(nutrient.value * serving) / 100
          : null;
      };
      const isLiquid = /^ml/i.test(food.servingSizeUnit || '');
      return {
        name: food.description,
        brand: food.brandName || food.brandOwner || null,
        serving: `${Math.round(serving)} ${isLiquid ? 'ml' : 'g'}`,
        calories: perServing('208'),
        carbs_g: perServing('205'),
        sodium_mg: perServing('307'),
      };
    })
  );
});

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

app.use('/api', (req, res) => {
  res.status(404).json({ message: 'There is no API endpoint at that address.' });
});

app.use((error, req, res, next) => {
  if (!error.status) {
    console.log(error);
  }
  res.status(error.status || 500).json({
    message: error.status ? error.message : 'Something went wrong on the server.',
  });
});

// Vercel imports the app. Running "npm start" or "node index.js" starts it here.
if (require.main === module) {
  app.listen(port, () => {
    console.log(`App is available on port: ${port}`);
  });
}

module.exports = app;
