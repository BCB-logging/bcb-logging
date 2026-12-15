// Home page photo carousel: swipe on phones, arrow buttons on desktop.
document.querySelectorAll('.carousel').forEach(carousel => {
  const track = carousel.querySelector('.carousel-track');
  const prev = carousel.querySelector('.prev');
  const next = carousel.querySelector('.next');
  const step = () => track.querySelector('.carousel-slide').offsetWidth + 12;
  prev.addEventListener('click', () => track.scrollBy({ left: -step(), behavior: 'smooth' }));
  next.addEventListener('click', () => track.scrollBy({ left: step(), behavior: 'smooth' }));
  const update = () => {
    prev.disabled = track.scrollLeft < 8;
    next.disabled = track.scrollLeft + track.clientWidth > track.scrollWidth - 8;
  };
  track.addEventListener('scroll', update, { passive: true });
  track.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') { e.preventDefault(); next.click(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); prev.click(); }
  });
  update();
});

// Long reviews: show the first few lines with a "Read more" toggle.
document.querySelectorAll('.review-carousel .review blockquote').forEach(q => {
  if (q.scrollHeight <= q.clientHeight + 2) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'review-more';
  btn.textContent = 'Read more';
  btn.setAttribute('aria-expanded', 'false');
  btn.addEventListener('click', () => {
    const open = q.parentElement.classList.toggle('open');
    btn.textContent = open ? 'Show less' : 'Read more';
    btn.setAttribute('aria-expanded', String(open));
  });
  q.after(btn);
});
