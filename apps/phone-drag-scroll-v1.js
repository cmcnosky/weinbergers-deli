'use strict';

(() => {
  if (!document.body?.classList.contains('ordering-app') || !window.PointerEvent) return;

  const movementThreshold = 7;
  const ignoredStart = 'input, textarea, select, option, label, [contenteditable="true"], [role="textbox"]';
  let drag = null;
  let suppressedClick = null;

  const isScrollable = element => {
    if (!(element instanceof Element)) return false;
    const overflow = getComputedStyle(element).overflowY;
    return /^(auto|scroll|overlay)$/.test(overflow) && element.scrollHeight > element.clientHeight + 1;
  };

  function scrollSurfaces(target, dialog) {
    const surfaces = [];
    let node = target;
    while (node && node !== document.body) {
      if (isScrollable(node) && !surfaces.includes(node)) surfaces.push(node);
      if (node === dialog) break;
      node = node.parentElement;
    }
    if (dialog && !surfaces.includes(dialog) && dialog.scrollHeight > dialog.clientHeight + 1) surfaces.push(dialog);
    if (!dialog) {
      const page = document.scrollingElement;
      if (page && page.scrollHeight > page.clientHeight + 1) surfaces.push(page);
    }
    return surfaces;
  }

  function applyScroll(surfaces, delta) {
    let remaining = delta;
    for (const surface of surfaces) {
      if (Math.abs(remaining) < 0.5) break;
      const top = surface.scrollTop;
      const maximum = Math.max(0, surface.scrollHeight - surface.clientHeight);
      const next = Math.max(0, Math.min(maximum, top + remaining));
      surface.scrollTop = next;
      remaining -= next - top;
    }
  }

  function endDrag(event) {
    if (!drag || (event?.pointerId != null && event.pointerId !== drag.pointerId)) return;
    if (drag.dragged) {
      event?.preventDefault?.();
      suppressedClick = {scope: drag.scope, at: performance.now()};
    }
    try { drag.target.releasePointerCapture(drag.pointerId); } catch {}
    document.documentElement.classList.remove('is-mouse-drag-scrolling');
    document.body.classList.remove('is-mouse-drag-scrolling');
    drag = null;
  }

  document.addEventListener('pointerdown', event => {
    suppressedClick = null;
    if (event.pointerType !== 'mouse' || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target || target.closest(ignoredStart)) return;
    const dialog = target.closest('#dialog[open]');
    const scope = dialog || target.closest('main');
    if (!scope) return;
    const surfaces = scrollSurfaces(target, dialog);
    if (!surfaces.length) return;
    drag = {pointerId: event.pointerId, target, scope, surfaces, startY: event.clientY, lastY: event.clientY, dragged: false};
  }, true);

  document.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const distance = event.clientY - drag.startY;
    if (!drag.dragged) {
      if (Math.abs(distance) < movementThreshold) return;
      drag.dragged = true;
      document.documentElement.classList.add('is-mouse-drag-scrolling');
      document.body.classList.add('is-mouse-drag-scrolling');
      try { drag.target.setPointerCapture(drag.pointerId); } catch {}
      window.getSelection()?.removeAllRanges();
    }
    event.preventDefault();
    applyScroll(drag.surfaces, drag.lastY - event.clientY);
    drag.lastY = event.clientY;
  }, {capture: true, passive: false});

  document.addEventListener('pointerup', endDrag, true);
  document.addEventListener('pointercancel', endDrag, true);
  window.addEventListener('blur', () => endDrag());

  document.addEventListener('dragstart', event => {
    if (drag && drag.scope.contains(event.target)) event.preventDefault();
  }, true);

  document.addEventListener('click', event => {
    const recent = event.detail > 0 && suppressedClick && performance.now() - suppressedClick.at < 800;
    if (!recent || !suppressedClick.scope.contains(event.target)) {
      suppressedClick = null;
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    suppressedClick = null;
  }, true);
})();
