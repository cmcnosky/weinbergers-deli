'use strict';
// Keep every destination available without JS. On smaller screens leave direct
// ordering visible and let guests reveal delivery services without swiping.
(() => {
  const section = document.querySelector('#order-options');
  const toggle = section?.querySelector('.delivery-toggle');
  const choices = section?.querySelector('#delivery-providers');
  if (!toggle || !choices) return;
  const compact = matchMedia('(max-width: 1119px)');
  let expanded = location.hash === '#order-options';
  function update() {
    const open = !compact.matches || expanded;
    toggle.hidden = !compact.matches;
    toggle.setAttribute('aria-expanded', String(open));
    choices.hidden = !open;
  }
  toggle.addEventListener('click', () => {
    expanded = !expanded;
    update();
  });
  window.addEventListener('hashchange', () => {
    if (location.hash === '#order-options') {
      expanded = true;
      update();
    }
  });
  compact.addEventListener('change', update);
  update();
})();
