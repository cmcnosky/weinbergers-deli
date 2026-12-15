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
      return !visible || document.hidden || reduced.matches || forced.matches ||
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
