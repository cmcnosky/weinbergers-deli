'use strict';
(() => {
  const notices = Array.from(document.querySelectorAll('[data-holiday-expires]'), node => ({
    node, expiry: Date.parse(node.dataset.holidayExpires)
  })).filter(row => Number.isFinite(row.expiry));
  if (!notices.length) return;
  let timer;
  function sync() {
    clearTimeout(timer);
    const now = Date.now();
    let next = Infinity;
    for (const { node, expiry } of notices) {
      node.hidden = expiry <= now;
      if (!node.hidden) next = Math.min(next, expiry - now);
    }
    if (Number.isFinite(next)) timer = setTimeout(sync, Math.min(next, 2147483647));
  }
  sync();
  window.addEventListener('pageshow', sync);
  document.addEventListener('visibilitychange', sync);
})();
