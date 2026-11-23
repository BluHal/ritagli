import { Channel, invoke } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { confirm, open, save } from '@tauri-apps/plugin-dialog';
import type { Library, Photo } from './project';

export const files = {
  pickPhotos: () => open({ multiple: true, filters: [{ name: 'Photos', extensions: ['jpg', 'jpeg', 'png'] }] }),
  pickFolder: () => open({ directory: true }),
  import: async (paths: string[], receive: (photos: Photo[]) => void) => {
    const photos = await invoke<Photo[]>('import_photos', { paths, batches: new Channel(receive) });
    receive(photos);
  },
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
  confirmExport: (empty: number) => confirm(
    `${empty} photo ${empty === 1 ? 'slot is' : 'slots are'} empty. Export the visible composition anyway?`,
    { title: 'Export slides', kind: 'warning', okLabel: 'Export anyway' },
  ),
  openProject: () => open({ filters: [{ name: 'Contact Sheet project', extensions: ['carousel'] }] }),
  saveProject: (name: string) => save({ defaultPath: `${name.replace(/[\\/:*?"<>|]/g, '-')}.carousel`, filters: [
    { name: 'Contact Sheet project', extensions: ['carousel'] },
  ] }),
  readProject: (path: string) => invoke<unknown>('read_project', { path }),
  writeProject: (path: string, project: unknown) => invoke<void>('write_project', { path, project }),
};

const cache = new Map<string, Promise<HTMLImageElement>>();
const queue: (() => void)[] = [];
let running = 0;

async function imageUrl(photo: Photo, size?: number) {
  const bytes = await invoke<ArrayBuffer>('photo_image', { photo, size });
  return URL.createObjectURL(new Blob([bytes]));
}

export function photoImage(photo: Photo, size?: number): Promise<HTMLImageElement> {
  const key = JSON.stringify([photo.path, size]);
  const previous = size && cache.get(key);
  if (previous) {
    cache.delete(key);
    cache.set(key, previous);
    return previous;
  }

  const result = new Promise<HTMLImageElement>((resolve, reject) => {
    const start = async () => {
      running++;
      try {
        const url = await imageUrl(photo, size);
        try {
          const image = new Image();
          image.src = url;
          await image.decode();
          resolve(image);
        } finally {
          URL.revokeObjectURL(url);
        }
      } catch (error) {
        cache.delete(key);
        reject(error);
      } finally {
        running--;
        queue.shift()?.();
      }
    };
    if (running < 4) void start();
    else queue.push(() => void start());
  });

  if (size) {
    cache.set(key, result);
    if (cache.size > 120) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
  }
  return result;
}
