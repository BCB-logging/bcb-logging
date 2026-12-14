const MAX_DELIVERIES_PER_DAY = 5;

// Prices per ton bag or cubic metre. Stacking is a flat extra per unit.
const SIZES = {
  'Ton Bag': { label: 'Ton bag', note: 'about 0.6m³', price: 85 },
  'Cubic Metre': { label: 'Cubic metre', note: 'loose measure', price: 135 }
};
const STACKING_FEE = 20;

// Delivery area: about 25 minutes' drive from the yard (SP5 1NU).
const BASE = { lat: 51.055055, lng: -1.616223 };
const MAX_DRIVE_MINUTES = 25;

let itemCount = 0;
let postcodeOk = false;     // true once the postcode is checked and in range
let checkedPostcode = '';

function itemPrice(item) {
  return SIZES[item.size].price + (item.stacked ? STACKING_FEE : 0);
}

function itemName(item) {
  return `${item.size} - ${item.stacked ? 'Stacked' : 'Loose'}`;
}

function readItems() {
  return [...document.querySelectorAll('.order-item')].map(el => ({
    size: el.querySelector('input[data-role="size"]:checked').value,
    stacked: el.querySelector('input[data-role="stack"]:checked').value === 'Stacked',
    qty: Math.max(1, parseInt(el.querySelector('.qty-input').value, 10) || 1)
  }));
}

function addItem() {
  itemCount += 1;
  const id = itemCount;
  const el = document.createElement('div');
  el.className = 'order-item';
  el.innerHTML = `
    <div class="item-head">
      <span class="item-title">Item <span class="item-num"></span></span>
      <button type="button" class="item-remove" aria-label="Remove this item">Remove</button>
    </div>
    <div class="choice-group" role="radiogroup" aria-label="Size">
      ${Object.entries(SIZES).map(([key, s], i) => `
        <label class="choice">
          <input type="radio" name="size${id}" value="${key}" data-role="size" ${i === 0 ? 'checked' : ''}>
          <span><strong>${s.label}</strong><small>${s.note}</small><b class="choice-price">£${s.price}</b></span>
        </label>`).join('')}
    </div>
    <div class="choice-group" role="radiogroup" aria-label="Loose or stacked">
      <label class="choice">
        <input type="radio" name="stack${id}" value="Loose" data-role="stack" checked>
        <span><strong>Loose</strong><small>tipped on your drive</small></span>
      </label>
      <label class="choice">
        <input type="radio" name="stack${id}" value="Stacked" data-role="stack">
        <span><strong>Stacked</strong><small>+£${STACKING_FEE} each</small></span>
      </label>
    </div>
    <div class="qty-row">
      <span>How many?</span>
      <div class="stepper">
        <button type="button" class="step" data-step="-1" aria-label="One fewer">−</button>
        <input type="number" class="qty-input" min="1" max="20" value="1" aria-label="Quantity" inputmode="numeric">
        <button type="button" class="step" data-step="1" aria-label="One more">+</button>
      </div>
    </div>`;
  el.querySelector('.item-remove').addEventListener('click', () => { el.remove(); refreshItems(); });
  el.querySelectorAll('.step').forEach(btn => btn.addEventListener('click', () => {
    const input = el.querySelector('.qty-input');
    input.value = Math.min(20, Math.max(1, (parseInt(input.value, 10) || 1) + Number(btn.dataset.step)));
    updateTotal();
  }));
  el.addEventListener('change', updateTotal);
  el.addEventListener('input', updateTotal);
  document.getElementById('orderItems').appendChild(el);
  refreshItems();
}

function refreshItems() {
  const items = document.querySelectorAll('.order-item');
  items.forEach((el, i) => {
    el.querySelector('.item-num').textContent = i + 1;
    el.querySelector('.item-remove').hidden = items.length === 1;
    el.querySelector('.item-head').hidden = items.length === 1;
  });
  updateTotal();
}

function updateTotal() {
  const items = readItems();
  const lines = document.getElementById('orderLines');
  lines.innerHTML = '';
  let total = 0;
  items.forEach(item => {
    const lineTotal = itemPrice(item) * item.qty;
    total += lineTotal;
    const li = document.createElement('li');
    li.innerHTML = `<span>${item.qty} × ${SIZES[item.size].label.toLowerCase()}, ${item.stacked ? 'stacked' : 'loose'}</span><span>£${lineTotal}</span>`;
    lines.appendChild(li);
  });
  document.getElementById('orderTotal').textContent = '£' + total;
}

function updateSubmitState() {
  document.getElementById('orderSubmit').disabled = !document.getElementById('deliveryDate').value || !postcodeOk;
}

function normalisePostcode(value) {
  const pc = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return pc.length > 3 ? pc.slice(0, -3) + ' ' + pc.slice(-3) : pc;
}

function setPostcodeStatus(text, kind) {
  const el = document.getElementById('postcodeStatus');
  el.textContent = text;
  el.className = 'postcode-status' + (kind ? ' is-' + kind : '');
}

// Straight-line distance in km, used only if the drive-time service is down.
function crowKm(a, b) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

async function checkPostcode() {
  const input = document.getElementById('custPostcode');
  const pc = normalisePostcode(input.value);
  if (!pc) { postcodeOk = false; setPostcodeStatus('', ''); updateSubmitState(); return; }
  if (pc === checkedPostcode) return;
  input.value = pc;
  checkedPostcode = pc;
  postcodeOk = false;
  updateSubmitState();
  setPostcodeStatus('Checking your postcode...', '');

  let place;
  try {
    const res = await fetch('https://api.postcodes.io/postcodes/' + encodeURIComponent(pc));
    const data = await res.json();
    if (!data.result) {
      setPostcodeStatus("We couldn't find that postcode. Please check it and try again.", 'bad');
      checkedPostcode = '';
      return;
    }
    place = { lat: data.result.latitude, lng: data.result.longitude };
  } catch (err) {
    // Lookup service down: let the order through and we'll check by hand.
    postcodeOk = true;
    setPostcodeStatus("We couldn't check your postcode right now. You can still order and we'll confirm we can reach you.", '');
    updateSubmitState();
    return;
  }

  let minutes = null;
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${BASE.lng},${BASE.lat};${place.lng},${place.lat}?overview=false`;
    const route = await fetch(url).then(r => r.json());
    if (route.code === 'Ok') minutes = Math.round(route.routes[0].duration / 60);
  } catch (err) { /* fall back below */ }

  const inRange = minutes !== null ? minutes <= MAX_DRIVE_MINUTES : crowKm(BASE, place) <= 20;
  if (pc !== checkedPostcode) return; // user changed it meanwhile
  if (inRange) {
    postcodeOk = true;
    setPostcodeStatus('Good news, we deliver to ' + pc + '.', 'good');
  } else {
    postcodeOk = false;
    setPostcodeStatus("Sorry, " + pc + " is outside our delivery area (about 25 minutes' drive from us). Message us on WhatsApp and we'll see what we can do.", 'bad');
  }
  updateSubmitState();
}

const SHEETDB_BASE = 'https://sheetdb.io/api/v1/uk1qgq5w9423u';
const FIREWOOD_ORDERS_ENDPOINT = `${SHEETDB_BASE}?sheet=FirewoodDelivery`;
const FIREWOOD_AVAILABILITY_ENDPOINT = `${SHEETDB_BASE}?sheet=FirewoodAvailability`;

function formatDateLabel(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function normalizeDate(value) {
  if (value === null || value === undefined || value === '') return null;
  const str = String(value).trim();

  let m = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`;

  m = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;

  if (/^\d{4,6}(\.\d+)?$/.test(str)) {
    const serial = parseFloat(str);
    const epoch = new Date(Date.UTC(1899, 11, 30));
    const d = new Date(epoch.getTime() + serial * 86400000);
    if (!isNaN(d)) {
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`;
    }
  }

  const d = new Date(str);
  if (!isNaN(d)) {
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }
  return null;
}

function getDeliveryDateField(row) {
  const key = Object.keys(row).find(k => k.replace(/\s+/g, '').toLowerCase() === 'deliverydate');
  return key ? row[key] : null;
}

function getFieldByName(row, name) {
  const key = Object.keys(row).find(k => k.replace(/\s+/g, '').toLowerCase() === name.toLowerCase());
  return key ? row[key] : null;
}

// Reads your list of available delivery dates from the FirewoodAvailability
// tab in your Google Sheet — add or remove dates there any time, no code
// changes needed. Fails safe: returns an empty list if the sheet can't be read.
async function getAvailableDates() {
  try {
    const res = await fetch(FIREWOOD_AVAILABILITY_ENDPOINT);
    if (!res.ok) throw new Error('Could not load firewood availability');
    const rows = await res.json();
    const dates = rows.map(r => normalizeDate(getFieldByName(r, 'date'))).filter(Boolean);
    return [...new Set(dates)].sort();
  } catch (err) {
    console.error('Could not load firewood availability:', err);
    return [];
  }
}

async function getDateCounts() {
  const counts = {};
  try {
    const res = await fetch(FIREWOOD_ORDERS_ENDPOINT);
    if (!res.ok) throw new Error('Could not load existing orders');
    const rows = await res.json();
    rows.forEach(row => {
      const d = normalizeDate(getDeliveryDateField(row));
      if (!d) return;
      counts[d] = (counts[d] || 0) + 1;
    });
  } catch (err) {
    console.error('Could not fetch existing order counts:', err);
  }
  console.log('Delivery date counts:', counts);
  return counts;
}

async function populateDates() {
  const select = document.getElementById('deliveryDate');
  select.innerHTML = '<option value="" disabled selected>Loading available dates...</option>';
  updateSubmitState();

  const today = new Date();
  today.setHours(0,0,0,0);

  const [sheetDates, counts] = await Promise.all([getAvailableDates(), getDateCounts()]);
  const futureDates = sheetDates.filter(d => new Date(d + 'T00:00:00') >= today);

  const openDates = futureDates.filter(d => (counts[d] || 0) < MAX_DELIVERIES_PER_DAY);

  select.innerHTML = '';

  if (openDates.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'No dates free at the moment, please message us';
    opt.disabled = true;
    opt.selected = true;
    select.appendChild(opt);
    updateSubmitState();
    return;
  }
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'Choose a delivery date';
  placeholder.disabled = true;
  placeholder.selected = true;
  select.appendChild(placeholder);
  openDates.forEach(dateStr => {
    const opt = document.createElement('option');
    opt.value = dateStr;
    const remaining = MAX_DELIVERIES_PER_DAY - (counts[dateStr] || 0);
    const slotNote = remaining <= 2 ? ` (${remaining} slot${remaining === 1 ? '' : 's'} left)` : '';
    opt.textContent = formatDateLabel(dateStr) + slotNote;
    select.appendChild(opt);
  });
  updateSubmitState();
}
populateDates();
addItem();
document.getElementById('addItem').addEventListener('click', addItem);
document.getElementById('deliveryDate').addEventListener('change', updateSubmitState);
document.getElementById('checkPostcode').addEventListener('click', checkPostcode);
document.getElementById('custPostcode').addEventListener('blur', checkPostcode);
document.getElementById('custPostcode').addEventListener('input', () => {
  if (normalisePostcode(document.getElementById('custPostcode').value) !== checkedPostcode) {
    postcodeOk = false;
    setPostcodeStatus('', '');
    updateSubmitState();
  }
});
document.getElementById('custPostcode').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); checkPostcode(); }
});

document.getElementById('orderForm').addEventListener('submit', async function (e) {
  e.preventDefault();
  const statusEl = document.getElementById('orderStatus');
  const chosenDate = document.getElementById('deliveryDate').value;
  if (!chosenDate) {
    statusEl.style.color = '#B23A2E';
    statusEl.textContent = 'Please choose a delivery date first.';
    return;
  }
  if (!postcodeOk) {
    statusEl.style.color = '#B23A2E';
    statusEl.textContent = 'Please check your postcode first.';
    return;
  }

  statusEl.style.color = 'var(--muted)';
  statusEl.textContent = 'Checking availability...';

  const counts = await getDateCounts();
  if ((counts[chosenDate] || 0) >= MAX_DELIVERIES_PER_DAY) {
    statusEl.style.color = '#B23A2E';
    statusEl.textContent = 'Sorry, that date just filled up. Please pick another date.';
    await populateDates();
    return;
  }

  const items = readItems();
  const order = {
    Timestamp: new Date().toISOString(),
    Name: document.getElementById('custName').value,
    Address: document.getElementById('custAddress').value + ', ' + checkedPostcode,
    Phone: document.getElementById('custPhone').value,
    Email: document.getElementById('custEmail').value,
    OrderType: items.map(i => `${itemName(i)} x${i.qty}`).join(', '),
    Quantity: items.reduce((n, i) => n + i.qty, 0),
    DeliveryDate: chosenDate
  };

  statusEl.textContent = 'Sending order...';

  try {
    const response = await fetch(FIREWOOD_ORDERS_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: [order] })
    });
    if (!response.ok) throw new Error('Request failed');

    statusEl.style.color = '#3E7A3E';
    statusEl.textContent = "Thanks, your order has been sent! We'll email you once it has gone through.";
    document.getElementById('orderForm').reset();
    document.getElementById('orderItems').innerHTML = '';
    addItem();
    postcodeOk = false;
    checkedPostcode = '';
    setPostcodeStatus('', '');
    populateDates();
  } catch (err) {
    statusEl.style.color = '#B23A2E';
    statusEl.textContent = 'Something went wrong sending your order. Please WhatsApp or email us instead.';
  }
});
