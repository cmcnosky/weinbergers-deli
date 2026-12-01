'use strict';
(() => {
  const notice = document.querySelector('[data-holiday-expires]');
  if (!notice) return;
  const expiry = Date.parse(notice.dataset.holidayExpires);
  if (!Number.isFinite(expiry)) return;
  let timer;
  function sync() {
    clearTimeout(timer);
    const remaining = expiry - Date.now();
    notice.hidden = remaining <= 0;
    if (remaining > 0) timer = setTimeout(sync, Math.min(remaining, 2147483647));
  }
  sync();
  window.addEventListener('pageshow', sync);
  document.addEventListener('visibilitychange', sync);
})();
