import { containingGrid, gridCells } from './project.ts';
import type { Composition, Frame, Library, Photo } from './project.ts';
import { isClip } from './video.ts';

export type AlbumView = 'full' | 'shortlist';
export type PhotoBrowseOptions = { query: string; filter: string; sort: string };
export const defaultPhotoBrowseOptions: PhotoBrowseOptions = { query: '', filter: 'all', sort: 'modified-desc' };

export function browsePhotos(
  source: Photo[], { query, filter, sort }: PhotoBrowseOptions, favorites: readonly string[], missing: ReadonlySet<string>,
) {
  const search = query.trim().toLocaleLowerCase();
  const favoriteIds = new Set(favorites);
  return source.filter(photo => {
    if (search && !photo.name.toLocaleLowerCase().includes(search)) return false;
    if (filter === 'favorites') return favoriteIds.has(photo.id);
    if (filter === 'missing') return missing.has(photo.id);
    return true;
  }).sort((a, b) => {
    const name = a.name.localeCompare(b.name, undefined, { numeric: true });
    if (sort === 'name-asc') return name;
    if (sort === 'name-desc') return -name;
    return (sort === 'modified-asc' ? a.modified - b.modified : b.modified - a.modified) || name;
  });
}

export function placementResults(
  library: Library, index: ReadonlyMap<string, Photo>, missing: ReadonlySet<string>,
  scope: PhotoBrowseOptions & { albumId: string; albumView: AlbumView }, importedIds: readonly string[] = [],
) {
  const album = library.albums.find(item => item.id === scope.albumId);
  const inShortlist = !!album && scope.albumView === 'shortlist';
  const shortlist = new Set(inShortlist ? album.shortlist : undefined);
  const members = new Set(album?.photos);
  const scoped = album ? Array.from(members).flatMap(id => {
    const photo = index.get(id);
    return photo && (!inShortlist || (shortlist.has(id) && !isClip(photo))) ? [photo] : [];
  }) : library.photos;
  const available = scoped.filter(({ id }) => !missing.has(id));
  const shown = browsePhotos(available, scope, library.favorites, missing);
  const shownIds = new Set(shown.map(({ id }) => id));
  const extra = Array.from(new Set(importedIds)).flatMap(id => {
    const photo = index.get(id);
    return photo && !missing.has(id) && !shownIds.has(id) ? [photo] : [];
  });
  return { album, inShortlist, scoped, available, shown, shownIds, extra };
}

export function batchFillPlan(composition: Composition, active: Frame) {
  if (active.photoId) return;
  const grid = containingGrid(composition, active);
  if (!grid) return;
  const cells = gridCells(grid);
  const readingOrder = [...cells].sort((a, b) => a.y - b.y || a.x - b.x);
  const start = readingOrder.findIndex(({ frame }) => frame === active);
  if (start < 0) return;
  const targets = readingOrder.slice(start).filter(({ frame }) => !frame.photoId);
  return { cells, targets };
}

type BatchPlan = NonNullable<ReturnType<typeof batchFillPlan>>;
export type BatchFill = { plan: BatchPlan; selected: string[] };

export function sameBatchDestinations(previous: BatchPlan, next: BatchPlan) {
  return previous.targets.length === next.targets.length && previous.targets.every(({ frame, number, x, y, width, height }, index) => {
    const target = next.targets[index];
    return frame.id === target.frame.id && number === target.number && x === target.x && y === target.y
      && width === target.width && height === target.height;
  });
}

export function reconcileBatchSelection(
  batch: BatchFill, photos: ReadonlyMap<string, Photo>, missing: ReadonlySet<string>, capacity = batch.plan.targets.length,
) {
  return batch.selected.filter(id => photos.has(id) && !missing.has(id)).slice(0, capacity);
}

export function toggleBatchPhoto(batch: BatchFill, photoId: string, photos: ReadonlyMap<string, Photo>, missing: ReadonlySet<string>) {
  if (!photos.has(photoId) || missing.has(photoId)) return;
  if (batch.selected.includes(photoId)) return batch.selected.filter(id => id !== photoId);
  if (batch.selected.length < batch.plan.targets.length) return [...batch.selected, photoId];
}
