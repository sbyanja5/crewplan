// Checks your real setup: calls every endpoint on a RUNNING copy of CrewPlan,
// which calls the real Supabase database and all five outside APIs.
//
//   1. npm start            (leave it running)
//   2. npm run check-apis   (in a second terminal)
//
// To check the deployed site instead:
//   npm run check-apis -- https://your-site.vercel.app

const base = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
let failures = 0;

async function check(label, path, isGood) {
  try {
    const response = await fetch(base + path);
    const body = await response.json();
    if (!response.ok) {
      throw new Error(body.message || `status ${response.status}`);
    }
    if (!isGood(body)) {
      throw new Error('it answered, but the data was empty or incomplete');
    }
    console.log(`PASS  ${label}`);
    return body;
  } catch (error) {
    failures += 1;
    console.log(`FAIL  ${label}: ${error.message}`);
    return null;
  }
}

async function run() {
  console.log(`Checking ${base}\n`);
  const races = await check('Supabase, races', '/api/races', (body) => body.length > 0);
  await check('Nominatim, place search', '/api/geocode?q=Moab, Utah', (body) => body.length > 0);
  await check('USDA, food search', '/api/foods?q=banana', (body) =>
    body.some((food) => food.calories !== null)
  );

  const race = races && races.find((item) => item.crew_stops > 1);
  if (!race) {
    console.log('\nAdd a race with at least two crew stops (or run docs/seed.sql),');
    console.log('then run this again to check the other three APIs.');
    process.exitCode = 1;
    return;
  }
  const id = race.id;
  await check('Supabase, stations', `/api/stations?race_id=${id}`, (body) => body.stations.length > 1);
  await check('Supabase, checklist', `/api/checklist?race_id=${id}`, Array.isArray);
  await check('OSRM, drive times', `/api/drive-times?race_id=${id}`, (body) =>
    body.legs.some((leg) => leg.minutes > 0)
  );
  await check('Sunrise-Sunset, daylight', `/api/daylight?race_id=${id}`, (body) =>
    body.every((stop) => stop.sunrise < stop.sunset)
  );
  await check('Open-Meteo, weather', `/api/weather?race_id=${id}`, (body) =>
    body.stations.every((station) => station.at_eta && station.at_eta.temperature !== null)
  );

  console.log(failures ? `\n${failures} check(s) failed.` : '\nEverything works.');
  process.exitCode = failures ? 1 : 0;
}

run();
