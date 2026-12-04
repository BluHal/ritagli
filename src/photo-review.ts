import { photoReviewSession } from './photo-review-session';
import type { ReviewProgress } from './photo-review-session';
import { analyzePhotoStacks } from './desktop';
import { mountPhotoComparison } from './photo-comparison';
import { loadPhotoReviewPreview } from './photo-review-preview';
import { mountPhotoReviewStrip } from './photo-review-strip';
import type { Photo } from './project';
import { icon } from './ui-icons';

export interface PhotoReviewOptions {
  photos: readonly Photo[];
  shortlisted: readonly string[];
  initialPhotoId?: string;
  newPhotoIds?: readonly string[];
  isUnavailable: (id: string) => boolean;
  onChange: (state: ReviewProgress) => void;
}

export function mountPhotoReview(dialog: HTMLDialogElement, options: PhotoReviewOptions) {
  const { photos, isUnavailable, onChange } = options;
  const session = photoReviewSession(options);
  const analysis = new AbortController();
  let stackStrip: ReturnType<typeof mountPhotoReviewStrip> | undefined;
  let stripFrames: Photo[] | undefined;
  let comparison: ReturnType<typeof mountPhotoComparison> | undefined;
  let request: AbortController | undefined;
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
    <div class="photo-review-filmstrip" data-stack-filmstrip hidden>
      <div class="photo-review-filmstrip-heading">
        <strong>Photo Stack</strong>
        <span data-stack-count aria-live="polite"></span>
      </div>
      <div class="photo-review-strip" role="group" aria-label="Preview stack frames"
        aria-description="Use the arrow keys to browse. Press Enter to preview the focused frame."></div>
    </div>
    <div class="modal-actions photo-review-actions">
      <button type="button" class="photo-control" data-review-action="previous" aria-keyshortcuts="ArrowLeft" title="Left arrow">
        ${icon('back')}<span></span>
      </button>
      <button type="button" class="photo-control" data-review-action="skip" aria-keyshortcuts="ArrowRight" title="Right arrow">
        <span></span>${icon('forward')}
      </button>
      <button type="button" class="photo-control" data-review-action="close-stack" aria-keyshortcuts="Backspace" title="Backspace" hidden>
        ${icon('back')} Back to stack
      </button>
      <button type="button" class="photo-control review-bookmark" data-review-action="toggle" aria-keyshortcuts="T" title="T">
        ${icon('bookmark')}<span></span>
      </button>
      <button type="button" class="photo-control primary" data-review-action="choose" aria-keyshortcuts="S" title="S">
        <span></span><kbd aria-hidden="true">S</kbd>
      </button>
      <button type="button" class="photo-control primary" data-review-action="open-stack" aria-keyshortcuts="C" title="C" hidden>
        ${icon('compare')} Compare frames <kbd aria-hidden="true">C</kbd>
      </button>
    </div>`;

  const imageHost = review.querySelector<HTMLElement>('.photo-large')!;
  const compareHost = review.querySelector<HTMLElement>('.photo-compare')!;
  const actions = review.querySelector<HTMLElement>('.photo-review-actions')!;
  const stackFilmstrip = review.querySelector<HTMLElement>('[data-stack-filmstrip]')!;
  const stackCount = review.querySelector<HTMLElement>('[data-stack-count]')!;
  const strip = stackFilmstrip.querySelector<HTMLElement>('.photo-review-strip')!;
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
    const { photo } = session.state;
    request = new AbortController();
    loadPhotoReviewPreview(imageHost, photo, isUnavailable(photo.id), request.signal);
  }

  function drawControls() {
    const { frames, photo, atCover: stackCover, selected, coverFrame, frameIndex, index, total,
      singleFrame, shortlistSize, isNew, newCount: newPhotoCount, atStart, atEnd } = session.state;
    const focused = document.activeElement;
    name.textContent = photo.name;
    name.hidden = !!comparison;
    imageHost.hidden = !!comparison;
    compareHost.hidden = !comparison;
    actions.hidden = !!comparison;
    dialog.classList.toggle('photo-review-comparing', !!comparison);
    const showStrip = stackCover && !comparison;
    dialog.classList.toggle('photo-review-stack', showStrip);
    stackFilmstrip.hidden = !showStrip;
    if (showStrip) {
      if (stripFrames !== frames) {
        stackStrip?.dispose();
        stackStrip = mountPhotoReviewStrip(strip, frames, isUnavailable, coverFrame);
        stripFrames = frames;
      }
      stackStrip!.draw((index) => ({
        active: index === coverFrame,
        shortlisted: session.isShortlisted(frames[index].id),
      }));
      const stackShortlisted = frames.filter(({ id }) => session.isShortlisted(id)).length;
      stackCount.textContent = `${stackShortlisted} of ${frames.length} shortlisted`;
    } else if (!comparison && stackStrip) {
      stackStrip.dispose();
      stackStrip = undefined;
      stripFrames = undefined;
    }
    review.querySelector('[data-photo-review-position]')!.textContent = `${index + 1} of ${total}`;
    review.querySelector('[data-photo-review-count]')!.textContent = `${shortlistSize} in Shortlist`;
    framesCount.hidden = frames.length === 1;
    framesCount.textContent = singleFrame && !comparison ? `Frame ${frameIndex + 1} of ${frames.length}` : `${frames.length} frames`;
    newLabel.hidden = !!comparison || !isNew;
    newCount.hidden = newPhotoCount === 0;
    newCount.textContent = `${newPhotoCount} new ${newPhotoCount === 1 ? 'photo' : 'photos'}`;
    previous.disabled = atStart;
    previous.querySelector('span')!.textContent = singleFrame ? 'Previous frame' : 'Previous';
    skip.disabled = atEnd;
    skip.querySelector('span')!.textContent = singleFrame ? 'Next frame' : 'Skip';
    toggle.querySelector('span')!.textContent = selected ? 'Remove from Shortlist' : 'Add to Shortlist';
    choose.querySelector('span')!.textContent = selected ? 'Advance' : skip.disabled ? 'Add to Shortlist' : 'Add and advance';
    choose.disabled = skip.disabled && selected;
    choose.hidden = stackCover;
    toggle.hidden = !stackCover && skip.disabled && !selected;
    toggle.setAttribute('aria-pressed', String(selected));
    openStack.hidden = frames.length < 2;
    closeStack.hidden = !singleFrame;
    if (focused instanceof HTMLButtonElement && actions.contains(focused) && focused.matches(':disabled, [hidden]')) {
      focusReviewAction();
    }
  }

  function focusReviewAction() {
    const button = !openStack.hidden && !session.state.singleFrame ? openStack : choose.disabled ? toggle : choose;
    button.focus({ preventScroll: true });
  }

  function change(progress: ReviewProgress) {
    drawControls();
    onChange(progress);
  }

  function openComparison() {
    request?.abort();
    const { frames, singleFrame, frameIndex, coverFrame } = session.state;
    const initialFrame = singleFrame ? frameIndex : coverFrame;
    compareHost.hidden = false;
    comparison = mountPhotoComparison(compareHost, frames, initialFrame, {
      isUnavailable,
      isShortlisted: session.isShortlisted,
      onInspect: frame => change(session.inspect(frame)),
      onChoose: frame => change(session.inspect(frame, true)),
      onClose() {
        comparison?.dispose();
        comparison = undefined;
        session.returnToCover();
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
    if (action === 'open-stack') {
      openComparison();
      return;
    }
    const { photo } = session.state;
    if (action === 'close-stack') {
      session.returnToCover();
      if (photo !== session.state.photo) drawPhoto();
      drawControls();
      return;
    }
    const progress = session.act(action);
    if (!progress) return;
    if (photo !== session.state.photo) drawPhoto();
    change(progress);
  }

  const click = (event: MouseEvent) => {
    const control = (event.target as Element).closest<HTMLElement>('[data-review-action]');
    if (control?.dataset.reviewAction) act(control.dataset.reviewAction);
    const tile = (event.target as Element).closest<HTMLButtonElement>('[data-review-frame]');
    if (!tile || !strip.contains(tile)) return;
    const next = Number(tile.dataset.reviewFrame);
    stackStrip?.moveFocus(next);
    const progress = session.selectCover(next);
    if (!progress) return;
    drawPhoto();
    change(progress);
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
    if (strip.contains(target) && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      stackStrip?.stepFocus(event.key === 'ArrowLeft' ? -1 : 1);
      return;
    }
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
      const { photo } = session.state;
      session.regroup(stacks);
      if (photo !== session.state.photo) drawPhoto();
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
      stackStrip?.dispose();
      review.removeEventListener('click', click);
      dialog.removeEventListener('keydown', keydown);
    },
  };
}
