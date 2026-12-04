import type { Photo } from './project';

export interface ReviewProgress {
  currentPhotoId: string;
  shortlisted: string[];
  reviewedPhotoIds: string[];
}

interface ReviewOptions {
  photos: readonly Photo[];
  shortlisted: readonly string[];
  initialPhotoId?: string;
  newPhotoIds?: readonly string[];
}

function reviewItems(photos: readonly Photo[], stacks: readonly unknown[]): Photo[][] {
  const byId = new Map(photos.map(photo => [photo.id, photo]));
  const byMember = new Map<string, Photo[]>();
  for (const stack of stacks) {
    if (!Array.isArray(stack) || stack.length < 2 || new Set(stack).size !== stack.length) continue;
    if (stack.some(id => !byId.has(id) || byMember.has(id))) continue;
    const frames = stack.map(id => byId.get(id)!);
    for (const id of stack) byMember.set(id, frames);
  }
  return [...new Set(photos.map(photo => byMember.get(photo.id) ?? [photo]))];
}

export function photoReviewSession({ photos, shortlisted, initialPhotoId, newPhotoIds }: ReviewOptions) {
  const shortlist = new Set(shortlisted);
  const newPhotos = new Set(newPhotoIds);
  let items = reviewItems(photos, []);
  let index = Math.max(0, photos.findIndex(({ id }) => id === initialPhotoId));
  let frameIndex = 0;
  let singleFrame = false;
  let coverFrame = 0;
  const activeItem = () => items[index];
  const current = () => activeItem()[frameIndex];
  const displayed = () => singleFrame ? current() : activeItem()[coverFrame];
  const atCover = () => !singleFrame && activeItem().length > 1;

  function progress(reviewedPhotoIds: string[]): ReviewProgress {
    for (const id of reviewedPhotoIds) newPhotos.delete(id);
    return { currentPhotoId: current().id, shortlisted: [...shortlist], reviewedPhotoIds };
  }

  function toggle(id: string) {
    if (!shortlist.delete(id)) shortlist.add(id);
  }

  return {
    get state() {
      const frames = activeItem();
      const photo = displayed();
      return {
        frames, photo, index, total: items.length, frameIndex, singleFrame, coverFrame,
        atCover: atCover(), selected: shortlist.has(photo.id), shortlistSize: shortlist.size,
        isNew: newPhotos.has(photo.id), newCount: newPhotos.size,
        atStart: singleFrame ? frameIndex === 0 : index === 0,
        atEnd: singleFrame ? frameIndex === frames.length - 1 : index === items.length - 1,
      };
    },
    isShortlisted: (id: string) => shortlist.has(id),
    regroup(stacks: readonly unknown[]) {
      const anchor = current();
      items = reviewItems(photos, stacks);
      index = items.findIndex(item => item.includes(anchor));
      frameIndex = activeItem().indexOf(anchor);
      singleFrame = frameIndex > 0;
      coverFrame = 0;
    },
    selectCover(frame: number) {
      if (coverFrame === frame) return;
      coverFrame = frameIndex = frame;
      return progress([]);
    },
    inspect(frame: number, choose = false) {
      frameIndex = frame;
      if (!choose) return progress([]);
      const { id } = current();
      toggle(id);
      return progress([id]);
    },
    returnToCover() {
      singleFrame = false;
    },
    act(action: string) {
      const frames = activeItem();
      const photo = displayed();
      const cover = atCover();
      if (action === 'choose' || action === 'toggle') {
        if (cover && action === 'choose') return;
        if (cover) frameIndex = coverFrame;
        if (action === 'toggle') toggle(photo.id);
        else shortlist.add(photo.id);
      } else if (action !== 'skip' && action !== 'previous') return;

      const reviewed = (cover && action !== 'toggle' ? frames : [photo]).map(({ id }) => id);
      const direction = action === 'previous' ? -1 : action === 'toggle' ? 0 : 1;
      const position = singleFrame ? frameIndex : index;
      const length = singleFrame ? frames.length : items.length;
      const next = Math.max(0, Math.min(position + direction, length - 1));
      if (position === next && (action === 'skip' || action === 'previous')) return;
      if (singleFrame) frameIndex = next;
      else if (index !== next) {
        index = next;
        frameIndex = coverFrame = 0;
      }
      return progress(reviewed);
    },
  };
}
