# CrewPlan

**Live site:** https://crewplan-two.vercel.app.

CrewPlan is a race planner for ultramarathon crews. Crews meet their runner at aid stations with
food, gear and support, often over several days and hundreds of miles. Most plan from shared
spreadsheets and PDF runner manuals, which don't answer the questions that matter during the race:

- Which aid stations can the crew actually reach?
- When will the runner get there?
- What will the weather and light be like when they do?

Enter a race, its aid stations and a target finish time. CrewPlan works out the arrival time at each
station, the drive between crew stops, whether the runner needs a headlamp, and the weather at that
place and hour. It also flags the longest stretch with no crew access and keeps a packing list with
nutrition totals.

## Why I built this
I built CrewPlan for my uncle, an ultrarunner whose 200+ mile races I crew. We plan from a shared spreadsheet and PDF runner manuals, and I wanted one place that shows where to be, when, and what the weather will be.

## Pages

| Page | What it's for |
| --- | --- |
| Home | All saved races |
| Race Setup | Create a race and add its aid stations |
| Crew Schedule | The main timeline: ETAs, access, drives, headlamps, weather, and a route map |
| Conditions | Weather at each station, with hourly charts |
| Nutrition | Food and gear packing list with calorie, carb and sodium totals |
| About | Who it's for and how it works |

## Target browsers

CrewPlan is built for current desktop versions of Chrome, Safari, Firefox and Edge. The layout also
adapts to phones, for Safari on iOS 16 or newer and Chrome on Android. Internet Explorer is not supported.

## Link to the Developer Manual

Jump to the [Developer Manual](#developer-manual) below, or read it as its own file:
[docs/developer-manual.md](docs/developer-manual.md).



---
##AI note
I used AI to assist me on this project.

## Developer Manual

This manual is for developers taking over CrewPlan. It assumes you know JavaScript,
Node.js and SQL, but nothing about how this system is put together.

### How it fits together

```
Browser (public/)  --fetch-->  Express server (index.js)  -->  Supabase database
                                        |
                                        +--> Nominatim, OSRM, Sunrise-Sunset,
                                             Open-Meteo, USDA FoodData Central
```

The browser only talks to our own server. The server holds the keys, does the race math,
and calls the database and outside APIs.

| File | What it does |
| --- | --- |
| `index.js` | Express server and every API endpoint |
| `planner.js` | Race math: ETAs, crew blackouts, headlamp status, which weather source to use |
| `public/` | One HTML file and one JavaScript file per page, plus `common.js` (shared helpers) and `styles.css` |
| `docs/schema.sql` | Creates the database tables |
| `docs/seed.sql` | Optional sample race (Moab 240) |
| `tests/` | Automated tests and the live API check |
| `vercel.json` | Sends every request on Vercel to `index.js` |

Two front-end libraries load from a CDN: **Leaflet** (maps on Race Setup and Crew Schedule)
and **Chart.js** (charts on Conditions).

### Install

You need [Node.js](https://nodejs.org) 22 or newer and a free [Supabase](https://supabase.com) account.

1. Clone the repository and install the dependencies:

   ```bash
   git clone <this repository's URL>
   cd <the folder it creates>
   npm install
   ```

2. Create a Supabase project. Open **SQL Editor**, paste in all of `docs/schema.sql`, and run it.
   Do the same with `docs/seed.sql` if you want the sample race.
3. Copy `.env.example` to a new file named `.env` and fill it in:

   | Variable | Value |
   | --- | --- |
   | `SUPABASE_URL` | Your project URL, like `https://abcd.supabase.co` (nothing after `.co`) |
   | `SUPABASE_KEY` | The **secret** key, which starts with `sb_secret_`. The publishable key will not work, because the tables only allow the server. |
   | `USDA_API_KEY` | Free key from [FoodData Central](https://fdc.nal.usda.gov/api-key-signup). `DEMO_KEY` works for light testing. |

   Never commit `.env`. It is already in `.gitignore`.

### Run it

```bash
npm start
```

Open <http://localhost:3000>. The server restarts when you save a file.

**To deploy on Vercel:** import the GitHub repository at [vercel.com/new](https://vercel.com/new), add the
same three environment variables, and deploy. Every push to `main` updates the live site. If you
change an environment variable later, redeploy for it to take effect.

### Run the tests

```bash
npm test
```

These 14 tests cover the race math, input checks and API response handling. They need no keys or internet.

To check the real database and all five outside APIs, start the app, then run this in a second terminal:

```bash
npm run check-apis
npm run check-apis -- https://your-site.vercel.app   # or check the live site
```

### API endpoints

Requests and responses are JSON. Errors look like `{ "message": "..." }` with status 400 (bad input),
404 (not found), 500 (database or server) or 502 (an outside API failed). Times are the race's local clock time.

**Database endpoints**

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/races` | Lists all races with station and crew stop counts |
| POST | `/api/races` | Creates a race. Body: `name`, `start_time` (`2026-10-09T06:00`), `timezone` (`America/Denver`), `distance_miles`, `target_hours`, `cutoff_hours`, optional `location` |
| PATCH | `/api/races/:id` | Changes the target finish, which moves every ETA. Body: `target_hours` |
| GET | `/api/stations?race_id=1` | Returns the race, its stations with ETAs, and a summary (crew stops, longest blackout, projected finish, cutoff margin) |
| POST | `/api/stations` | Adds a station. Body: `race_id`, `name`, `mile`, `latitude`, `longitude`, `crew_access`, optional `cutoff_hours`, `notes` |
| PATCH | `/api/stations/:id` | Changes crew access. Body: `crew_access` |
| DELETE | `/api/stations/:id` | Removes a station |
| GET | `/api/checklist?race_id=1` | Lists packing items |
| POST | `/api/checklist` | Adds an item. Body: `race_id`, `name`, `quantity`, optional `calories`, `carbs_g`, `sodium_mg` (per serving) |
| PATCH | `/api/checklist/:id` | Marks an item packed or not. Body: `packed` (true or false) |
| DELETE | `/api/checklist/:id` | Removes an item |

`crew_access` is one of `Crew access`, `Shuttle only`, `Group draw` or `No crew`.

**Outside data endpoints**

| Method | Path | Gets data from | What it returns |
| --- | --- | --- | --- |
| GET | `/api/geocode?q=Moab` | Nominatim | Up to 5 matching places with coordinates |
| GET | `/api/drive-times?race_id=1` | OSRM | Drive time and miles between crew stops, plus the route line for the map |
| GET | `/api/daylight?race_id=1` | Sunrise-Sunset | Sunrise, sunset and headlamp status at each crew stop |
| GET | `/api/weather?race_id=1` | Open-Meteo | Hourly weather at every station and the hour the runner arrives |
| GET | `/api/foods?q=banana` | USDA FoodData Central | Up to 8 foods with calories, carbs and sodium per serving |

### Known bugs and limits

- **No accounts.** Anyone with the link can see and change every race.
- **ETAs assume one steady pace.** They don't account for climbs, sleep or time spent at aid stations.
- **Group draw drives.** When two group-draw stations are listed, the route drives to both. Set the one
  you weren't assigned to "No crew" after the draw.
- **Drive times are for normal roads.** OSRM doesn't know about closures, snow or high-clearance roads.
- **Clock changes.** A race that runs through a daylight saving change will be off by an hour after it.
- **Forecasts reach about two weeks.** Farther out, the app shows recorded weather from the same week in an earlier year and says so.
- **Sample race coordinates are approximate.** Check them against the runner manual before driving.
- **Free API limits.** Nominatim allows one search per second, and USDA's `DEMO_KEY` runs out quickly.
- **Races can't be edited or deleted in the app** beyond the target finish. Use the Supabase Table Editor.

### Roadmap

1. Sign-in, so each crew only sees its own races
2. Edit and delete races, and edit every station field
3. Log the runner's real arrival at a station and recalculate the rest from there
4. A separate packing list for each aid station
5. Pace that slows down over the race, with planned sleep stops
