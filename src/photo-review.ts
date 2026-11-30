import { analyzePhotoStacks } from './desktop';
import { mountPhotoComparison } from './photo-comparison';
import { loadPhotoReviewPreview } from './photo-review-preview';
import type { Photo } from './project';

export interface PhotoReviewOptions {
  photos: readonly Photo[];
  shortlisted: readonly string[];
  initialPhotoId?: string;
  newPhotoIds?: readonly string[];
  isUnavailable: (id: string) => boolean;
  onChange: (state: { currentPhotoId: string; shortlisted: string[]; reviewedPhotoIds: string[] }) => void;
}

function reviewItems(photos: readonly Photo[], stacks: string[][]): Photo[][] {
  const byId = new Map(photos.map((photo) => [photo.id, photo]));
  const byMember = new Map<string, Photo[]>();
  for (const stack of stacks) {
    if (!Array.isArray(stack) || stack.length < 2 || new Set(stack).size !== stack.length) continue;
    if (stack.some((id) => !byId.has(id) || byMember.has(id))) continue;
    const frames = stack.map((id) => byId.get(id)!);
    stack.forEach((id) => byMember.set(id, frames));
  }
  return [...new Set(photos.map((photo) => byMember.get(photo.id) ?? [photo]))];
}

export function mountPhotoReview(dialog: HTMLDialogElement, options: PhotoReviewOptions) {
  const { photos, isUnavailable, onChange } = options;
  const shortlist = new Set(options.shortlisted);
  const newPhotos = new Set(options.newPhotoIds);
  const analysis = new AbortController();
  let items = reviewItems(photos, []);
  let index = Math.max(0, photos.findIndex(({ id }) => id === options.initialPhotoId));
  let frameIndex = 0;
  let singleFrame = false;
  let comparison: ReturnType<typeof mountPhotoComparison> | undefined;
  let request: AbortController | undefined;
  const activeItem = () => items[index];
  const current = () => activeItem()[frameIndex];
  const displayed = () => singleFrame ? current() : activeItem()[0];
  const review = dialog.querySelector<HTMLElement>('.photo-review')!;
  review.innerHTML = `
    <div class="photo-large"></div>
    <div class="photo-compare" hidden></div>
    <div class="photo-review-caption" aria-live="polite">
      <span data-photo-review-name></span>
      <span data-photo-review-frames hidden></span>
      <span class="photo-review-new" hidden>New</span>
      <span data-photo-review-position></span>
      <span data-photo-review-count></span>
      <span data-photo-review-new-count hidden></span>
      <span data-photo-review-analysis hidden>Looking for similar photos…</span>
    </div>
    <div class="modal-actions photo-review-actions">
      <button type="button" data-review-action="previous" aria-keyshortcuts="ArrowLeft">Previous <kbd aria-hidden="true">←</kbd></button>
      <button type="button" data-review-action="skip" aria-keyshortcuts="ArrowRight">Skip <kbd aria-hidden="true">→</kbd></button>
      <button type="button" data-review-action="close-stack" aria-keyshortcuts="Backspace" hidden>Back to stack <kbd aria-hidden="true">⌫</kbd></button>
      <button type="button" data-review-action="toggle" aria-keyshortcuts="T">Shortlist <kbd aria-hidden="true">T</kbd></button>
      <button type="button" class="primary" data-review-action="choose" aria-keyshortcuts="S">Add and advance <kbd aria-hidden="true">S</kbd></button>
      <button type="button" class="primary" data-review-action="open-stack" aria-keyshortcuts="C" hidden>Open stack <kbd aria-hidden="true">C</kbd></button>
    </div>`;

  const imageHost = review.querySelector<HTMLElement>('.photo-large')!;
  const compareHost = review.querySelector<HTMLElement>('.photo-compare')!;
  const actions = review.querySelector<HTMLElement>('.photo-review-actions')!;
  const name = review.querySelector<HTMLElement>('[data-photo-review-name]')!;
  const newLabel = review.querySelector<HTMLElement>('.photo-review-new')!;
  const newCount = review.querySelector<HTMLElement>('[data-photo-review-new-count]')!;
  const framesCount = review.querySelector<HTMLElement>('[data-photo-review-frames]')!;
  const previous = review.querySelector<HTMLButtonElement>('[data-review-action="previous"]')!;
  const skip = review.querySelector<HTMLButtonElement>('[data-review-action="skip"]')!;
  const toggle = review.querySelector<HTMLButtonElement>('[data-review-action="toggle"]')!;
  const choose = review.querySelector<HTMLButtonElement>('[data-review-action="choose"]')!;
  const openStack = review.querySelector<HTMLButtonElement>('[data-review-action="open-stack"]')!;
  const closeStack = review.querySelector<HTMLButtonElement>('[data-review-action="close-stack"]')!;

  function drawPhoto() {
    if (comparison) {
      comparison.draw();
      return;
    }
    request?.abort();
    const photo = displayed();
    request = new AbortController();
    loadPhotoReviewPreview(imageHost, photo, isUnavailable(photo.id), request.signal);
  }

  function drawControls() {
    const frames = activeItem();
    const photo = displayed();
    const stackCover = !singleFrame && frames.length > 1;
    const selected = shortlist.has(photo.id);
    const focused = document.activeElement;
    name.textContent = photo.name;
    name.hidden = !!comparison;
    imageHost.hidden = !!comparison;
    compareHost.hidden = !comparison;
    actions.hidden = !!comparison;
    dialog.classList.toggle('photo-review-comparing', !!comparison);
    review.querySelector('[data-photo-review-position]')!.textContent = `${index + 1} of ${items.length}`;
    review.querySelector('[data-photo-review-count]')!.textContent = `${shortlist.size} in Shortlist`;
    framesCount.hidden = frames.length === 1;
    framesCount.textContent = singleFrame && !comparison ? `Frame ${frameIndex + 1} of ${frames.length}` : `${frames.length} frames`;
    newLabel.hidden = stackCover ? !frames.some(({ id }) => newPhotos.has(id)) : !newPhotos.has(photo.id);
    newCount.hidden = newPhotos.size === 0;
    newCount.textContent = `${newPhotos.size} new ${newPhotos.size === 1 ? 'photo' : 'photos'}`;
    previous.disabled = singleFrame ? frameIndex === 0 : index === 0;
    previous.firstChild!.textContent = singleFrame ? 'Previous frame ' : 'Previous ';
    skip.disabled = singleFrame ? frameIndex === frames.length - 1 : index === items.length - 1;
    skip.firstChild!.textContent = singleFrame ? 'Next frame ' : 'Skip ';
    toggle.firstChild!.textContent = selected ? 'Remove from Shortlist ' : 'Add to Shortlist ';
    choose.firstChild!.textContent = selected ? 'Advance ' : skip.disabled ? 'Add to Shortlist ' : 'Add and advance ';
    choose.disabled = skip.disabled && selected;
    choose.hidden = stackCover;
    toggle.hidden = stackCover || (skip.disabled && !selected);
    openStack.hidden = frames.length < 2;
    closeStack.hidden = !singleFrame;
    if (focused instanceof HTMLButtonElement && actions.contains(focused) && focused.matches(':disabled, [hidden]')) {
      focusReviewAction();
    }
  }

  function focusReviewAction() {
    const button = !openStack.hidden && !singleFrame ? openStack : choose.disabled ? toggle : choose;
    button.focus({ preventScroll: true });
  }

  function change(reviewedPhotoIds: string[]) {
    reviewedPhotoIds.forEach((id) => newPhotos.delete(id));
    drawControls();
    onChange({ currentPhotoId: current().id, shortlisted: [...shortlist], reviewedPhotoIds });
  }

  function openComparison() {
    request?.abort();
    const initialFrame = singleFrame ? frameIndex : 0;
    compareHost.hidden = false;
    comparison = mountPhotoComparison(compareHost, activeItem(), initialFrame, {
      isUnavailable,
      isShortlisted: (id) => shortlist.has(id),
      onInspect(frame) {
        frameIndex = frame;
        change([]);
      },
      onChoose(frame) {
        frameIndex = frame;
        const { id } = current();
        if (!shortlist.delete(id)) shortlist.add(id);
        change([id]);
      },
      onClose() {
        comparison?.dispose();
        comparison = undefined;
        singleFrame = false;
        drawControls();
        drawPhoto();
        focusReviewAction();
        dialog.scrollTop = 0;
      },
    });
    drawControls();
    dialog.scrollTop = 0;
  }

  function act(action: string) {
    const frames = activeItem();
    const photo = displayed();
    const atCover = !singleFrame && frames.length > 1;
    if (action === 'open-stack') {
      openComparison();
      return;
    }
    if (action === 'close-stack') {
      singleFrame = false;
      if (photo !== displayed()) drawPhoto();
      drawControls();
      return;
    }
    if (action === 'choose' || action === 'toggle') {
      if (atCover) return;
      if (action !== 'toggle' || !shortlist.delete(photo.id)) shortlist.add(photo.id);
    } else if (action !== 'skip' && action !== 'previous') return;

    const reviewedPhotoIds = (atCover ? frames : [photo]).map(({ id }) => id);
    const direction = action === 'previous' ? -1 : action === 'toggle' ? 0 : 1;
    const position = singleFrame ? frameIndex : index;
    const length = singleFrame ? frames.length : items.length;
    const next = Math.max(0, Math.min(position + direction, length - 1));
    if (position === next && (action === 'skip' || action === 'previous')) return;
    if (singleFrame) frameIndex = next;
    else if (index !== next) {
      index = next;
      frameIndex = 0;
    }
    if (photo !== displayed()) drawPhoto();
    change(reviewedPhotoIds);
  }

  const click = (event: MouseEvent) => {
    const control = (event.target as Element).closest<HTMLElement>('[data-review-action]');
    if (control?.dataset.reviewAction) act(control.dataset.reviewAction);
  };

  const keydown = (event: KeyboardEvent) => {
    if (!dialog.open || event.altKey || event.shiftKey || event.isComposing) return;
    const target = event.target as HTMLElement;
    if (target.matches('input, textarea, select') || target.isContentEditable) return;
    if (event.ctrlKey || event.metaKey) {
      const finish = dialog.querySelector<HTMLButtonElement>('[data-action="finish-photo-import"]');
      if (!finish || event.key !== 'Enter') return;
      event.preventDefault();
      if (!event.repeat) finish.click();
      return;
    }
    if (comparison) return;
    const control = ({
      arrowleft: previous, arrowright: skip, s: choose, t: toggle, c: openStack, backspace: closeStack,
    } as Record<string, HTMLButtonElement>)[event.key.toLowerCase()];
    if (!control || control.hidden || control.disabled) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat || control === previous || control === skip) control.click();
  };

  review.addEventListener('click', click);
  dialog.addEventListener('keydown', keydown);
  drawControls();
  drawPhoto();
  focusReviewAction();
  if (photos.length > 1) {
    const status = review.querySelector<HTMLElement>('[data-photo-review-analysis]')!;
    status.hidden = false;
    void analyzePhotoStacks(photos, analysis.signal).then((stacks) => {
      if (analysis.signal.aborted || !dialog.open || !Array.isArray(stacks) || !stacks.length) return;
      const anchor = current();
      items = reviewItems(photos, stacks);
      index = items.findIndex((item) => item.includes(anchor));
      frameIndex = activeItem().indexOf(anchor);
      singleFrame = frameIndex > 0;
      drawControls();
    }).catch(() => {}).finally(() => {
      status.hidden = true;
    });
  }
  return {
    drawPhoto,
    dispose() {
      analysis.abort();
      request?.abort();
      comparison?.dispose();
      review.removeEventListener('click', click);
      dialog.removeEventListener('keydown', keydown);
    },
  };
}
