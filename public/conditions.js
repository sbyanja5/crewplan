// Conditions page: weather at each station, drawn with Chart.js

const GREEN = '#005345';
const ORANGE = '#e8681a';
let weather = null;
let temperatureChart = null;
let rainChart = null;

function showTable() {
  const rows = document.getElementById('weatherRows');
  rows.replaceChildren();
  weather.stations.forEach((station) => {
    const hour = station.at_eta;
    const row = make('tr');
    addCell(row, station.mile.toFixed(1), 'number');
    addCell(row, make('strong', station.name));
    addCell(row, formatTime(station.eta), 'number');
    if (hour && hour.temperature !== null) {
      addCell(row, `${Math.round(hour.temperature)}°F`, 'number');
      addCell(row, describeRain(hour));
      addCell(row, `${Math.round(hour.wind)} mph`);
    } else {
      addCell(row, 'Not available').colSpan = 3;
    }
    rows.append(row);
  });
}

// Settings both charts share.
function chartOptions(unit, yAxis) {
  return {
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: { callbacks: { label: (item) => `${item.parsed.y}${unit}` } },
    },
    scales: {
      x: { grid: { display: false }, ticks: { maxTicksLimit: 9, maxRotation: 0 } },
      y: { border: { display: false }, grid: { color: '#e3e7e5' }, ticks: { maxTicksLimit: 6 }, ...yAxis },
    },
  };
}

function showCharts(stationId) {
  const station = weather.stations.find((item) => item.station_id === stationId);
  const isForecast = weather.source === 'forecast';
  const labels = station.hours.map((hour) => formatTime(hour.time));
  const isArrival = (hour) => hour.time === `${station.eta.slice(0, 13)}:00`;

  document.getElementById('chartTitle').textContent = `Hour by hour at ${station.name}`;
  document.getElementById('rainTitle').textContent = isForecast
    ? 'Rain chance (%)'
    : 'Rain (inches)';

  if (typeof Chart === 'undefined') {
    showError('The charts could not load. The table above still works.');
    return;
  }
  if (temperatureChart) {
    temperatureChart.destroy();
    rainChart.destroy();
  }
  Chart.defaults.font.family = "'IBM Plex Sans', Arial, sans-serif";
  Chart.defaults.font.size = 13;
  Chart.defaults.color = '#4a5752';

  temperatureChart = new Chart(document.getElementById('temperatureChart'), {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          data: station.hours.map((hour) => hour.temperature),
          borderColor: GREEN,
          borderWidth: 2,
          tension: 0.3,
          pointRadius: station.hours.map((hour) => (isArrival(hour) ? 7 : 0)),
          pointBackgroundColor: ORANGE,
          pointBorderColor: '#ffffff',
          pointBorderWidth: 2,
        },
      ],
    },
    options: chartOptions('°F', { grace: '10%' }),
  });

  rainChart = new Chart(document.getElementById('rainChart'), {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          data: station.hours.map((hour) =>
            isForecast ? hour.rain_chance : hour.rain_inches
          ),
          backgroundColor: station.hours.map((hour) =>
            isArrival(hour) ? ORANGE : GREEN
          ),
          borderRadius: 4,
          categoryPercentage: 1,
          barPercentage: 0.8,
        },
      ],
    },
    options: chartOptions(
      isForecast ? '%' : ' in',
      isForecast ? { min: 0, max: 100 } : { min: 0, suggestedMax: 0.1 }
    ),
  });
}

async function start() {
  try {
    const race = await setUpRacePicker();
    if (!race) {
      return;
    }
    document.getElementById('pageTitle').textContent = `${race.name} conditions`;
    document.getElementById('pageSubtitle').textContent = 'Loading weather...';
    weather = await api(`/api/weather?race_id=${race.id}`);
    if (weather.stations.length === 0) {
      document.getElementById('pageSubtitle').textContent =
        'Add aid stations in Race Setup to see their weather.';
      return;
    }
    document.getElementById('pageSubtitle').textContent =
      'Weather at each station when the runner gets there.';
    document.getElementById('weatherNote').textContent = weatherSourceText(
      weather.source
    );
    document.getElementById('plan').hidden = false;
    showTable();

    const picker = document.getElementById('stationPicker');
    weather.stations.forEach((station) => {
      const option = make('option', `Mile ${station.mile}: ${station.name}`);
      option.value = station.station_id;
      picker.append(option);
    });
    picker.addEventListener('change', () => showCharts(Number(picker.value)));
    showCharts(weather.stations[0].station_id);
  } catch (error) {
    document.getElementById('pageSubtitle').textContent = '';
    showError(error.message);
  }
}

start();
