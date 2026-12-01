'use strict';
(() => {
  const target = new URL(/Android/i.test(navigator.userAgent) ? '../android/' : '../iphone/menu.html', location.href);
  target.search = location.search;
  target.hash = location.hash;
  location.replace(target.href);
})();
