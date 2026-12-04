import { mountPhotoReviewStrip } from './photo-review-strip';
import { loadPhotoReviewPreview } from './photo-review-preview';
import type { Photo } from './project';
import { icon } from './ui-icons';

const zoomLevels = [1, 1.5, 2, 3, 4];

interface ComparisonOptions {
  isUnavailable: (id: string) => boolean;
  isShortlisted: (id: string) => boolean;
  onInspect: (frame: number) => void;
  onChoose: (frame: number) => void;
  onClose: () => void;
}

export function mountPhotoComparison(
  host: HTMLElement, frames: readonly Photo[], initialFrame: number, options: ComparisonOptions,
) {
  host.innerHTML = `
    <div class="photo-compare-toolbar">
      <button type="button" class="photo-control" data-compare-back aria-keyshortcuts="Backspace" title="Backspace">
        ${icon('back')} Back to review
      </button>
      <div class="photo-compare-zoom" role="group" aria-label="Synchronized zoom">
        <span class="photo-compare-zoom-label">Linked zoom</span>
        <div class="photo-compare-zoom-controls">
          <button type="button" class="photo-control photo-icon-button" data-compare-zoom="out" aria-label="Zoom out" aria-keyshortcuts="-" title="Zoom out (−)">${icon('subtract')}</button>
          <span data-compare-scale aria-live="polite"></span>
          <button type="button" class="photo-control photo-icon-button" data-compare-zoom="in" aria-label="Zoom in" aria-keyshortcuts="=" title="Zoom in (+ or =)">${icon('add')}</button>
        </div>
        <button type="button" class="photo-control" data-compare-zoom="fit" aria-keyshortcuts="0" title="Fit (0)">${icon('fit')} Fit</button>
      </div>
    </div>
    <div class="photo-compare-panes">
      ${['Reference', 'Comparison'].map((label, side) => `
        <section role="group" aria-label="${label} frame" class="photo-compare-pane">
          <div class="photo-compare-details">
            <button type="button" class="photo-control" aria-label="Replace ${label.toLowerCase()} frame" data-compare-side="${side}" aria-keyshortcuts="${side === 0 ? 'A' : 'B'}" title="Replace ${label.toLowerCase()} frame (${side === 0 ? 'A' : 'B'})">
              <span aria-hidden="true">${side === 0 ? 'A' : 'B'}</span> ${label}
            </button>
            <span class="photo-compare-filename"></span>
            <button type="button" class="photo-control review-bookmark" data-compare-shortlist="${side}" aria-keyshortcuts="${side + 1}">
              ${icon('bookmark')}<span></span>
            </button>
          </div>
          <div class="photo-compare-viewport" role="group" aria-label="${label} photo inspection"
            aria-description="After zooming, drag the photo or use the arrow keys to pan." tabindex="0"></div>
        </section>`).join('')}
    </div>
    <div class="photo-review-filmstrip">
      <div class="photo-review-filmstrip-heading">
        <strong data-compare-target></strong>
        <span>Choose a frame below</span>
      </div>
      <div class="photo-review-strip" role="group" aria-label="Stack frames"
        aria-description="Browse frames with the left and right arrows. Press Enter to use a frame."></div>
    </div>`;

  const dialog = host.closest('dialog')!;
  const back = host.querySelector<HTMLButtonElement>('[data-compare-back]')!;
  const zoomOut = host.querySelector<HTMLButtonElement>('[data-compare-zoom="out"]')!;
  const zoomIn = host.querySelector<HTMLButtonElement>('[data-compare-zoom="in"]')!;
  const fit = host.querySelector<HTMLButtonElement>('[data-compare-zoom="fit"]')!;
  const scaleLabel = host.querySelector<HTMLElement>('[data-compare-scale]')!;
  const panes = Array.from(host.querySelectorAll('.photo-compare-pane'), (pane) => ({
    pane,
    viewport: pane.querySelector<HTMLElement>('.photo-compare-viewport')!,
    filename: pane.querySelector<HTMLElement>('.photo-compare-filename')!,
    replace: pane.querySelector<HTMLButtonElement>('[data-compare-side]')!,
    shortlist: pane.querySelector<HTMLButtonElement>('[data-compare-shortlist]')!,
    request: new AbortController(),
    photo: undefined as Photo | undefined,
    unavailable: false,
  }));
  const strip = host.querySelector<HTMLElement>('.photo-review-strip')!;
  const targetLabel = host.querySelector<HTMLElement>('[data-compare-target]')!;
  const displayed = [initialFrame, initialFrame === 0 ? 1 : 0];
  let activeSide = 1;
  const thumbnails = mountPhotoReviewStrip(strip, frames, options.isUnavailable, displayed[activeSide]);
  let zoomIndex = 0;
  let centerX = 0.5;
  let centerY = 0.5;
  const paneSizes = new ResizeObserver(drawInspection);
  panes.forEach(({ viewport }) => paneSizes.observe(viewport));

  function drawInspection() {
    const zoom = zoomLevels[zoomIndex];
    for (const { viewport } of panes) {
      const image = viewport.querySelector('img');
      if (!image) continue;
      const mat = image.parentElement!;
      const fit = Math.min(viewport.clientWidth / image.naturalWidth, viewport.clientHeight / image.naturalHeight);
      mat.style.width = `${image.naturalWidth * fit}px`;
      mat.style.height = `${image.naturalHeight * fit}px`;
      mat.style.transform = `translate(${(0.5 - centerX) * zoom * 100 - 50}%, ${(0.5 - centerY) * zoom * 100 - 50}%) scale(${zoom})`;
    }
  }

  function position(x: number, y: number) {
    const edge = 0.5 / zoomLevels[zoomIndex];
    centerX = Math.max(edge, Math.min(1 - edge, x));
    centerY = Math.max(edge, Math.min(1 - edge, y));
    drawInspection();
  }

  function changeZoom(step: number) {
    zoomIndex = Math.max(0, Math.min(zoomLevels.length - 1, zoomIndex + step));
    zoomOut.disabled = zoomIndex === 0;
    zoomIn.disabled = zoomIndex === zoomLevels.length - 1;
    if ((document.activeElement === zoomOut && zoomOut.disabled) ||
        (document.activeElement === zoomIn && zoomIn.disabled)) fit.focus({ preventScroll: true });
    scaleLabel.textContent = `${zoomLevels[zoomIndex] * 100}%`;
    host.classList.toggle('photo-compare-zoomed', zoomIndex > 0);
    position(centerX, centerY);
  }

  for (const { viewport } of panes) {
    let drag: { id: number; x: number; y: number } | undefined;
    function pan(dx: number, dy: number) {
      const image = viewport.querySelector('img');
      if (!image || !zoomIndex) return;
      const { width, height } = image.getBoundingClientRect();
      if (width && height) position(centerX - dx / width, centerY - dy / height);
    }
    viewport.addEventListener('pointerdown', (event) => {
      if (!zoomIndex || event.button !== 0 || drag || !viewport.querySelector('img')) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add('photo-compare-dragging');
    });
    viewport.addEventListener('pointermove', (event) => {
      if (drag?.id !== event.pointerId) return;
      pan(event.clientX - drag.x, event.clientY - drag.y);
      drag.x = event.clientX;
      drag.y = event.clientY;
    });
    viewport.addEventListener('lostpointercapture', () => {
      drag = undefined;
      viewport.classList.remove('photo-compare-dragging');
    });
    viewport.addEventListener('keydown', (event) => {
      if (!zoomIndex || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const dx = event.key === 'ArrowLeft' ? 24 : event.key === 'ArrowRight' ? -24 : 0;
      const dy = event.key === 'ArrowUp' ? 24 : event.key === 'ArrowDown' ? -24 : 0;
      if (!dx && !dy) return;
      event.preventDefault();
      pan(dx, dy);
    });
  }

  function draw() {
    targetLabel.textContent = activeSide === 0 ? 'Replace A · Reference' : 'Replace B · Comparison';
    panes.forEach((pane, side) => {
      const photo = frames[displayed[side]];
      const unavailable = options.isUnavailable(photo.id);
      if (pane.photo !== photo || pane.unavailable !== unavailable) {
        pane.request.abort();
        pane.request = new AbortController();
        pane.photo = photo;
        pane.unavailable = unavailable;
        loadPhotoReviewPreview(pane.viewport, photo, unavailable, pane.request.signal, (image) => {
          image.draggable = false;
          const mat = document.createElement('div');
          mat.className = 'photo-compare-mat';
          mat.append(image);
          pane.viewport.replaceChildren(mat);
          drawInspection();
        });
      }
      pane.filename.textContent = photo.name;
      pane.filename.title = photo.name;
      pane.replace.setAttribute('aria-pressed', String(side === activeSide));
      pane.pane.classList.toggle('photo-compare-target', side === activeSide);
      const chosen = options.isShortlisted(photo.id);
      pane.shortlist.querySelector('span')!.textContent = chosen ? 'Shortlisted' : 'Shortlist';
      pane.shortlist.setAttribute('aria-label', chosen ? `Remove ${photo.name} from Shortlist` : `Add ${photo.name} to Shortlist`);
      pane.shortlist.title = chosen ? `Remove from Shortlist (${side + 1})` : `Add to Shortlist (${side + 1})`;
      pane.shortlist.setAttribute('aria-pressed', String(chosen));
    });
    thumbnails.draw((index) => {
      const side = displayed.indexOf(index);
      return {
        active: side === activeSide,
        shortlisted: options.isShortlisted(frames[index].id),
        side: side === 0 ? 'A' : side === 1 ? 'B' : undefined,
      };
    });
  }

  const click = (event: MouseEvent) => {
    const button = (event.target as Element).closest('button');
    if (!button) return;
    if (button === back) {
      options.onClose();
      return;
    }
    const zoomAction = button.dataset.compareZoom;
    if (zoomAction) {
      changeZoom(zoomAction === 'in' ? 1 : zoomAction === 'out' ? -1 : -zoomIndex);
      return;
    }
    if (button.dataset.compareSide !== undefined) {
      activeSide = Number(button.dataset.compareSide);
      thumbnails.moveFocus(displayed[activeSide]);
    } else if (button.dataset.compareShortlist !== undefined) {
      options.onChoose(displayed[Number(button.dataset.compareShortlist)]);
    } else if (button.dataset.reviewFrame !== undefined) {
      const next = Number(button.dataset.reviewFrame);
      thumbnails.moveFocus(next);
      if (displayed.includes(next)) return;
      displayed[activeSide] = next;
      options.onInspect(next);
    }
    draw();
  };

  const keydown = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    const target = event.target as HTMLElement;
    if (target.matches('input, textarea, select') || target.isContentEditable) return;
    const key = event.key.toLowerCase();
    if (event.shiftKey && key !== '+') return;
    if (key === 'arrowleft' || key === 'arrowright') {
      event.preventDefault();
      thumbnails.stepFocus(key === 'arrowleft' ? -1 : 1);
      return;
    }
    const control = ({
      a: panes[0].replace, b: panes[1].replace, '1': panes[0].shortlist, '2': panes[1].shortlist,
      '-': zoomOut, '+': zoomIn, '=': zoomIn, '0': fit, backspace: back,
    } as Record<string, HTMLButtonElement>)[key];
    if (!control) return;
    event.preventDefault();
    if (!event.repeat || control === zoomOut || control === zoomIn) control.click();
  };

  host.addEventListener('click', click);
  dialog.addEventListener('keydown', keydown);
  changeZoom(0);
  draw();
  back.focus({ preventScroll: true });
  return {
    draw,
    dispose() {
      thumbnails.dispose();
      paneSizes.disconnect();
      host.classList.remove('photo-compare-zoomed');
      panes.forEach(({ request }) => request.abort());
      host.removeEventListener('click', click);
      dialog.removeEventListener('keydown', keydown);
      host.replaceChildren();
    },
  };
}
