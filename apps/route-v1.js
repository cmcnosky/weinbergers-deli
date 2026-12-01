'use strict';
// Preserve bookmarks from the old screen links. Pass product and saved links to
// the ordering engine before it reads the URL so each opens only once.
(() => {
  const url = new URL(location.href);
  const key = url.hash.slice(1);
  const items = {beef:'italian-beef-a3od', preparation:'italian-beef-a3od', build:'custom-build-your-own'};
  const views = {orders:'.bottom-nav [data-view="orders"]', visit:'.bottom-nav [data-view="visit"]', bag:'#bag-button', search:'#search'};
  if (url.search || ![...Object.keys(items), ...Object.keys(views), 'menu', 'saved'].includes(key)) return;
  url.hash = '';
  if (Object.hasOwn(items,key)) url.searchParams.set('item',items[key]);
  if (key==='saved') url.searchParams.set('saved','1');
  window.history.replaceState(window.history.state,'',url);
  if (Object.hasOwn(views,key)) window.addEventListener('load', () => {
    const control = document.querySelector(views[key]);
    if (key==='search') control?.focus(); else control?.click();
  },{once:true});
})();
