'use strict';
(() => {
  // Grapevine CVB 2026 vehicle-closure schedule. December Central time is UTC−6.
  const windows = [
    {
      start: Date.parse('2026-12-11T12:00:00Z'),
      end: Date.parse('2026-12-14T12:00:00Z'),
      label: 'Dec. 11 at 6 a.m. to Dec. 14 at 6 a.m. Central'
    },
    {
      start: Date.parse('2026-12-18T12:00:00Z'),
      end: Date.parse('2026-12-28T12:00:00Z'),
      label: 'Dec. 18 at 6 a.m. to Dec. 28 at 6 a.m. Central'
    }
  ];
  const notices = Array.from(document.querySelectorAll('[data-holiday-parking-notice]'));
  const dateLabel = document.querySelector('[data-holiday-parking-dates]');
  if (!notices.length) return;
  let timer;
  function sync() {
    clearTimeout(timer);
    const now = Date.now();
    const active = windows.find(({ start, end }) => start <= now && now < end);
    if (dateLabel) dateLabel.textContent = active ? active.label : '';
    for (const notice of notices) notice.hidden = !active;
    const next = active ? active.end : windows.find(({ start }) => start > now)?.start;
    if (next !== undefined) timer = setTimeout(sync, Math.min(next - now, 2147483647));
  }
  sync();
  window.addEventListener('pageshow', sync);
  document.addEventListener('visibilitychange', sync);
})();
