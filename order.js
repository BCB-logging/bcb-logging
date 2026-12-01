const MAX_DELIVERIES_PER_DAY = 5;

const PRICES = {
  'Ton Bag - Loose': 75,
  'Ton Bag - Stacked': 90,
  'Cubic Metre - Loose': 120,
  'Cubic Metre - Stacked': 140
};

function updateTotal() {
  const typeSelect = document.getElementById('woodType');
  const qty = Math.max(1, parseInt(document.getElementById('quantity').value, 10) || 1);
  const price = PRICES[typeSelect.value] || 0;
  const label = typeSelect.options[typeSelect.selectedIndex].textContent.replace(/\s*\(.*\)\s*$/, '');
  document.getElementById('orderTotal').textContent = '£' + (price * qty);
  document.getElementById('orderTotalDetail').textContent = `${qty} × ${label} at £${price} each`;
}

function updateSubmitState() {
  document.getElementById('orderSubmit').disabled = !document.getElementById('deliveryDate').value;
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
    opt.textContent = 'No dates currently available — please call us';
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
updateTotal();
document.getElementById('woodType').addEventListener('change', updateTotal);
document.getElementById('quantity').addEventListener('input', updateTotal);
document.getElementById('deliveryDate').addEventListener('change', updateSubmitState);

document.getElementById('orderForm').addEventListener('submit', async function (e) {
  e.preventDefault();
  const statusEl = document.getElementById('orderStatus');
  const chosenDate = document.getElementById('deliveryDate').value;
  if (!chosenDate) {
    statusEl.style.color = '#B23A2E';
    statusEl.textContent = 'Please choose a delivery date first.';
    return;
  }

  statusEl.style.color = 'var(--ink-soft)';
  statusEl.textContent = 'Checking availability...';

  const counts = await getDateCounts();
  if ((counts[chosenDate] || 0) >= MAX_DELIVERIES_PER_DAY) {
    statusEl.style.color = '#B23A2E';
    statusEl.textContent = 'Sorry, that date just filled up. Please pick another date.';
    await populateDates();
    return;
  }

  const order = {
    Timestamp: new Date().toISOString(),
    Name: document.getElementById('custName').value,
    Address: document.getElementById('custAddress').value,
    Phone: document.getElementById('custPhone').value,
    Email: document.getElementById('custEmail').value,
    OrderType: document.getElementById('woodType').value,
    Quantity: document.getElementById('quantity').value,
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
    updateTotal();
    populateDates();
  } catch (err) {
    statusEl.style.color = '#B23A2E';
    statusEl.textContent = 'Something went wrong sending your order — please call or WhatsApp us instead.';
  }
});
