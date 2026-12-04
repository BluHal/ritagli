import type { Album, Library, Photo } from './project.ts';
import { isClip } from './video.ts';

export function createAlbum(library: Library, name: string) {
  const album: Album = { id: crypto.randomUUID(), name, photos: [] };
  library.albums.push(album);
  return album;
}

export function commitPhotoImport(
  library: Library,
  candidates: readonly Photo[],
  { album: destination, newName }: { album?: Album; newName?: string },
  shortlisted?: ReadonlySet<string>,
) {
  const album = newName ? createAlbum(library, newName) : destination;
  const byPath = new Map(library.photos.map(photo => [photo.path, photo]));
  const ids = new Set(library.photos.map(photo => photo.id));
  const added: Photo[] = [];
  const members = new Set(album?.photos);
  const shortlist = new Set(album?.shortlist);
  const previousShortlistSize = shortlist.size;
  const included = new Set<string>();
  const suggestions = new Map<string, Photo>();

  for (const candidate of candidates) {
    let entry = byPath.get(candidate.path);
    if (!entry) {
      entry = ids.has(candidate.id) ? { ...candidate, id: crypto.randomUUID() } : candidate;
      byPath.set(entry.path, entry);
      ids.add(entry.id);
      added.push(entry);
    }
    const selected = shortlisted?.has(candidate.id);
    if (!shortlisted || selected || isClip(entry)) {
      included.add(entry.id);
      suggestions.set(entry.id, entry);
    }
    if (selected) shortlist.add(entry.id);
  }

  const memberships = album ? [...included].filter(id => !members.has(id)).length : 0;
  const shortlistChanged = !!album && shortlist.size !== previousShortlistSize;
  if (album) {
    album.photos = [...new Set([...members, ...included])];
    if (shortlistChanged) album.shortlist = [...shortlist];
  }
  for (const photo of added) library.photos.push(photo);

  return {
    album, added, memberships, reused: candidates.length - added.length,
    albumEntries: included.size, placementEntries: [...suggestions.values()],
    changed: !!(added.length || memberships || shortlistChanged || newName),
  };
}
