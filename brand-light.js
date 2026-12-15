// Each visible logo has its own clock. CSS handles direct interaction even
// when the clock is stopped, scripting is disabled, or motion is reduced.
(() => {
  'use strict';
  if (!('IntersectionObserver' in window) || !window.CSS?.supports('selector(:has(*))')) return;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const forced = window.matchMedia('(forced-colors: active)');
  const between = (min, max) => min + Math.random() * (max - min);
  const logos = document.querySelectorAll(
    ':is(header a,.entry-mark,.footer-brand):has(> img:is([src$="/weinbergers-logo-smooth.svg"],[src*="/apps-logo-official-"]))'
  );

  let sign = null;
  function idleAllowed(){
    if (!sign) return true;
    if (sign.enabled === false || sign.idle_enabled === false) return false;
    const start = sign.start_hour, end = sign.end_hour;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start === end) return true;
    const hour = Number(new Intl.DateTimeFormat('en-US', {hourCycle:'h23',hour:'2-digit',timeZone:'America/Chicago'}).format(new Date()));
    return start < end ? hour >= start && hour < end : hour >= start || hour < end;
  }
  const updates = [];
  window.addEventListener('deli-sign', event => {
    if (!event.detail) return;
    sign = event.detail;
    document.documentElement.toggleAttribute('data-sign-off', sign.enabled === false);
    updates.forEach(update => update());
  });
  // Runtime config is deferred, so read the public settings once it is available.
  document.addEventListener('DOMContentLoaded', () => {
    const root = window.WEINBERGERS_RUNTIME?.apiBaseUrl;
    if (!root || location.hostname.endsWith('github.io')) return;
    fetch(root.replace(/\/$/, '') + '/config',{cache:'no-store'}).then(r=>r.json()).then(config=>{
      if (config.features?.neon_public) {
        window.dispatchEvent(new CustomEvent('deli-sign',{detail:config.features.neon_public}));
        setInterval(()=>updates.forEach(update => update()), 60000);
      }
    }).catch(()=>{});
  });
  for (const logo of logos) {
    let visible = false;
    let pointing = logo.matches(':hover') && window.matchMedia('(any-hover: hover)').matches;
    let timer = null;

    function stop() {
      clearTimeout(timer);
      timer = null;
      logo.removeAttribute('data-sign-auto');
      logo.removeAttribute('data-sign-lit');
    }

    function paused() {
      return !visible || !idleAllowed() || document.hidden || reduced.matches || forced.matches ||
        pointing || logo.matches(':focus-visible');
    }

    function toggle() {
      if (paused()) return stop();
      logo.setAttribute('data-sign-auto', '');
      const lit = logo.toggleAttribute('data-sign-lit');
      timer = setTimeout(toggle, lit ? between(2400, 4900) : between(5100, 13900));
    }

    function update(afterInteraction = false) {
      if (paused()) return stop();
      if (timer === null) {
        timer = setTimeout(toggle, afterInteraction ? between(3900, 6500) : between(900, 4500));
      }
    }

    updates.push(update);
    function release() {
      pointing = false;
      update(true);
    }

    logo.addEventListener('pointerenter', () => {
      pointing = true;
      stop();
    });
    logo.addEventListener('pointerleave', release);
    logo.addEventListener('pointercancel', release);
    logo.addEventListener('focus', () => update());
    logo.addEventListener('blur', () => update(true));

    new IntersectionObserver(entries => {
      const entry = entries[entries.length - 1];
      visible = entry.isIntersecting && entry.intersectionRatio >= 0.2;
      update();
    }, {threshold: [0, 0.2]}).observe(logo);

    reduced.addEventListener('change', () => update());
    forced.addEventListener('change', () => update());
    document.addEventListener('visibilitychange', () => update());
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', () => update());
  }
})();
