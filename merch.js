// Merch order: collects the picked items and sends them by email (Formspree).
// Later this can post to its own Google Sheet instead.
function merchItems() {
  return [...document.querySelectorAll('.merch-item')].map(el => {
    const qty = parseInt(el.querySelector('.qty-input').value, 10) || 0;
    const size = el.querySelector('[data-size]');
    return { name: el.dataset.name, qty, size: size ? size.value : '' };
  }).filter(i => i.qty > 0);
}

function renderMerch() {
  const items = merchItems();
  const ul = document.getElementById('merchLines');
  ul.innerHTML = '';
  if (!items.length) {
    ul.innerHTML = '<li><span>Nothing picked yet</span></li>';
  }
  items.forEach(i => {
    const li = document.createElement('li');
    li.innerHTML = `<span>${i.qty} × ${i.name}${i.size ? ', size ' + i.size : ''}</span>`;
    ul.appendChild(li);
  });
  document.getElementById('merchOrder').value = items.map(i => `${i.qty} x ${i.name}${i.size ? ' (' + i.size + ')' : ''}`).join(', ');
  document.getElementById('merchSubmit').disabled = !items.length;
}

document.querySelectorAll('.merch-item').forEach(el => {
  const input = el.querySelector('.qty-input');
  el.querySelectorAll('.step').forEach(btn => btn.addEventListener('click', () => {
    input.value = Math.min(20, Math.max(0, (parseInt(input.value, 10) || 0) + Number(btn.dataset.step)));
    renderMerch();
  }));
  el.addEventListener('input', renderMerch);
  el.addEventListener('change', renderMerch);
});

document.getElementById('merchForm').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target;
  const statusEl = document.getElementById('merchStatus');
  statusEl.style.color = 'var(--muted)';
  statusEl.textContent = 'Sending...';
  try {
    const res = await fetch(form.action, { method: 'POST', headers: { 'Accept': 'application/json' }, body: new FormData(form) });
    if (!res.ok) throw new Error('Request failed');
    statusEl.style.color = '#3E7A3E';
    statusEl.textContent = "Order sent! We'll get back to you with prices and how to pay.";
    form.reset();
    document.querySelectorAll('.merch-item .qty-input').forEach(i => { i.value = 0; });
    renderMerch();
  } catch (err) {
    statusEl.style.color = '#B23A2E';
    statusEl.textContent = 'Something went wrong. Please WhatsApp or email us instead.';
  }
});
renderMerch();
