const ORDER_SHEET_ENDPOINT = 'https://sheetdb.io/api/v1/uk1qgq5w9423u';
const LOGGING_AVAILABILITY_ENDPOINT = `${ORDER_SHEET_ENDPOINT}?sheet=LoggingAvailability`;
const LOGGING_JOBS_ENDPOINT = `${ORDER_SHEET_ENDPOINT}?sheet=LoggingJobs`;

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

// The date is optional, so the button is always available.
function updateBookingSubmitState() {}

function flexibleOption(text) {
  const opt = document.createElement('option');
  opt.value = '';
  opt.textContent = text;
  opt.selected = true;
  return opt;
}

function getFieldByName(row, name) {
  const key = Object.keys(row).find(k => k.replace(/\s+/g, '').toLowerCase() === name.toLowerCase());
  return key ? row[key] : null;
}

async function populateBookingDates() {
  const select = document.getElementById('jobDate');
  select.innerHTML = '';
  select.appendChild(flexibleOption('Loading dates...'));
  updateBookingSubmitState();

  try {
    const res = await fetch(LOGGING_AVAILABILITY_ENDPOINT);
    if (!res.ok) throw new Error('Could not load logging availability');
    const rows = await res.json();

    const today = new Date();
    today.setHours(0,0,0,0);

    const dates = [...new Set(
      rows.map(r => normalizeDate(getFieldByName(r, 'date'))).filter(Boolean)
    )].filter(d => new Date(d + 'T00:00:00') >= today).sort();

    select.innerHTML = '';

    select.appendChild(flexibleOption(dates.length ? "No date yet, I'm flexible" : "No dates free right now, we'll arrange one with you"));
    dates.forEach(dateStr => {
      const opt = document.createElement('option');
      opt.value = dateStr;
      opt.textContent = formatDateLabel(dateStr);
      select.appendChild(opt);
    });
    updateBookingSubmitState();
  } catch (err) {
    console.error('Could not load logging availability:', err);
    select.innerHTML = '';
    select.appendChild(flexibleOption("No date yet, I'm flexible"));
    updateBookingSubmitState();
  }
}
populateBookingDates();
document.getElementById('jobDate').addEventListener('change', updateBookingSubmitState);

document.getElementById('bookingForm').addEventListener('submit', async function (e) {
  e.preventDefault();
  const statusEl = document.getElementById('bookingStatus');
  statusEl.style.color = 'var(--muted)';
  statusEl.textContent = 'Sending request...';

  const job = {
    Timestamp: new Date().toISOString(),
    Name: document.getElementById('jobName').value,
    Address: document.getElementById('jobAddress').value,
    Phone: document.getElementById('jobPhone').value,
    Email: document.getElementById('jobEmail').value,
    JobDescription: document.getElementById('jobDescription').value + (attachedQuote ? '\n\nRough quote: ' + attachedQuote : ''),
    PreferredDate: document.getElementById('jobDate').value || "Flexible"
  };

  try {
    const response = await fetch(LOGGING_JOBS_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: [job] })
    });
    if (!response.ok) throw new Error('Request failed');

    statusEl.style.color = '#3E7A3E';
    statusEl.textContent = 'Enquiry sent! We will get back to you with the details and a price.';
    document.getElementById('bookingForm').reset();
    attachedQuote = '';
    document.getElementById('quoteAttached').hidden = true;
    populateBookingDates();
  } catch (err) {
    statusEl.style.color = '#B23A2E';
    statusEl.textContent = 'Something went wrong. Please WhatsApp or email us instead.';
  }
});

// ---- Rough quote builder ----
// Day rates. People are £25 an hour over an 8-hour day.
// Machine day rates are not set yet: while a rate is null the machine shows
// "on request" and is left out of the total. Put a number in to include it.
const PERSON_DAY_RATE = 25 * 8;
const MACHINE_DAY_RATES = {
  splitter: { label: 'Log splitter', rate: null },
  digger: { label: 'Digger', rate: null },
  chipper: { label: 'Wood chipper', rate: null }
};

let attachedQuote = '';

function quoteValue(field) {
  return parseInt(document.querySelector(`.stepper[data-field="${field}"] .qty-input`).value, 10) || 0;
}

function buildQuote() {
  const days = Math.max(1, quoteValue('days'));
  const saws = Math.max(0, quoteValue('saws'));
  const crew = Math.max(0, quoteValue('crew'));
  const machines = [...document.querySelectorAll('#quoteMachines input:checked')].map(i => MACHINE_DAY_RATES[i.value]);
  const lines = [];
  const onRequest = [];
  let total = 0;
  const dayText = days === 1 ? '1 day' : `${days} days`;
  if (saws) { const c = saws * PERSON_DAY_RATE * days; total += c; lines.push([`${saws} chainsaw operator${saws > 1 ? 's' : ''}, ${dayText}`, '£' + c]); }
  if (crew) { const c = crew * PERSON_DAY_RATE * days; total += c; lines.push([`${crew} ground worker${crew > 1 ? 's' : ''}, ${dayText}`, '£' + c]); }
  machines.forEach(m => {
    if (m.rate === null) { onRequest.push(m.label.toLowerCase()); lines.push([`${m.label}, ${dayText}`, 'on request']); }
    else { const c = m.rate * days; total += c; lines.push([`${m.label}, ${dayText}`, '£' + c]); }
  });
  return { lines, total, onRequest };
}

function renderQuote() {
  const q = buildQuote();
  const ul = document.getElementById('quoteLines');
  ul.innerHTML = '';
  q.lines.forEach(([label, price]) => {
    const li = document.createElement('li');
    li.innerHTML = `<span>${label}</span><span>${price}</span>`;
    ul.appendChild(li);
  });
  document.getElementById('quoteTotal').textContent = '£' + q.total + (q.onRequest.length ? ' +' : '');
  document.getElementById('quoteNote').textContent = (q.onRequest.length
    ? `Plus the ${q.onRequest.join(' and ')}, priced on request. `
    : '') + 'Plus fuel and oil for machines.';
}

document.querySelectorAll('.quote-card .stepper').forEach(stepper => {
  const input = stepper.querySelector('.qty-input');
  stepper.querySelectorAll('.step').forEach(btn => btn.addEventListener('click', () => {
    const v = (parseInt(input.value, 10) || 0) + Number(btn.dataset.step);
    input.value = Math.min(Number(input.max), Math.max(Number(input.min), v));
    renderQuote();
  }));
  input.addEventListener('input', renderQuote);
});
document.getElementById('quoteMachines').addEventListener('change', renderQuote);
document.getElementById('useQuote').addEventListener('click', () => {
  const q = buildQuote();
  attachedQuote = q.lines.map(l => l.join(': ')).join('; ') + ` (rough total £${q.total}${q.onRequest.length ? ' plus machines on request' : ''})`;
  const box = document.getElementById('quoteAttached');
  box.textContent = 'Your rough quote will be sent with this enquiry: ' + attachedQuote;
  box.hidden = false;
});
renderQuote();
