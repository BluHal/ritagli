import { photoImage } from './desktop';
import type { Photo } from './project';

export interface PhotoReviewOptions {
  photos: readonly Photo[];
  shortlisted: readonly string[];
  initialPhotoId?: string;
  newPhotoIds?: readonly string[];
  isUnavailable: (id: string) => boolean;
  onChange: (state: { currentPhotoId: string; shortlisted: string[]; reviewedPhotoId: string }) => void;
}

export function mountPhotoReview(dialog: HTMLDialogElement, options: PhotoReviewOptions) {
  const { photos, isUnavailable, onChange } = options;
  const shortlist = new Set(options.shortlisted);
  const newPhotos = new Set(options.newPhotoIds);
  let index = Math.max(0, photos.findIndex(({ id }) => id === options.initialPhotoId));
  let request: AbortController | undefined;
  const review = dialog.querySelector<HTMLElement>('.photo-review')!;
  review.innerHTML = `
    <div class="photo-large"></div>
    <div class="photo-review-caption" aria-live="polite">
      <span data-photo-review-name></span>
      <span class="photo-review-new" hidden>New</span>
      <span data-photo-review-position></span>
      <span data-photo-review-count></span>
      <span data-photo-review-new-count hidden></span>
    </div>
    <div class="modal-actions photo-review-actions">
      <button type="button" data-review-action="previous" aria-keyshortcuts="ArrowLeft">Previous <kbd aria-hidden="true">←</kbd></button>
      <button type="button" data-review-action="skip" aria-keyshortcuts="ArrowRight">Skip <kbd aria-hidden="true">→</kbd></button>
      <button type="button" data-review-action="toggle"></button>
      <button type="button" class="primary" data-review-action="choose" aria-keyshortcuts="S">Add and advance <kbd aria-hidden="true">S</kbd></button>
    </div>`;

  const imageHost = review.querySelector<HTMLElement>('.photo-large')!;
  const newLabel = review.querySelector<HTMLElement>('.photo-review-new')!;
  const newCount = review.querySelector<HTMLElement>('[data-photo-review-new-count]')!;
  const previous = review.querySelector<HTMLButtonElement>('[data-review-action="previous"]')!;
  const skip = review.querySelector<HTMLButtonElement>('[data-review-action="skip"]')!;
  const toggle = review.querySelector<HTMLButtonElement>('[data-review-action="toggle"]')!;
  const choose = review.querySelector<HTMLButtonElement>('[data-review-action="choose"]')!;

  function drawPhoto() {
    request?.abort();
    const photo = photos[index];
    if (isUnavailable(photo.id)) {
      imageHost.textContent = 'Original unavailable';
      return;
    }
    request = new AbortController();
    const { signal } = request;
    imageHost.textContent = 'Opening photo…';
    void photoImage(photo, 1600, signal).then((image) => {
      if (signal.aborted) return;
      image.alt = photo.name;
      imageHost.replaceChildren(image);
    }).catch(() => {
      if (!signal.aborted) imageHost.textContent = 'Could not open this photo.';
    });
  }

  function drawControls() {
    const photo = photos[index];
    const selected = shortlist.has(photo.id);
    review.querySelector('[data-photo-review-name]')!.textContent = photo.name;
    review.querySelector('[data-photo-review-position]')!.textContent = `${index + 1} of ${photos.length}`;
    review.querySelector('[data-photo-review-count]')!.textContent = `${shortlist.size} in Shortlist`;
    newLabel.hidden = !newPhotos.has(photo.id);
    newCount.hidden = newPhotos.size === 0;
    newCount.textContent = `${newPhotos.size} new ${newPhotos.size === 1 ? 'photo' : 'photos'}`;
    previous.disabled = index === 0;
    skip.disabled = index === photos.length - 1;
    toggle.textContent = selected ? 'Remove from Shortlist' : 'Add to Shortlist';
    choose.firstChild!.textContent = selected ? 'Advance ' : skip.disabled ? 'Add to Shortlist ' : 'Add and advance ';
    choose.disabled = skip.disabled && selected;
    toggle.hidden = skip.disabled && !selected;
  }

  function act(action: string) {
    const previousIndex = index;
    const id = photos[index].id;
    if (action === 'previous') index = Math.max(index - 1, 0);
    else if (action === 'skip') index = Math.min(index + 1, photos.length - 1);
    else if (action === 'choose') {
      shortlist.add(id);
      index = Math.min(index + 1, photos.length - 1);
    } else if (action === 'toggle') {
      if (!shortlist.delete(id)) shortlist.add(id);
    } else return;
    if (index === previousIndex && (action === 'skip' || action === 'previous')) return;
    newPhotos.delete(id);
    if (index !== previousIndex) drawPhoto();
    const focused = document.activeElement;
    drawControls();
    if (focused instanceof HTMLButtonElement && focused.matches(':disabled, [hidden]')) {
      (choose.disabled ? toggle : choose).focus({ preventScroll: true });
    }
    onChange({ currentPhotoId: photos[index].id, shortlisted: [...shortlist], reviewedPhotoId: id });
  }

  const click = (event: MouseEvent) => {
    const control = (event.target as Element).closest<HTMLElement>('[data-review-action]');
    if (control?.dataset.reviewAction) act(control.dataset.reviewAction);
  };

  const keydown = (event: KeyboardEvent) => {
    if (!dialog.open || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if ((event.target as HTMLElement).matches('input, textarea, select, [contenteditable]')) return;
    const action = event.key === 'ArrowLeft' ? 'previous'
      : event.key === 'ArrowRight' ? 'skip'
      : event.key.toLowerCase() === 's' ? 'choose' : undefined;
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    if (!(event.repeat && action === 'choose')) act(action);
  };

  review.addEventListener('click', click);
  dialog.addEventListener('keydown', keydown);
  drawControls();
  drawPhoto();
  (choose.disabled ? toggle : choose).focus({ preventScroll: true });
  return {
    drawPhoto,
    dispose() {
      request?.abort();
      review.removeEventListener('click', click);
      dialog.removeEventListener('keydown', keydown);
    },
  };
}
