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

export function loadPhotoBytes(photo: Photo, size?: number) {
  return invoke<ArrayBuffer>('photo_image', { photo, size });
}
