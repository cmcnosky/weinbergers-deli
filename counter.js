'use strict';
// Keep the ordinary GET form usable if the menu service or scripts are offline.
(() => {
  const make = (tag, text) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  };
  const locationLink = document.querySelector('.wd-utility > a, .guest-utility > a');
  function compactAddress() {
    const label = locationLink?.textContent.trim() || '';
    if (!/^601 S Main St\. · Grapevine, Texas(?: [→↗])?$/.test(label) || locationLink.children.length) return;
    const end = make('span', label.slice(label.indexOf(',')));
    locationLink.replaceChildren('601 S Main St. · Grapevine', end);
  }
  compactAddress();
  window.addEventListener('weinbergers-content', compactAddress);

  for (const address of document.querySelectorAll('.wd-footer__contact p, .deli-footer-contact p, .visit-address')) {
    const copy = make('button','Copy address');
    copy.type = 'button';
    copy.className = 'copy-address';
    copy.setAttribute('aria-live','polite');
    const actions = address.parentElement.querySelector('.guest-actions');
    if (actions) actions.querySelector('a')?.after(copy);
    else address.parentElement.append(copy);
    let reset;
    copy.addEventListener('click', async () => {
      clearTimeout(reset);
      try {
        await navigator.clipboard.writeText(address.innerText.trim().replace(/\s*\n+\s*/g, ', '));
        copy.textContent = 'Address copied';
      } catch {
        const range = document.createRange();
        range.selectNodeContents(address);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        copy.textContent = 'Select and copy above';
      }
      reset = setTimeout(() => { copy.textContent = 'Copy address'; }, 3200);
    });
  }

  // The menu page's header sits inside a wrapper, so it is found by class first.
  const top = document.querySelector('.wd-header, body > header');
  const lower = document.querySelector('.wd-footer__credit, .deli-footer-credit');
  if (top && lower) {
    const back = make('a','Back to top ↑');
    back.className = 'counter-back';
    back.href = '#top';
    back.addEventListener('click',event => {
      event.preventDefault();
      window.scrollTo({top:0, behavior:'instant'});
      top.querySelector('a')?.focus({preventScroll:true});
    });
    lower.append(back);
  }
  const input = document.getElementById('home-search');
  if (!input) return;
  const form = input.form;
  function syncHint() {
    if (['Sandwich or ingredient','Search menu'].includes(input.placeholder)) {
      input.placeholder = input.clientWidth < 205 ? 'Search menu' : 'Sandwich or ingredient';
    }
  }
  if (window.ResizeObserver) new ResizeObserver(syncHint).observe(input);
  window.addEventListener('weinbergers-content',syncHint);
  syncHint();
  const list = make('ul');
  list.id = 'quick-matches';
  list.hidden = true;
  list.setAttribute('role','listbox');
  list.setAttribute('aria-label','Menu suggestions');
  const status = make('span');
  status.className = 'counter-status';
  status.setAttribute('role','status');
  form.append(list, status);
  input.setAttribute('role','combobox');
  input.setAttribute('aria-controls',list.id);
  input.setAttribute('aria-expanded','false');
  input.setAttribute('aria-autocomplete','list');
  const load = (src) => new Promise((resolve,reject) => {
    const script = make('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
  let request, active = -1, turn = 0;
  async function getIndex() {
    // A published menu visited during this tab's session supersedes the release index.
    try {
      const saved = JSON.parse(sessionStorage.getItem('wd-search-items-v8'));
      if (Array.isArray(saved) && saved.length) return saved;
    } catch { /* Storage may be disabled. */ }
    const response = await fetch('assets/menu-search-v8.json');
    if (!response.ok) throw new Error('Index unavailable');
    return response.json();
  }
  function menu() {
    return request ||= Promise.all([
      getIndex(), window.DeliDiscovery || load('discovery.js?v=20261230-1')
    ]).then(([items]) => items).catch(() => { request = null; return null; });
  }
  window.addEventListener('pageshow',e => { if (e.persisted) request = null; });
  function close() {
    ++turn;
    list.hidden = true;
    active = -1;
    input.setAttribute('aria-expanded','false');
    input.removeAttribute('aria-activedescendant');
    status.textContent = '';
  }
  function option(title, caption, href) {
    const row = make('li');
    row.id = 'match-' + list.children.length;
    row.setAttribute('role','option');
    row.setAttribute('aria-selected','false');
    row.dataset.href = href;
    row.append(make('strong',title),make('small',caption));
    list.append(row);
  }
  async function update() {
    close();
    const q = input.value.trim();
    if (q.length < 2) return;
    const id = turn;
    const items = await menu();
    if (turn !== id || document.activeElement !== input || !items) return;
    const {normalize,queryMatches,sort} = window.DeliDiscovery;
    if (!normalize(q)) return;
    const matches = sort(items.filter(item => queryMatches(item,q)), 'menu', q);
    list.replaceChildren();
    for (const item of matches.slice(0,3)) {
      option(item.name, item.category, 'menu.html?item=' + encodeURIComponent(item.id));
    }
    const count = matches.length;
    const summary = count ? count + (count === 1 ? ' match' : ' matches') : 'No matches';
    option(count ? 'See ' + (count === 1 ? 'result' : 'all ' + count + ' matches') : 'No matches · Browse all', 'Menu →',
      count ? 'menu.html?q=' + encodeURIComponent(q) : 'menu.html');
    status.textContent = summary + '. Use the arrow keys to choose.';
    list.hidden = false;
    input.setAttribute('aria-expanded','true');
  }
  function follow(option) {
    const href = option?.dataset.href;
    if (href) { close(); location.assign(href); }
  }
  input.addEventListener('focus',() => { menu(); update(); });
  input.addEventListener('click',() => { if (list.hidden) update(); });
  input.addEventListener('input',update);
  input.addEventListener('keydown',e => {
    if (list.hidden || e.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Enter' && active >= 0) {
      e.preventDefault(); follow(list.children[active]); return;
    }
    if (!['ArrowDown','ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const n = list.children.length;
    active = e.key === 'ArrowDown' ? (active + 1) % n : (active <= 0 ? n - 1 : active - 1);
    Array.from(list.children).forEach((row,i) => row.setAttribute('aria-selected',String(active === i)));
    const row = list.children[active];
    input.setAttribute('aria-activedescendant',row.id);
    row.scrollIntoView({block:'nearest',behavior:'instant'});
  });
  // Keep focus on the combobox during pointer selection, including on touchscreens.
  list.addEventListener('mousedown',e => e.preventDefault());
  list.addEventListener('click',e => follow(e.target.closest('[role="option"]')));
  document.addEventListener('pointerdown',e => { if (!form.contains(e.target)) close(); });
  input.addEventListener('blur',() => setTimeout(() => { if (document.activeElement !== input) close(); },150));
  window.addEventListener('pagehide',close);
})();
