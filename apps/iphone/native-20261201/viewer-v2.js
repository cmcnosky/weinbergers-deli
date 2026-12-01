'use strict';
(() => {
  // Retain specific ordering links that were shared before the native preview.
  const params = new URLSearchParams(location.search);
  const keys = ['q','category','item','include','exclude','max','sort','saved','compare','order','checkout','payment','session_id'];
  const oldScreens = ['#bag','#beef','#build','#browse','#bread','#menu','#orders','#preparation','#saved','#search','#summary','#visit'];
  if (keys.some(key => params.has(key)) || oldScreens.includes(location.hash)) {
    location.replace(new URL('menu.html' + location.search + location.hash, location.href));
    return;
  }
  const mac = /Mac/i.test(navigator.platform) && navigator.maxTouchPoints < 2;
  if (!mac) {
    const installLink = document.querySelector('.native-mac');
    installLink.hidden = true;
    document.querySelector('.use-options a[href="menu.html"]').classList.add('native-mac');
  }
  const video = document.querySelector('#walkthrough');
  const button = document.querySelector('.play');
  const interactive = document.querySelector('#interactive-panel');
  const recorded = document.querySelector('#recorded-panel');
  document.querySelector('.return-browser').addEventListener('click', () => {
    video.pause();
    recorded.hidden = true;
    interactive.hidden = false;
    button.focus({preventScroll:true});
  });
  const label = button.querySelector('.play-label');
  const icon = button.firstElementChild;
  function reflect() {
    label.textContent = video.ended ? 'Replay recording' : video.paused ? 'Play recording' : 'Pause recording';
    icon.textContent = video.paused ? '▶' : 'Ⅱ';
  }
  button.hidden = false;
  button.addEventListener('click', async () => {
    interactive.hidden = true;
    recorded.hidden = false;
    if (!video.paused) return video.pause();
    try {
      if (video.ended) video.currentTime = 0;
      await video.play();
    } catch {
      // Keep the browser's own video controls and direct file link available.
      video.focus();
    }
  });
  for (const event of ['play','pause','ended']) video.addEventListener(event,reflect);
})();
