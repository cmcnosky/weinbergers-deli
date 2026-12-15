'use strict';
// Cache public browsing assets only. Payments, private order lookups, runtime
// configuration prefers the network; staff operations never enter this cache.
const CACHE='weinbergers-public-v20261215-1';
const ROOT=new URL('./',self.location).pathname;
const PUBLIC_PAGES=['counter-sign.html','','apps/try/','apps/open/','apps/iphone/menu.html','apps/iphone/','apps/android/','index.html','menu.html','mobile.html','iphone.html','android.html','visit.html','readable-menu.html','story.html','group.html','catering.html'];
const SHELL=['assets/service-hours.svg','assets/service-calendar.svg','assets/service-book.svg','assets/service-counter.svg','counter-sign.html','counter-sign.css?v=20261215-1','assets/counter-qr.svg','group-lunch.css?v=20261215-1','lunch-tools.js?v=20261215-1','lunch-tools.css?v=20261215-1','brand-light-v1.css?v=20261215-1','brand-light.js?v=20261215-1','assets/lettering-light-v3.svg','assets/menu-search-v8.json','counter.js?v=20261214-8','pickup-options.js?v=20261214-6','apps/iphone/native-20261201/guide.css?v=20261214-4','sections.css?v=20261214-8','customer.js?v=20261215-1','lunch.css?v=20261214-2','apps/try/','apps/try/redirect.js','apps/try/manifest.webmanifest','apps/try/icon-192.png','apps/try/icon-512.png','apps/phone-drag-scroll-v1.js','apps/phone-drag-scroll-v1.css','apps/open/','apps/open/launcher.css','apps/open/platform.js','apps/iphone/menu.html','apps/route-v4.js','apps/iphone/native-20261201/viewer-v2.js','apps/iphone/native-20261201/viewer-v2.css','apps/route-v3.js','apps/iphone/','apps/android/','apps/ordering-v2.css','apps/route-v2.js','offline.js?v=20261201-8','account-menu.js?v=20261201-8','assets/apps-logo-official-256.png','assets/apps-logo-official-512.png','assets/apps-logo-official-1024.png','phone-entry.css?v=20261122-61','phone-entry.js?v=20261122-61','menu-counter-v57.css?v=20261122-62','home-hero.css?v=20261121-57','assets/hero/main-street-patio-daylight-480-v54.webp','assets/hero/main-street-patio-daylight-960-v54.webp','sandwich-finder.js?v=20261120-52','sandwich-finder.css?v=20261120-52','compare-differences.css?v=20261120-52','organizer-brief.css?v=20261120-52','navigation.css?v=20261122-61','counter-layout.css?v=20261120-47','house-style.css?v=20261120-44','home-counter.css?v=20261120-44','site-content-core.js?v=20261120-48','site-content.js?v=20261214-5','site-content.css?v=20261117-41','account-menu.css?v=20261120-51','account-menu.js?v=20261122-61','readable-content.js?v=20261117-41','storefront.css?v=20261117-41','readability.css?v=20261117-41','boundaries.css?v=20261117-41','story.html','group.html','catering.html','story.css?v=20261117-41','story.js?v=20261117-41','expansion.css?v=20261117-41','customer-usuals.js?v=20261117-41','group-order.js?v=20261215-1','catering.js?v=20261120-52','guest.css?v=20261117-41','home.js?v=20261121-57','index.html','menu.html','mobile.html','iphone.html','android.html','visit.html','readable-menu.html','readable-menu.css?v=20261117-41','style.css?v=20261117-41','discovery.css?v=20261120-45','brand.css?v=20261117-41','experience.css?v=20261120-46','runtime-config.js?v=20261117-41','demo-menu.js?v=20261117-41','data.js?v=20261117-41','discovery.js?v=20261120-52','media.js?v=20261120-50','offline.js?v=20261117-41','fonts.css','barlow.css','assets/weinbergers-logo-original.png','assets/weinbergers-logo-smooth.svg','assets/hero/gayles-super-reuben-corrected-20261120-580.webp','assets/hero/gayles-super-reuben-corrected-20261120-1160.webp','assets/hero/gayles-super-reuben-corrected-20261120-1448.png','assets/counter-edition/mark-cuban-760.webp','assets/editorial/dan-weinberger-768-20261120-r1.png','assets/editorial/dan-weinberger-1440-20261120-r1.png','assets/editorial/weinbergers-film-poster-1280-20261120-r1.jpg','assets/hero/main-street-facade-daylight-768-v56.webp','assets/hero/main-street-facade-daylight-1536-v56.webp'];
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
 if(path.startsWith('api/')||path==='staff.html'||path.startsWith('owner-studio')||path.startsWith('site-studio')||path.startsWith('operations')||path.startsWith('staff'))return;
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
