'use strict';
// Cache public browsing assets only. Payments, private order lookups, runtime
// configuration prefers the network; staff operations never enter this cache.
const CACHE='weinbergers-public-v20270101-2';
const ROOT=new URL('./',self.location).pathname;
const PUBLIC_PAGES=['counter-sign.html','','apps/try/','apps/open/','apps/iphone/menu.html','apps/iphone/','apps/android/','index.html','menu.html','mobile.html','iphone.html','android.html','visit.html','readable-menu.html','story.html','group.html','catering.html'];
const SHELL=['assets/service-hours.svg','assets/service-calendar.svg','assets/service-book.svg','assets/service-counter.svg','assets/hero/gayles-super-reuben-20261228-870.webp','assets/editorial/dan-weinberger-20261230-768.webp','assets/brand/favicon-48.png','assets/brand/logo-480.webp','assets/fonts/dm-sans-latin.woff2','assets/fonts/dm-serif-display-regular-latin.woff2','assets/brand/logo-240.webp','assets/cleargrain-credit-mark.png','counter-sign.html','assets/counter-qr.svg','assets/lettering-light-v3.svg','assets/menu-search-v8.json','apps/try/','apps/try/manifest.webmanifest','apps/try/icon-192.png','apps/try/icon-512.png','apps/open/','apps/iphone/menu.html','apps/iphone/','apps/android/','apps/route-v2.js','assets/apps-logo-official-256.png','assets/apps-logo-official-512.png','assets/apps-logo-official-1024.png','assets/hero/main-street-patio-daylight-480-v54.webp','assets/hero/main-street-patio-daylight-960-v54.webp','story.html','group.html','catering.html','index.html','menu.html','mobile.html','iphone.html','android.html','visit.html','readable-menu.html','assets/weinbergers-logo-smooth.svg','assets/hero/gayles-super-reuben-corrected-20261120-1160.webp','assets/counter-edition/mark-cuban-760.webp','assets/editorial/weinbergers-film-poster-1280-20261120-r1.jpg','assets/hero/main-street-facade-daylight-768-v56.webp','assets/hero/main-street-facade-daylight-1536-v56.webp','account-menu.css?v=20261230-1','account-menu.js?v=20261230-1','apps/iphone/native-20261201/guide.css?v=20261230-1','apps/iphone/native-20261201/viewer-v2.css?v=20261230-1','apps/iphone/native-20261201/viewer-v2.js','apps/open/launcher.css?v=20261230-1','apps/open/platform.js','apps/ordering-v2.css?v=20261230-1','apps/phone-drag-scroll-v1.css?v=20261230-1','apps/phone-drag-scroll-v1.js','apps/route-v3.js?v=20261230-3','apps/route-v4.js?v=20261230-3','apps/try/redirect.js','barlow.css','boundaries.css?v=20261230-1','brand-light-v1.css?v=20261230-1','brand-light.js?v=20261215-1','brand.css?v=20261230-1','catering.js?v=20261230-3','compare-differences.css?v=20261230-1','counter-layout.css?v=20261230-1','counter-sign.css?v=20261230-1','counter.js?v=20261230-1','customer-usuals.js?v=20261117-41','customer.js?v=20270101-2','data.js?v=20261230-1','deli-bottom.css?v=20261230-1','deli-finish.css?v=20261230-1','demo-menu.js?v=20261117-41','discovery.css?v=20261230-1','discovery.js?v=20261230-1','expansion.css?v=20261230-1','experience.css?v=20261230-1','fonts.css','group-lunch.css?v=20261230-1','group-order.js?v=20261230-3','guest-journey.css?v=20261230-1','guest.css?v=20261230-1','home-counter.css?v=20261230-1','home-hero.css?v=20261230-1','home.js?v=20261121-57','house-style.css?v=20261230-1','lunch-tools.css?v=20261230-3','lunch-tools.js?v=20261230-1','lunch.css?v=20261230-1','media.js?v=20261120-50','menu-counter-v57.css?v=20261230-1','navigation.css?v=20261230-1','offline.js?v=20261117-41','offline.js?v=20261201-8','ordering-links.css?v=20261230-1','organizer-brief.css?v=20261230-1','phone-entry.css?v=20261230-1','phone-entry.js?v=20261122-61','pickup-options.js?v=20261214-6','readability.css?v=20261230-1','readable-content.js?v=20261230-2','readable-menu.css?v=20261230-1','runtime-config.js?v=20261117-41','sandwich-finder.css?v=20261230-1','sandwich-finder.js?v=20261120-52','sections.css?v=20261230-1','site-content-core.js?v=20261120-48','site-content.css?v=20261230-1','site-content.js?v=20261230-4','site.css?v=20270101-1','spacing.css?v=20270101-2','storefront.css?v=20261230-1','story.css?v=20261230-1','story.js?v=20261117-41','style.css?v=20261230-1'];
async function cachePublicShell() {
 const cache = await caches.open(CACHE);
 // First-time visits should not request the entire offline menu and its assets at once.
 for (let offset = 0; offset < SHELL.length; offset += 4) {
  await cache.addAll(SHELL.slice(offset, offset + 4));
 }
}
self.addEventListener('install', event => event.waitUntil(cachePublicShell()));
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('weinbergers-public-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);if(request.method!=='GET'||url.origin!==self.location.origin||!url.pathname.startsWith(ROOT)||request.headers.has('Authorization'))return;
 const path=url.pathname.slice(ROOT.length);
 if(path.startsWith('api/')||path==='staff.html'||path.startsWith('owner-studio')||path.startsWith('site-studio')||path.startsWith('operations')||path.startsWith('staff')||path.startsWith('login')||path.startsWith('admin-sections')||path.startsWith('expansion-core'))return;
 if(path==='runtime-config.js'||request.mode==='navigate'&&PUBLIC_PAGES.includes(path)){
  const canonical=path==='runtime-config.js'?request.url:new URL(path||'index.html',self.registration.scope).href;
  event.respondWith(fetch(request,{cache:'no-cache'}).then(async response => {
   if (response.ok) {
    const copy = response.clone();
    event.waitUntil(caches.open(CACHE).then(cache => cache.put(canonical, copy)));
   } else if (request.mode === 'navigate' && (response.status === 429 || response.status >= 500)) {
    const current = await caches.open(CACHE);
    return await current.match(canonical) || response;
   }
   return response;
  }).catch(async () => await caches.match(canonical) || Response.error()));
  return;
 }
 if(path.startsWith('assets/') || /\.(?:css|js|woff2?)$/.test(path)) {
  event.respondWith(caches.open(CACHE).then(async cache => {
   const hit = await cache.match(request);
   if (hit) return hit;
   const response = await fetch(request);
   if (!response.ok) return response;
   const isMenuPhoto = value => /\/assets\/(?:optimized|menu-sharp-[^/]+)\//.test(value);
   try {
    if (isMenuPhoto(url.pathname)) {
     const photos = (await cache.keys()).filter(key => isMenuPhoto(new URL(key.url).pathname));
     if (photos.length >= 160) await Promise.all(photos.slice(0, photos.length - 159).map(key => cache.delete(key)));
    }
    await cache.put(request, response.clone());
   } catch {
    // A full device cache should still show a photograph just received from the network.
   }
   return response;
  }));
 }
});
