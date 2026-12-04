import { mountablePhotoImage } from './original-images';
import type { Photo } from './project';

export function loadPhotoReviewPreview(
  target: HTMLElement,
  photo: Photo,
  unavailable: boolean,
  signal: AbortSignal,
  render = (image: HTMLImageElement) => target.replaceChildren(image),
) {
  if (unavailable) {
    target.textContent = 'Original unavailable';
    return;
  }
  target.textContent = 'Opening photo…';
  void mountablePhotoImage(photo, 1600, signal).then((image) => {
    if (signal.aborted) return;
    image.alt = photo.name;
    render(image);
  }).catch(() => {
    if (!signal.aborted) target.textContent = 'Could not open this photo.';
  });
}
