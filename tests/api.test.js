// Tests that bad input is rejected before it reaches the database, and that
// outside API responses are simplified correctly. No internet or keys needed:
// the database address is fake and the outside APIs are replaced below.
process.env.SUPABASE_URL = 'http://localhost:1';
process.env.SUPABASE_KEY = 'test-key';

const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../index');

const realFetch = globalThis.fetch;
let server;
let base;

test.before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}`;
});
test.after(() => server.close());
test.afterEach(() => {
  globalThis.fetch = realFetch;
});

function replaceOutsideApi(reply, status = 200) {
  globalThis.fetch = async () => new Response(JSON.stringify(reply), { status });
}

function post(path, body) {
  return realFetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('every page loads', async () => {
  const pages = ['/', '/about.html', '/setup.html', '/schedule.html', '/conditions.html', '/nutrition.html'];
  for (const page of pages) {
    assert.equal((await realFetch(base + page)).status, 200, page);
  }
});

test('a race with a missing name or bad timezone is rejected', async () => {
  const good = {
    name: 'Test',
    start_time: '2027-03-20T07:00',
    timezone: 'America/Denver',
    distance_miles: 31,
    target_hours: 8,
    cutoff_hours: 9,
  };
  assert.equal((await post('/api/races', { ...good, name: ' ' })).status, 400);
  assert.equal((await post('/api/races', { ...good, timezone: 'Moab' })).status, 400);
  assert.equal((await post('/api/races', { ...good, start_time: 'soon' })).status, 400);
  assert.equal((await post('/api/races', { ...good, distance_miles: -5 })).status, 400);
});

test('station requests need a real race id', async () => {
  const response = await realFetch(`${base}/api/stations?race_id=abc`);
  assert.equal(response.status, 400);
  assert.match((await response.json()).message, /race_id/);
});

test('geocode returns names with number coordinates', async () => {
  replaceOutsideApi([{ display_name: 'Moab, Utah', lat: '38.57', lon: '-109.55' }]);
  const response = await realFetch(`${base}/api/geocode?q=Moab`);
  assert.deepEqual(await response.json(), [
    { name: 'Moab, Utah', latitude: 38.57, longitude: -109.55 },
  ]);
});

test('foods are scaled from 100 g to one serving', async () => {
  replaceOutsideApi({
    foods: [
      {
        description: 'ENERGY GEL',
        servingSize: 50,
        servingSizeUnit: 'g',
        foodNutrients: [
          { nutrientNumber: '208', value: 200 },
          { nutrientNumber: '205', value: 50 },
        ],
      },
    ],
  });
  const [food] = await (await realFetch(`${base}/api/foods?q=gel`)).json();
  assert.equal(food.calories, 100);
  assert.equal(food.carbs_g, 25);
  assert.equal(food.sodium_mg, null);
});

test('an outside API failure gives a clear 502 message', async () => {
  replaceOutsideApi({}, 503);
  const response = await realFetch(`${base}/api/geocode?q=Moab`);
  assert.equal(response.status, 502);
  assert.match((await response.json()).message, /Nominatim/);
});
