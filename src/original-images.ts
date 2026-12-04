import { loadPhotoBytes } from './desktop';
import type { Photo } from './project';
import { isClip, videoPoster } from './video';

const cache = new Map<string, Promise<HTMLImageElement>>();
const mountSources = new WeakMap<HTMLImageElement, Blob | Promise<string>>();
const queue = new Set<() => void>();
const interactiveQueue = new Set<() => void>();
const thumbnailSize = 320;
const editorPhotoSize = 1250;
let running = 0;

async function loadImage(photo: Photo, size?: number) {
  if (isClip(photo)) return videoPoster(photo, size);
  const bytes = await loadPhotoBytes(photo, size);
  const blob = new Blob([bytes]);
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (size) mountSources.set(image, blob);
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
  if (cached) {
    if (!signal) return cached;
    return new Promise((resolve, reject) => {
      const cancel = () => reject(signal.reason);
      signal.addEventListener('abort', cancel, { once: true });
      void cached.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel));
    });
  }
  const requests = interactive ? interactiveQueue : queue;

  return new Promise((resolve, reject) => {
    const cancel = () => {
      requests.delete(start);
      reject(signal?.reason);
    };
    const start = () => {
      const previous = key && cachedImage(key);
      if (previous) {
        void previous.then(resolve, reject).finally(() => signal?.removeEventListener('abort', cancel));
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
        signal?.removeEventListener('abort', cancel);
        running--;
        startQueuedImages();
      });
    };
    requests.add(start);
    signal?.addEventListener('abort', cancel, { once: true });
    startQueuedImages();
  });
}

/** The cached image is a drawing source. Each DOM consumer owns its own element. */
export async function mountablePhotoImage(photo: Photo, size: number, signal?: AbortSignal) {
  const cached = await photoImage(photo, size, signal);
  signal?.throwIfAborted();
  let source = mountSources.get(cached);
  if (source instanceof Blob) {
    const blob = source;
    source = new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    }).catch(error => {
      mountSources.set(cached, blob);
      throw error;
    });
    mountSources.set(cached, source);
  }
  const url = source ? await source : cached.src;
  signal?.throwIfAborted();
  const image = new Image();
  image.src = url;
  await image.decode();
  signal?.throwIfAborted();
  return image;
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
