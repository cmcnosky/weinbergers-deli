'use strict';
(() => {
  const isMac = /Mac/i.test(navigator.platform) && navigator.maxTouchPoints < 2;
  const launcher = document.querySelector('#mac-launcher');
  const otherDevices = document.querySelector('details');
  if (!isMac) {
    launcher.hidden = true;
    otherDevices.open = true;
  }
})();
