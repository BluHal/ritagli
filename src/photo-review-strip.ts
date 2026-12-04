import { mountablePhotoImage } from './original-images';
import type { Photo } from './project';

export function mountPhotoReviewStrip(
  strip: HTMLElement, frames: readonly Photo[], isUnavailable: (id: string) => boolean, initialFrame: number,
) {
  const requests = new Map<Element, AbortController>();
  let focusIndex = initialFrame;
  const tiles = frames.map((photo, index) => {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.dataset.reviewFrame = String(index);
    tile.tabIndex = index === initialFrame ? 0 : -1;
    tile.setAttribute('aria-label', photo.name);
    tile.title = photo.name;
    tile.innerHTML = `<span class="photo-review-thumb-image" aria-hidden="true"></span>
      <span class="photo-review-thumb-number" aria-hidden="true">${index + 1}</span>
      <span class="photo-review-thumb-state" aria-hidden="true"></span>`;
    strip.append(tile);
    return tile;
  });

  const visibility = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) {
        requests.get(target)?.abort();
        requests.delete(target);
        continue;
      }
      const photo = frames[Number((target as HTMLElement).dataset.reviewFrame)];
      if (requests.has(target) || isUnavailable(photo.id)) continue;
      const request = new AbortController();
      requests.set(target, request);
      void mountablePhotoImage(photo, 160, request.signal).then((image) => {
        if (request.signal.aborted) return;
        image.alt = '';
        image.draggable = false;
        target.querySelector('.photo-review-thumb-image')!.replaceChildren(image);
        visibility.unobserve(target);
      }).catch(() => {}).finally(() => {
        if (requests.get(target) === request) requests.delete(target);
      });
    }
  }, { root: strip });
  tiles.forEach((tile) => visibility.observe(tile));

  function moveFocus(index: number, focus = false) {
    tiles[focusIndex].tabIndex = -1;
    focusIndex = index;
    const tile = tiles[index];
    tile.tabIndex = 0;
    if (focus) tile.focus({ preventScroll: true });
    const start = tile.offsetLeft - strip.scrollLeft;
    if (start < 4) strip.scrollLeft += start - 4;
    if (start + tile.offsetWidth > strip.clientWidth - 4) {
      strip.scrollLeft += start + tile.offsetWidth - strip.clientWidth + 4;
    }
  }

  return {
    moveFocus,
    stepFocus(step: number) {
      moveFocus(Math.max(0, Math.min(tiles.length - 1, focusIndex + step)), true);
    },
    draw(describe: (index: number) => { active: boolean; shortlisted: boolean; side?: string }) {
      tiles.forEach((tile, index) => {
        const { active, shortlisted, side } = describe(index);
        const unavailable = isUnavailable(frames[index].id);
        tile.setAttribute('aria-pressed', String(active));
        tile.classList.toggle('photo-review-thumb-paired', !!side && !active);
        tile.classList.toggle('photo-review-thumb-unavailable', unavailable);
        const state = tile.querySelector('.photo-review-thumb-state')!;
        state.textContent = side ?? '';
        if (shortlisted) {
          state.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m3.5 8 3 3 6-6"/></svg>');
        }
        const description = [
          side && (side === 'A' ? 'Reference frame' : 'Comparison frame'),
          shortlisted && 'In Shortlist',
          unavailable && 'Original unavailable',
        ].filter(Boolean).join('. ');
        if (description) tile.setAttribute('aria-description', description);
        else tile.removeAttribute('aria-description');
      });
    },
    dispose() {
      visibility.disconnect();
      for (const request of requests.values()) request.abort();
      strip.replaceChildren();
    },
  };
}
