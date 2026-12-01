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
  const video = document.querySelector('#walkthrough');
  const button = document.querySelector('.play');
  const label = button.querySelector('.play-label');
  const icon = button.firstElementChild;
  function reflect() {
    label.textContent = video.ended ? 'Replay walkthrough' : video.paused ? 'Play walkthrough' : 'Pause walkthrough';
    icon.textContent = video.paused ? '▶' : 'Ⅱ';
  }
  button.hidden = false;
  button.addEventListener('click', async () => {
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
