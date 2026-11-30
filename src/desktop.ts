import { isClip, videoPoster } from './video';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open, save } from '@tauri-apps/plugin-dialog';
import type { Library, Photo } from './project';

export const files = {
  pickPhotos: () => open({ multiple: true, filters: [{ name: 'Photos and clips', extensions: ['jpg', 'jpeg', 'png', 'mp4'] }] }),
  pickFolder: () => open({ directory: true }),
  scanImportCandidates: (paths: string[]) => invoke<Photo[]>('scan_import_candidates', { paths }),
  onDrop: (receive: (paths: string[]) => void) => getCurrentWebview().onDragDropEvent(({ payload }) => {
    if (payload.type === 'drop') receive(payload.paths);
  }),
  onFocus: (refresh: () => void) => getCurrentWindow().listen('tauri://focus', refresh),
  onClose: (savePending: () => Promise<boolean> | undefined) => {
    const window = getCurrentWindow();
    return window.onCloseRequested(async (event) => {
      const pending = savePending();
      if (!pending) return;
      event.preventDefault();
      if (await pending) await window.destroy();
    });
  },
  load: () => invoke<Library | null>('load_library'),
  save: (library: Library) => invoke<void>('save_library', { library }),
  missing: (photos: Photo[]) => invoke<string[]>('missing_photos', { photos }),
  relink: (folder: string, photos: Photo[]) => invoke<{ photos: Photo[]; ambiguous: number }>('relink_photos', { folder, photos }),
  export: (folder: string, slides: number[][]) =>
    invoke<void>('export_slides', { folder, slides }),
  copyPhotos: (folder: string, folderName: string, photos: Photo[]) =>
    invoke<{ folder: string | null; copied: number; skipped: number }>('copy_photos', { folder, folderName, photos }),
  revealExportFolder: (folder: string) => invoke<void>('reveal_export_folder', { folder }),
  openProject: () => open({ filters: [{ name: 'Ritagli project', extensions: ['carousel'] }] }),
  saveProject: (name: string) => save({ defaultPath: `${name.replace(/[\\/:*?"<>|]/g, '-')}.carousel`, filters: [
    { name: 'Ritagli project', extensions: ['carousel'] },
  ] }),
  readProject: (path: string) => invoke<unknown>('read_project', { path }),
  writeProject: (path: string, project: unknown) => invoke<void>('write_project', { path, project }),
};

let lastAnalysisId = 0;

export async function analyzePhotoStacks(photos: readonly Photo[], signal: AbortSignal): Promise<string[][]> {
  const jobId = lastAnalysisId = Math.max(Date.now(), lastAnalysisId + 1);
  const cancel = () => void invoke('cancel_photo_stack_analysis', { jobId }).catch(() => {});
  signal.addEventListener('abort', cancel, { once: true });
  try {
    return await invoke('analyze_photo_stacks', { photos, jobId });
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

const cache = new Map<string, Promise<HTMLImageElement>>();
const queue = new Set<() => void>();
const interactiveQueue = new Set<() => void>();
const thumbnailSize = 320;
const editorPhotoSize = 1250;
let running = 0;

async function loadImage(photo: Photo, size?: number) {
  if (isClip(photo)) return videoPoster(photo, size);
  const bytes = await invoke<ArrayBuffer>('photo_image', { photo, size });
  const url = URL.createObjectURL(new Blob([bytes]));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function cachedImage(key: string) {
  const previous = cache.get(key);
  if (previous) {
    cache.delete(key);
    cache.set(key, previous);
  }
  return previous;
}

function imageKey(photo: Photo, size: number) {
  return JSON.stringify([photo.path, photo.modified, size]);
}

function startQueuedImages() {
  for (const start of interactiveQueue) {
    // Leave an extra slot for an explicit placement or the current picker image.
    if (running >= 5) break;
    interactiveQueue.delete(start);
    start();
  }
  for (const start of queue) {
    if (running >= 4) break;
    queue.delete(start);
    start();
  }
}

export function photoImage(photo: Photo, size?: number, signal?: AbortSignal, interactive = false): Promise<HTMLImageElement> {
  if (signal?.aborted) return Promise.reject(signal.reason);
  const key = size ? imageKey(photo, size) : undefined;
  const cached = key && cachedImage(key);
  if (cached) return cached;
  const requests = interactive ? interactiveQueue : queue;

  return new Promise((resolve, reject) => {
    const cancel = () => {
      requests.delete(start);
      reject(signal?.reason);
    };
    const start = () => {
      signal?.removeEventListener('abort', cancel);
      const previous = key && cachedImage(key);
      if (previous) {
        resolve(previous);
        return;
      }
      running++;
      const result = loadImage(photo, size);
      if (key) {
        cache.set(key, result);
        if (cache.size > 120) {
          const oldest = cache.keys().next().value;
          if (oldest) cache.delete(oldest);
        }
      }
      void result.then(resolve, (error) => {
        if (key && cache.get(key) === result) cache.delete(key);
        reject(error);
      }).finally(() => {
        running--;
        startQueuedImages();
      });
    };
    requests.add(start);
    signal?.addEventListener('abort', cancel, { once: true });
    startQueuedImages();
  });
}

export async function displayPhoto(
  photo: Photo, showThumbnail: (image: HTMLImageElement) => void, signal: AbortSignal, keepThumbnail = false,
) {
  const primary = photoImage(photo, editorPhotoSize, signal, true);
  const fallback = new AbortController();
  const cancelFallback = () => fallback.abort();
  signal.addEventListener('abort', cancelFallback, { once: true });
  const show = (thumbnail: Promise<HTMLImageElement>) => {
    void thumbnail.then(image => {
      if (!signal.aborted && !fallback.signal.aborted) showThumbnail(image);
    }).catch(() => {});
  };
  const cached = cachedImage(imageKey(photo, thumbnailSize));
  let delay: ReturnType<typeof setTimeout> | undefined;
  if (cached && keepThumbnail) show(cached);
  else delay = setTimeout(() => show(photoImage(photo, thumbnailSize, fallback.signal, true)), 120);

  try {
    return await primary;
  } finally {
    clearTimeout(delay);
    cancelFallback();
    signal.removeEventListener('abort', cancelFallback);
  }
}
