const strip = document.querySelector('.sequence-window');

strip.addEventListener('wheel', event => {
  if (event.ctrlKey || event.shiftKey || !event.cancelable || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;

  const position = strip.scrollLeft;
  const limit = strip.scrollWidth - strip.clientWidth;
  const scale = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
    : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? strip.clientWidth
    : 1;
  const next = Math.min(limit, Math.max(0, position + event.deltaY * scale));

  if (next === position) return;

  event.preventDefault();
  strip.scrollLeft = next;
}, { passive: false });

strip.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;

  event.preventDefault();
  strip.scrollLeft += event.key === 'ArrowRight' ? 64 : -64;
});
