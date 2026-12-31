'use strict';
// Preserve bookmarks from the old screen links. Pass product and saved links to
// the ordering engine before it reads the URL so each opens only once.
(() => {
  const url = new URL(location.href);
  const key = url.hash.slice(1);
  const items = {beef:'italian-beef-a3od', preparation:'italian-beef-a3od', build:'custom-build-your-own', bread:'custom-build-your-own', summary:'custom-build-your-own'};
  const views = {orders:'.bottom-nav [data-view="orders"]', visit:'.bottom-nav [data-view="visit"]', bag:'#bag-button', search:'#search'};
  if (url.search || ![...Object.keys(items), ...Object.keys(views), 'menu', 'browse', 'saved'].includes(key)) return;
  url.hash = '';
  if (Object.hasOwn(items,key)) url.searchParams.set('item',items[key]);
  if (key==='saved') url.searchParams.set('saved','1');
  window.history.replaceState(window.history.state,'',url);
  if (Object.hasOwn(views,key)) window.addEventListener('load', () => {
    const control = document.querySelector(views[key]);
    if (key==='search') control?.focus(); else control?.click();
  },{once:true});
})();

// The page has a <base>, so "Skip to menu" carries a full address. Give it the current one as it is used: with any
// other (a search, an item, index.html) the browser would reload the page instead of moving down it.
document.querySelector('.skip')?.addEventListener('click', (event) => {
  event.currentTarget.href = location.pathname + location.search + '#menu';
});

// The account drawer also contains the owner's editable navigation. Keep menu
// destinations inside the phone experience, including when opened in a new tab.
(() => {
  const menu = new URL('menu.html', document.baseURI);
  const app = new URL('apps/' + document.body.dataset.platform + '/', document.baseURI);
  function syncLinks() {
    for (const link of document.querySelectorAll('.account-menu__destinations a')) {
      const url = new URL(link.href);
      if (url.origin !== menu.origin || url.pathname !== menu.pathname) continue;
      const view = url.search === '?saved=1' && !url.hash ? 'saved'
        : !url.search && url.hash === '#orders' ? 'orders'
        : !url.search && !url.hash ? 'menu' : null;
      if (view) {
        link.href = app.href + url.search + url.hash;
        link.dataset.appView = view;
      }
    }
  }
  window.addEventListener('DOMContentLoaded', syncLinks);
  window.addEventListener('weinbergers-content', () => queueMicrotask(syncLinks));
  document.addEventListener('click', event => {
    const link = event.target.closest('a[data-app-view]');
    if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const control = document.querySelector('.bottom-nav [data-view="' + link.dataset.appView + '"]');
    if (!control) return;
    event.preventDefault();
    const toggle = document.querySelector('.account-menu__toggle');
    if (toggle?.getAttribute('aria-expanded')==='true') toggle.click();
    control.focus({preventScroll:true});
    control.click();
  });
})();
