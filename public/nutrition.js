// Nutrition page: search USDA foods and keep a packing list that saves

let race = null;

function formatAmount(value, unit) {
  return value === null ? '—' : `${Math.round(value).toLocaleString()}${unit}`;
}

// Adds up one nutrient across the whole list (per serving x quantity).
function total(items, nutrient) {
  return items.reduce((sum, item) => sum + (item[nutrient] || 0) * item.quantity, 0);
}

function showTotals(items) {
  const packed = items.filter((item) => item.packed).length;
  const calories = total(items, 'calories');
  const carbs = total(items, 'carbs_g');
  document.getElementById('packedCount').textContent = `${packed} of ${items.length}`;
  document.getElementById('totalCalories').textContent = formatAmount(calories, '');
  document.getElementById('totalCarbs').textContent = formatAmount(carbs, ' g');
  document.getElementById('totalSodium').textContent = formatAmount(
    total(items, 'sodium_mg'),
    ' mg'
  );
  document.getElementById('perHour').textContent =
    `Spread over a ${race.target_hours}-hour finish, that is about ` +
    `${Math.round(calories / race.target_hours)} calories and ` +
    `${Math.round(carbs / race.target_hours)} g of carbs per hour.`;
}

function makePackedBox(item) {
  const box = make('input');
  box.type = 'checkbox';
  box.checked = item.packed;
  box.setAttribute('aria-label', `${item.name} packed`);
  box.addEventListener('change', async () => {
    try {
      await api(`/api/checklist/${item.id}`, 'PATCH', { packed: box.checked });
      await loadItems();
    } catch (error) {
      box.checked = item.packed;
      showError(error.message);
    }
  });
  return box;
}

function makeRemoveButton(item) {
  const button = make('button', 'Remove', 'plain small');
  button.setAttribute('aria-label', `Remove ${item.name}`);
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await api(`/api/checklist/${item.id}`, 'DELETE');
      await loadItems();
    } catch (error) {
      showError(error.message);
      button.disabled = false;
    }
  });
  return button;
}

async function loadItems() {
  const items = await api(`/api/checklist?race_id=${race.id}`);
  const rows = document.getElementById('itemRows');
  rows.replaceChildren();
  if (items.length === 0) {
    const row = make('tr');
    addCell(row, 'Nothing on the list yet. Add food or gear above.').colSpan = 7;
    rows.append(row);
  }
  items.forEach((item) => {
    const row = make('tr', '', item.packed ? 'packed-row' : '');
    const times = (value) => (value === null ? null : value * item.quantity);
    addCell(row, makePackedBox(item));
    addCell(row, item.name, 'item-name');
    addCell(row, String(item.quantity), 'number');
    addCell(row, formatAmount(times(item.calories), ''), 'number');
    addCell(row, formatAmount(times(item.carbs_g), ' g'), 'number');
    addCell(row, formatAmount(times(item.sodium_mg), ' mg'), 'number');
    addCell(row, makeRemoveButton(item));
    rows.append(row);
  });
  showTotals(items);
}

async function addFood(food, servings, button) {
  button.disabled = true;
  showError('', 'foodMessage');
  try {
    const name = food.brand ? `${food.name} (${food.brand})` : food.name;
    await api('/api/checklist', 'POST', {
      race_id: race.id,
      name: `${name.slice(0, 170)}, ${food.serving} serving`,
      quantity: servings,
      calories: food.calories,
      carbs_g: food.carbs_g,
      sodium_mg: food.sodium_mg,
    });
    await loadItems();
  } catch (error) {
    showError(error.message, 'foodMessage');
  }
  button.disabled = false;
}

// One search result: the food, how many servings, and an Add button.
function makeFoodResult(food) {
  const item = make('li', '', 'food-result');
  const text = make('div', food.name);
  text.append(
    make('small', food.brand || 'Generic food'),
    make(
      'small',
      `Per ${food.serving}: ${formatAmount(food.calories, ' cal')}, ` +
        `${formatAmount(food.carbs_g, ' g carbs')}, ` +
        `${formatAmount(food.sodium_mg, ' mg sodium')}`
    )
  );

  const servings = make('input');
  servings.type = 'number';
  servings.min = 1;
  servings.max = 999;
  servings.value = 1;
  servings.setAttribute('aria-label', `Servings of ${food.name}`);

  const button = make('button', 'Add', 'plain small');
  button.type = 'button';
  button.addEventListener('click', () => addFood(food, servings.value, button));

  item.append(text, servings, button);
  return item;
}

async function searchFoods(event) {
  event.preventDefault();
  const list = document.getElementById('foodResults');
  const searchButton = event.submitter;
  list.replaceChildren();
  showError('', 'foodMessage');
  searchButton.disabled = true;
  try {
    const text = document.getElementById('foodText').value;
    const foods = await api(`/api/foods?q=${encodeURIComponent(text)}`);
    if (foods.length === 0) {
      showError('No foods found. Try a simpler word.', 'foodMessage');
    }
    foods.forEach((food) => list.append(makeFoodResult(food)));
  } catch (error) {
    showError(error.message, 'foodMessage');
  }
  searchButton.disabled = false;
}

async function addGear(event) {
  event.preventDefault();
  const button = event.submitter;
  showError('', 'gearMessage');
  button.disabled = true;
  try {
    await api('/api/checklist', 'POST', {
      race_id: race.id,
      name: document.getElementById('gearName').value,
      quantity: document.getElementById('gearQuantity').value,
    });
    document.getElementById('gearForm').reset();
    await loadItems();
  } catch (error) {
    showError(error.message, 'gearMessage');
  }
  button.disabled = false;
}

async function start() {
  try {
    race = await setUpRacePicker();
    if (race) {
      await loadItems();
      document.getElementById('plan').hidden = false;
    }
  } catch (error) {
    showError(error.message);
  }
}

document.getElementById('foodForm').addEventListener('submit', searchFoods);
document.getElementById('gearForm').addEventListener('submit', addGear);
start();
