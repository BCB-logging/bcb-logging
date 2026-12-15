const MAX_DELIVERIES_PER_DAY = 5;

// Prices per ton bag or cubic metre. Stacking is a flat extra per unit.
const SIZES = {
  'Ton Bag': {
    label: 'Ton bag', note: 'about 0.6m³', price: 85,
    img: 'images/ton-bag.jpg',
    tip: 'A bulk bag holding about 0.6m³ of split, seasoned hardwood. Handy if you have less room to store logs.'
  },
  'Cubic Metre': {
    label: 'Cubic metre', note: 'loose measure', price: 135,
    img: 'https://images.unsplash.com/photo-1608407603352-00fb71c36ac3?w=500&q=70&auto=format&fit=crop',
    tip: 'A full cubic metre of split hardwood, measured loose. That is about one and two-thirds ton bags.'
  }
};
const STACKING_FEE = 20;
const STACK_OPTIONS = {
  Loose: {
    label: 'Loose', note: 'tipped on your drive',
    img: 'https://images.pexels.com/photos/6835323/pexels-photo-6835323.jpeg?auto=compress&w=500&h=320&fit=crop',
    tip: 'We tip the logs on your drive, as close to where you want them as we can get.'
  },
  Stacked: {
    label: 'Stacked', note: `+£${STACKING_FEE} each`,
    img: 'https://images.unsplash.com/photo-1662832517645-9262764e2f5e?w=500&q=70&auto=format&fit=crop',
    tip: 'We stack the logs neatly for you, up to 10 metres from where we drop off.'
  }
};

// Volume discount on the logs, by the total number of ton bags and cubic metres.
// Highest matching tier wins. Set to [] to switch discounts off.
const VOLUME_DISCOUNTS = [
  { minUnits: 3, percent: 5 },
  { minUnits: 5, percent: 10 }
];

// Extras added to a delivery. Prices are typical online prices plus 50%
// (Dec 2026). price: null shows "price confirmed by email" and leaves it out of the total.
const EXTRAS = {
  Kindling: {
    label: 'Kindling', unit: 'bag (about 3kg)', price: 7,
    img: 'https://images.pexels.com/photos/5582212/pexels-photo-5582212.jpeg?auto=compress&w=200&h=200&fit=crop',
    tip: 'Dry, thin-split kindling to get your fire going first time.'
  },
  Firelighters: {
    label: 'Firelighters', unit: 'box of 30', price: 6,
    img: 'https://images.pexels.com/photos/6666137/pexels-photo-6666137.jpeg?auto=compress&w=200&h=200&fit=crop',
    tip: 'Firelighters for a quick, easy start in a wood burner or open fire.'
  }
};

// Delivery area: about 35 minutes' drive from the yard (SP5 1NU).
const BASE = { lat: 51.055055, lng: -1.616223 };
const MAX_DRIVE_MINUTES = 35;
// Outside the free area we charge per mile, each way, for the road miles
// beyond FREE_MILES. Rate confirmed by George 2026-12-15.
const PER_MILE_EACH_WAY = 1;     // £ per extra mile, charged there and back
const FREE_MILES = 21;           // roughly 35 minutes' drive
const MAX_ONE_WAY_MILES = 60;    // further than this: message us
const FULL_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}$/;

let itemCount = 0;
let postcodeState = 'unknown';   // unknown | checking | ok | bad
let checkedPostcode = '';
let postcodePlace = null;        // { lat, lng, town }
let deliveryExtra = null;        // { miles, charge } when outside the free area
let postcodeCheck = null;        // the running check, so submit can wait for it

function tipButton(text) {
  return `<button type="button" class="tip" aria-label="More info" data-tip="${text}">i</button>`;
}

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

function readExtras() {
  return [...document.querySelectorAll('.extra')].map(el => ({
    key: el.dataset.key,
    qty: Math.max(0, parseInt(el.querySelector('.qty-input').value, 10) || 0)
  })).filter(x => x.qty > 0);
}

function choiceCard(name, value, opt, checked, role) {
  return `
    <label class="choice choice-photo">
      <input type="radio" name="${name}" value="${value}" data-role="${role}" ${checked ? 'checked' : ''}>
      <span>
        <img src="${opt.img}" alt="" loading="lazy">
        <strong>${opt.label} ${tipButton(opt.tip)}</strong>
        <small>${opt.note}</small>
        ${opt.price ? `<b class="choice-price">£${opt.price}</b>` : ''}
      </span>
    </label>`;
}

function stepper(min, max, value, label) {
  return `
    <div class="stepper">
      <button type="button" class="step" data-step="-1" aria-label="One fewer">−</button>
      <input type="number" class="qty-input" min="${min}" max="${max}" value="${value}" aria-label="${label}" inputmode="numeric">
      <button type="button" class="step" data-step="1" aria-label="One more">+</button>
    </div>`;
}

function wireStepper(el, onChange) {
  const input = el.querySelector('.qty-input');
  el.querySelectorAll('.step').forEach(btn => btn.addEventListener('click', () => {
    const v = (parseInt(input.value, 10) || 0) + Number(btn.dataset.step);
    input.value = Math.min(Number(input.max), Math.max(Number(input.min), v));
    onChange();
  }));
}

// New items start as a stacked cubic metre (George, 2026-12-15).
const DEFAULT_SIZE = Object.keys(SIZES).find(k => /cubic/i.test(k)) || Object.keys(SIZES)[0];
const DEFAULT_STACK = Object.keys(STACK_OPTIONS).find(k => /stack/i.test(k)) || Object.keys(STACK_OPTIONS)[0];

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
      ${Object.entries(SIZES).map(([key, s], i) => choiceCard('size' + id, key, s, key === DEFAULT_SIZE, 'size')).join('')}
    </div>
    <div class="choice-group" role="radiogroup" aria-label="Loose or stacked">
      ${Object.entries(STACK_OPTIONS).map(([key, s], i) => choiceCard('stack' + id, key, s, key === DEFAULT_STACK, 'stack')).join('')}
    </div>
    <div class="qty-row">
      <span>How many?</span>
      ${stepper(1, 20, 1, 'Quantity')}
    </div>`;
  el.querySelector('.item-remove').addEventListener('click', () => { el.remove(); refreshItems(); });
  wireStepper(el, updateTotal);
  el.addEventListener('change', updateTotal);
  el.addEventListener('input', updateTotal);
  document.getElementById('orderItems').appendChild(el);
  refreshItems();
}

function renderExtras() {
  const box = document.getElementById('orderExtras');
  box.innerHTML = Object.entries(EXTRAS).map(([key, x]) => `
    <div class="extra" data-key="${key}">
      <img src="${x.img}" alt="" loading="lazy">
      <div class="extra-text">
        <strong>${x.label} ${tipButton(x.tip)}</strong>
        <small>${x.price ? `£${x.price} a ${x.unit}` : `Per ${x.unit}, price confirmed by email`}</small>
      </div>
      ${stepper(0, 20, 0, x.label)}
    </div>`).join('');
  box.querySelectorAll('.extra').forEach(el => {
    wireStepper(el, updateTotal);
    el.addEventListener('input', updateTotal);
  });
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

function discountFor(units) {
  return VOLUME_DISCOUNTS.filter(t => units >= t.minUnits).sort((a, b) => b.percent - a.percent)[0] || null;
}

function calcOrder() {
  const items = readItems();
  const extras = readExtras();
  const lines = [];
  let logs = 0;
  items.forEach(item => {
    const lineTotal = itemPrice(item) * item.qty;
    logs += lineTotal;
    lines.push([`${item.qty} × ${SIZES[item.size].label.toLowerCase()}, ${item.stacked ? 'stacked' : 'loose'}`, '£' + lineTotal]);
  });
  const units = items.reduce((n, i) => n + i.qty, 0);
  const tier = discountFor(units);
  const discount = tier ? Math.round(logs * tier.percent / 100) : 0;
  if (deliveryExtra) lines.push([`Delivery (${deliveryExtra.miles} extra miles each way)`, '£' + deliveryExtra.charge]);
  if (discount) lines.push([`Volume discount (${tier.percent}% off ${tier.minUnits}+)`, '−£' + discount, 'saving']);
  let extrasTotal = 0;
  extras.forEach(x => {
    const def = EXTRAS[x.key];
    if (def.price) { extrasTotal += def.price * x.qty; lines.push([`${x.qty} × ${def.label.toLowerCase()}`, '£' + def.price * x.qty]); }
    else lines.push([`${x.qty} × ${def.label.toLowerCase()}`, 'TBC']);
  });
  // Nudge towards the next discount tier.
  const next = VOLUME_DISCOUNTS.filter(t => t.minUnits > units).sort((a, b) => a.minUnits - b.minUnits)[0];
  const nudge = next ? `Add ${next.minUnits - units} more and save ${next.percent}% on your logs.` : '';
  return { items, extras, lines, units, discount, tier, total: logs - discount + extrasTotal + (deliveryExtra ? deliveryExtra.charge : 0), nudge };
}

function updateTotal() {
  const o = calcOrder();
  const ul = document.getElementById('orderLines');
  ul.innerHTML = '';
  o.lines.forEach(([label, price, cls]) => {
    const li = document.createElement('li');
    if (cls) li.className = cls;
    li.innerHTML = `<span>${label}</span><span>${price}</span>`;
    ul.appendChild(li);
  });
  document.getElementById('orderTotal').textContent = '£' + o.total;
  document.querySelectorAll('[data-total]').forEach(el => { el.textContent = '£' + o.total; });
  document.getElementById('discountNudge').textContent = o.nudge;
  document.getElementById('discountNudge').hidden = !o.nudge;
}

function updateSubmitState() {
  document.getElementById('orderSubmit').disabled = !document.getElementById('deliveryDate').value || postcodeState === 'bad';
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

function checkPostcode() {
  const input = document.getElementById('custPostcode');
  const pc = normalisePostcode(input.value);
  if (!pc) { postcodeState = 'unknown'; checkedPostcode = ''; deliveryExtra = null; updateTotal(); setPostcodeStatus('', ''); updateSubmitState(); return Promise.resolve(); }
  if (pc === checkedPostcode && postcodeCheck) return postcodeCheck;
  input.value = pc;
  checkedPostcode = pc;
  postcodeCheck = runPostcodeCheck(pc);
  return postcodeCheck;
}

async function runPostcodeCheck(pc) {
  postcodeState = 'checking';
  postcodePlace = null;
  deliveryExtra = null;
  updateTotal();
  updateSubmitState();
  setPostcodeStatus('Checking your postcode...', '');

  let place;
  try {
    const res = await fetch('https://api.postcodes.io/postcodes/' + encodeURIComponent(pc));
    const data = await res.json();
    if (pc !== checkedPostcode) return;
    if (!data.result) {
      postcodeState = 'bad';
      setPostcodeStatus("We couldn't find that postcode. Please check it and try again.", 'bad');
      updateSubmitState();
      return;
    }
    const r = data.result;
    place = { lat: r.latitude, lng: r.longitude, town: r.parish && !/unparished/i.test(r.parish) ? r.parish : (r.admin_ward || r.admin_district || '') };
  } catch (err) {
    // Lookup service down: let the order through and we'll check by hand.
    if (pc !== checkedPostcode) return;
    postcodeState = 'ok';
    setPostcodeStatus("We couldn't check your postcode right now. You can still order and we'll confirm we can reach you.", '');
    updateSubmitState();
    return;
  }

  let minutes = null;
  let miles = null;
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${BASE.lng},${BASE.lat};${place.lng},${place.lat}?overview=false`;
    const route = await fetch(url).then(r => r.json());
    if (route.code === 'Ok') {
      minutes = Math.round(route.routes[0].duration / 60);
      miles = route.routes[0].distance / 1609.344;
    }
  } catch (err) { /* fall back below */ }

  if (pc !== checkedPostcode) return; // changed while we were checking
  const inRange = minutes !== null ? minutes <= MAX_DRIVE_MINUTES : crowKm(BASE, place) <= 28;
  // Road miles, or a rough estimate from the straight line if routing is down.
  if (miles === null) miles = crowKm(BASE, place) * 1.3 / 1.609344;
  postcodePlace = place;
  const where = pc + (place.town ? ' (' + place.town + ')' : '');
  if (inRange) {
    postcodeState = 'ok';
    setPostcodeStatus(`Good news, delivery to ${where} is free.`, 'good');
  } else if (miles <= MAX_ONE_WAY_MILES) {
    const extraMiles = Math.max(1, Math.ceil(miles - FREE_MILES));
    deliveryExtra = { miles: extraMiles, charge: Math.round(extraMiles * 2 * PER_MILE_EACH_WAY) };
    postcodeState = 'ok';
    setPostcodeStatus(`We can deliver to ${where}. It's outside our free area, so there's a delivery charge of £${deliveryExtra.charge} (${extraMiles} extra miles each way at £${PER_MILE_EACH_WAY} a mile). It's added to your total.`, 'warn');
  } else {
    postcodeState = 'bad';
    setPostcodeStatus("Sorry, " + pc + " is too far for us to deliver online. Message us on WhatsApp and we'll see what we can do.", 'bad');
  }
  updateTotal();
  updateSubmitState();
}

// ---- Address finder (OpenStreetMap search via Photon) ----
// Suggests streets near the customer's postcode (or near us if no postcode yet).
// A house number typed at the start is kept.
let addressTimer = null;
let addressAbort = null;

function closeSuggestions() {
  const list = document.getElementById('addressSuggestions');
  list.hidden = true;
  list.innerHTML = '';
  document.getElementById('custAddress').setAttribute('aria-expanded', 'false');
}

async function findAddresses() {
  const input = document.getElementById('custAddress');
  const q = input.value.trim();
  const words = q.replace(/^\d+[a-z]?\s*,?\s*/i, '');
  if (words.length < 3) { closeSuggestions(); return; }
  const near = postcodePlace || BASE;
  if (addressAbort) addressAbort.abort();
  addressAbort = new AbortController();
  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${near.lat}&lon=${near.lng}&limit=6&lang=en&bbox=-2.3,50.7,-1.0,51.4`;
    const data = await fetch(url, { signal: addressAbort.signal }).then(r => r.json());
    const seen = new Set();
    const results = data.features.map(f => f.properties).filter(p => p.countrycode === 'GB').map(p => {
      const street = p.street || (p.type === 'street' ? p.name : '');
      const number = p.housenumber || '';
      const place = p.city || p.district || p.county || '';
      const line = [number, street].filter(Boolean).join(' ') || p.name;
      return { line, place, text: [line, place].filter(Boolean).join(', ') };
    }).filter(r => r.line && !seen.has(r.text) && seen.add(r.text)).slice(0, 5);
    const list = document.getElementById('addressSuggestions');
    if (!results.length) { closeSuggestions(); return; }
    const typedNumber = (q.match(/^(\d+[a-z]?)\b/i) || [])[1];
    list.innerHTML = '';
    results.forEach(r => {
      const value = typedNumber && !/^\d/.test(r.line) ? `${typedNumber} ${r.text}` : r.text;
      const li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.tabIndex = -1;
      li.textContent = value;
      li.addEventListener('mousedown', e => { e.preventDefault(); input.value = value; closeSuggestions(); });
      li.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); input.value = value; closeSuggestions(); input.focus(); } });
      list.appendChild(li);
    });
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  } catch (err) {
    if (err.name !== 'AbortError') closeSuggestions();
  }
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
renderExtras();
updateTotal();
document.getElementById('addItem').addEventListener('click', addItem);
document.getElementById('deliveryDate').addEventListener('change', updateSubmitState);
document.getElementById('checkPostcode').addEventListener('click', checkPostcode);

const postcodeInput = document.getElementById('custPostcode');
let postcodeTimer = null;
postcodeInput.addEventListener('blur', checkPostcode);
// Browser autofill fills the box without a blur, so check as soon as the
// box holds a full postcode, whether it was typed, pasted or autofilled.
['input', 'change'].forEach(evt => postcodeInput.addEventListener(evt, () => {
  const pc = normalisePostcode(postcodeInput.value);
  if (pc !== checkedPostcode) {
    postcodeState = 'unknown';
    postcodeCheck = null;
    deliveryExtra = null;
    setPostcodeStatus('', '');
    updateTotal();
    updateSubmitState();
  }
  clearTimeout(postcodeTimer);
  if (FULL_POSTCODE.test(pc) && pc !== checkedPostcode) postcodeTimer = setTimeout(checkPostcode, 400);
}));
postcodeInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); checkPostcode(); }
});
// Autofill can fill the form before our listeners run; check what's there.
window.addEventListener('load', () => setTimeout(() => {
  if (FULL_POSTCODE.test(normalisePostcode(postcodeInput.value))) checkPostcode();
}, 500));

const addressInput = document.getElementById('custAddress');
addressInput.addEventListener('input', e => {
  // Autofill sets the whole address at once; don't pop suggestions over it.
  if (e.inputType === undefined || e.inputType === 'insertReplacementText') { closeSuggestions(); return; }
  clearTimeout(addressTimer);
  addressTimer = setTimeout(findAddresses, 300);
});
addressInput.addEventListener('blur', () => setTimeout(closeSuggestions, 150));
addressInput.addEventListener('keydown', e => {
  const list = document.getElementById('addressSuggestions');
  if (e.key === 'ArrowDown' && !list.hidden) { e.preventDefault(); list.firstElementChild.focus(); }
  if (e.key === 'Escape') closeSuggestions();
});
document.getElementById('addressSuggestions').addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' && e.target.nextElementSibling) { e.preventDefault(); e.target.nextElementSibling.focus(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); (e.target.previousElementSibling || addressInput).focus(); }
  if (e.key === 'Escape') { closeSuggestions(); addressInput.focus(); }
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
  if (postcodeState !== 'ok') {
    statusEl.style.color = 'var(--muted)';
    statusEl.textContent = 'Checking your postcode...';
    await checkPostcode();
    if (postcodeState !== 'ok') {
      statusEl.style.color = '#B23A2E';
      statusEl.textContent = postcodeState === 'bad' ? 'Sorry, we can\'t deliver to that postcode.' : 'Please enter your postcode.';
      return;
    }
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

  const o = calcOrder();
  const order = {
    Timestamp: new Date().toISOString(),
    Name: document.getElementById('custName').value,
    Address: document.getElementById('custAddress').value + ', ' + checkedPostcode,
    Phone: document.getElementById('custPhone').value,
    Email: document.getElementById('custEmail').value,
    OrderType: o.items.map(i => `${itemName(i)} x${i.qty}`).join(', '),
    Quantity: o.units,
    DeliveryDate: chosenDate,
    Extras: o.extras.map(x => `${EXTRAS[x.key].label} x${x.qty}`).join(', '),
    Discount: o.discount ? `-£${o.discount} (${o.tier.percent}%)` : '',
    'Estimated total': o.total,
    'Delivery charge': deliveryExtra ? `£${deliveryExtra.charge} (${deliveryExtra.miles} extra miles each way)` : 'Free'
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
    renderExtras();
    updateTotal();
    postcodeState = 'unknown';
    postcodeCheck = null;
    postcodePlace = null;
    deliveryExtra = null;
    checkedPostcode = '';
    setPostcodeStatus('', '');
    populateDates();
  } catch (err) {
    statusEl.style.color = '#B23A2E';
    statusEl.textContent = 'Something went wrong sending your order. Please WhatsApp or email us instead.';
  }
});

// ---- Info tips: one floating bubble, shown on hover (desktop) or tap (phones) ----
const tipBubble = document.createElement('div');
tipBubble.className = 'tip-bubble';
tipBubble.setAttribute('role', 'tooltip');
tipBubble.hidden = true;
document.body.appendChild(tipBubble);
let tipOwner = null;

function showTip(btn) {
  tipOwner = btn;
  tipBubble.textContent = btn.dataset.tip;
  tipBubble.hidden = false;
  const r = btn.getBoundingClientRect();
  const w = Math.min(260, window.innerWidth - 24);
  tipBubble.style.width = w + 'px';
  const left = Math.max(12, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 12));
  const h = tipBubble.offsetHeight;
  const above = r.top - h - 10;
  tipBubble.style.left = left + 'px';
  tipBubble.style.top = (above > 8 ? above : r.bottom + 10) + 'px';
}
function hideTip() { tipBubble.hidden = true; tipOwner = null; }

document.addEventListener('click', e => {
  const btn = e.target.closest('.tip');
  if (btn) {
    e.preventDefault();
    e.stopPropagation();
    if (tipOwner === btn) hideTip(); else showTip(btn);
  } else if (!tipBubble.hidden) hideTip();
}, true);
document.addEventListener('mouseover', e => {
  const btn = e.target.closest && e.target.closest('.tip');
  if (btn && matchMedia('(hover: hover)').matches) showTip(btn);
});
document.addEventListener('mouseout', e => {
  if (e.target.closest && e.target.closest('.tip') && matchMedia('(hover: hover)').matches) hideTip();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') hideTip(); });
window.addEventListener('scroll', hideTip, { passive: true });
