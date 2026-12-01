'use strict';
(() => {
  const choices = Array.from(document.querySelectorAll('.choices a[data-screen]'));
  const picker = document.querySelector('#screen-choice');
  const picture = document.querySelector('.screen');
  const caption = document.querySelector('figcaption');
  const action = document.querySelector('.try');
  const actionText = action.querySelector('b');
  const platform = document.body.dataset.platform;
  if (!choices.length) return;

  const hits = document.querySelector('.hits');
  const choicesByID = new Map(choices.map(choice => [choice.dataset.screen, choice]));
  let previousScreen = 'menu';
  let bagOrigin = 'menu';

  function addHit(id, left, top, width, height, label) {
    const choice = choicesByID.get(id);
    if (!choice) return;
    const link = document.createElement('a');
    link.href = '#' + id;
    link.setAttribute('aria-label', label || 'View ' + choice.textContent);
    link.title = label || choice.textContent;
    // The adjacent navigation offers every destination in keyboard order.
    link.tabIndex = -1;
    Object.assign(link.style, {
      left: left + '%', top: top + '%', width: width + '%', height: height + '%'
    });
    link.addEventListener('click', () => {
      if (window.matchMedia('(max-width: 670px)').matches) {
        document.querySelector('.frame').scrollIntoView({block: 'start'});
      }
    });
    hits.append(link);
  }

  function showHotspots(id) {
    hits.replaceChildren();
    if (platform === 'iPhone') {
      if (id === 'bag') {
        addHit(bagOrigin, 76, 4, 22, 8, 'Close bag');
        return;
      }
      if (id === 'search') return; // The keyboard covers the tab bar.
      ['menu', 'saved', 'orders', 'visit'].forEach((tab, index) => {
        if (tab !== id) addHit(tab, 6 + 21 * index, 87.3, 21, 9.2);
      });
      if (['menu', 'saved', 'orders', 'visit'].includes(id)) addHit('bag', 63, 3, 34, 7);
      if (['beef', 'preparation', 'build'].includes(id)) addHit('menu', 3, 3, 15, 7, 'Return to menu');
      if (id === 'menu') addHit('search', 4, 23, 92, 9, 'View menu search results');
      if (id === 'beef') addHit('preparation', 3, 67, 94, 18, 'View preparation selection');
      if (id === 'orders') addHit('menu', 5, 61, 90, 13, 'Browse menu');
    } else {
      if (id === 'bag') {
        addHit(bagOrigin, 1.7, 6.4, 11, 5.8, 'Close bag');
        addHit('menu', 9, 57, 82, 8, 'Browse menu');
        return;
      }
      if (id === 'orders') addHit('menu', 9, 60, 82, 8, 'Start an order');
      if (['menu', 'browse', 'saved', 'orders', 'visit'].includes(id)) {
        addHit('bag', 83, 7, 14, 6.8);
        for (const [tab, left] of [['menu',0], ['saved',25], ['orders',50], ['visit',75]]) {
          if (tab !== id) addHit(tab, left, 88, 25, 10.2);
        }
      }
      if (['beef', 'build', 'bread', 'summary'].includes(id)) addHit('menu', 1.7, 6.4, 11, 5.8, 'Return to menu');
      if (id === 'menu') addHit('build', 4, 46, 92, 11.5);
      if (id === 'browse') addHit('menu', 55, 16.5, 42, 6, 'Return to search and filters');
      if (id === 'build') addHit('bread', 1, 76.5, 98, 7, 'View bread selection');
    }
  }

  function showScreen() {
    const id = window.location.hash.slice(1);
    const selected = choices.find(choice => choice.dataset.screen === id) || choices[0];
    for (const choice of choices) {
      if (choice === selected) choice.setAttribute('aria-current', 'true');
      else choice.removeAttribute('aria-current');
    }
    const idToShow = selected.dataset.screen;
    if (idToShow === 'bag' && previousScreen !== 'bag') bagOrigin = previousScreen;
    previousScreen = idToShow;
    showHotspots(idToShow);
    picture.alt = selected.dataset.description;
    picture.src = selected.href;
    caption.textContent = platform + ' · ' + selected.textContent;
    picker.value = selected.dataset.screen;
    action.href = selected.dataset.menu || '../../mobile.html';
    actionText.textContent = selected.dataset.action || 'Try the menu';
  }

  for (const choice of choices) {
    choice.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      window.location.hash = choice.dataset.screen;
    });
  }
  picker.addEventListener('change', () => { window.location.hash = picker.value; });
  window.addEventListener('hashchange', showScreen);
  showScreen();
  document.documentElement.classList.add('enhanced');
})();
