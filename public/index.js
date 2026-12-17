// Home page: a card for every saved race

function makeStat(label, value) {
  const box = make('div');
  box.append(make('dt', label), make('dd', value));
  return box;
}

function makeRaceCard(race) {
  const card = make('article', '', 'card race-card');
  const isPast = new Date(race.start_time) < new Date();

  const top = make('div', '', 'card-top');
  top.append(
    make('span', isPast ? 'Past' : 'Upcoming', isPast ? 'badge' : 'badge green'),
    make('span', race.location || '', 'soft small-text')
  );

  const stats = make('dl');
  stats.append(
    makeStat('miles', race.distance_miles),
    makeStat('crew stops', race.crew_stops),
    makeStat('cutoff', `${race.cutoff_hours}h`)
  );

  const hasStations = race.station_count > 0;
  const link = make('a', hasStations ? 'Open plan' : 'Finish setup');
  link.href = `${hasStations ? 'schedule' : 'setup'}.html?race=${race.id}`;

  card.append(
    top,
    make('h3', race.name),
    make('p', `${formatDate(race.start_time)} start`, 'small-text'),
    stats,
    link
  );
  return card;
}

async function loadRaces() {
  const list = document.getElementById('raceList');
  try {
    const races = await api('/api/races');
    list.replaceChildren(...races.map(makeRaceCard));
  } catch (error) {
    list.replaceChildren();
    showError(error.message);
  }

  const addCard = make('a', '+ Add a race', 'add-card');
  addCard.href = 'setup.html';
  addCard.append(make('span', 'Name, date and start time, then your aid stations'));
  list.append(addCard);
}

loadRaces();
