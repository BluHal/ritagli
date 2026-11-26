import { assetFileUrl, catalog as artworkCatalog, findAsset } from './asset-library/catalog';
import type { AssetType } from './asset-library/catalog';
import { loadPilotCatalog } from './asset-library/pilot-loader';
import { mp4Slide } from './motion-export';
import { disposeVideo, isClip, isVideo, openVideo } from './video';
import type { Media } from './video';
import { presets as gridPresets } from './grid';
import './style.css';
import { example, featuredTemplates, loadShowcase } from './showcase';
import {
  applyTemplate, assignPhoto, decorativeParent, decorativeSlots, defaultCrop, editGeometry, emptyLibrary, findLayer, gridFrames, mediaFrames, importTransfer, loadCompositionAssets, mediaIntersectsSlide, layerWidth, makeTransfer, newProject,
  palette, projectRatios, restoreComposition, saveTemplate, setSlideCount, slideHeight, compositionSlideWidth, validCustomRatio, stickerStyles, templates, textureNames,
} from './project';
import type { Composition, Fill, Layer, Photo, Project, Ratio, Template } from './project';
import { files, photoImage } from './desktop';
import { drawFrameImage, drawFill, jpegSlide, renderSlide } from './render';
import type { MediaAdjustment } from './render';
import { addLayer, fillStyle, gallery, preview, studio } from './studio';

type View = 'home' | 'library' | 'projects' | 'templates' | 'change-template' | 'editor';
type PhotoBrowseOptions = { query: string; filter: string; sort: string };
const root = document.querySelector<HTMLElement>('#app')!;
const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const option = (value: string, name: string, active?: string) => `<option value="${escape(value)}" ${value === active ? 'selected' : ''}>${escape(name)}</option>`;
const button = (action: string, label: string, classes = '', disabled = false) =>
  `<button type="button" data-action="${escape(action)}" class="${classes}" ${disabled ? 'disabled' : ''}>${escape(label)}</button>`;

const icons = {
  back: '<path d="m14 5-7 7 7 7"/>',
  favorite: '<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.4l6.1-.9L12 3Z"/>',
  forward: '<path d="m10 5 7 7-7 7"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  add: '<path d="M5 12h14M12 5v14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  photos: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9" r="1.5"/><path d="m4 17 5-4 3 2 4-5 4 5"/>',
  frame: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8.5 12h7M12 8.5v7"/>',
  caption: '<path d="M5 7V5h14v2M12 5v14m-3 0h6"/>',
  fill: '<path d="M12 3c2 3 6.5 7.8 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10.8 10 6 12 3ZM9 15a3 3 0 0 0 3 3"/>',
  layers: '<path d="m12 4 9 5-9 5-9-5 9-5ZM3 13l9 5 9-5M3 17l9 5 9-5"/>',
  grip: '<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke-width="2.5"/>',
  slide: '<rect x="3" y="4" width="12" height="16" rx="2"/><path d="M16 12h6m-3-3v6"/>',
  play: '<path d="m9 5 11 7-11 7z"/>',
  export: '<path d="M12 3v12m-4-4 4 4 4-4M5 15v5h14v-5"/>',
} as const;

function icon(name: keyof typeof icons) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
}

function editorButton(action: string, label: string, glyph: keyof typeof icons, options: {
  compact?: boolean; primary?: boolean; controls?: string; expanded?: boolean;
} = {}) {
  return `<button type="button" class="editor-button${options.primary ? ' primary' : ''}" data-action="${action}"
    ${options.controls ? `aria-controls="${options.controls}" aria-expanded="${options.expanded ?? false}"` : ''}
    ${options.compact ? `aria-label="${label}" title="${label}"` : ''}>${icon(glyph)}${options.compact ? '' : `<span>${label}</span>`}</button>`;
}

let library = emptyLibrary();
let view: View = 'home';
let filter = 'all';
const defaultPhotoBrowseOptions = { query: '', filter: 'all', sort: 'modified-desc' };
const libraryBrowsers = new Map<string, PhotoBrowseOptions>();
type PlacementBrowser = PhotoBrowseOptions & { albumId: string; trayScroll: number; pickerScroll: number };
const placementBrowsers = new Map<string, PlacementBrowser>();
let placementBrowser: PlacementBrowser;
type PlacementPicker = { layerId?: string; importedIds: string[] };
let placementPicker: PlacementPicker | undefined;
let activeLayer: string | undefined;
let activeSlide = 0;
let mediaAdjustment: MediaAdjustment | undefined;
const cropRatios = ['1:1', '2:3', '3:4', '4:3', '4:5', '9:16', '16:9'];
let fitEntire = false;
let showCuts = false;
let showPhotos = false;
type InspectorMode = 'layers' | 'fill';
let inspectorMode: InspectorMode | undefined;
let lastEditorPanel: 'photos' | 'inspector' = 'photos';
const compactEditor = matchMedia('(max-width: 960px)');
const inspectorScroll = new Map<InspectorMode, { list: number; content: number }>();
let previewReturnFocus: HTMLButtonElement | undefined;
let ready = false;
type ImportReview = {
  candidates: Photo[];
  selected: Set<Photo>;
  onClose?: (entries?: Photo[]) => void;
  entries?: Photo[];
  opener?: HTMLElement;
};
let importReview: ImportReview | undefined;
let exporting = false;
let exportDestination: string | undefined;
let dirty = false;
let saving: Promise<void> | undefined;
let photoIndex = new Map<string, Photo>();
const missing = new Set<string>();
const images = new Map<string, Media>();
const pendingImages = new Map<string, symbol>();
let playback = 0;
let playbackStarted = 0;

function removeMedia(id: string) {
  const source = images.get(id);
  if (source && isVideo(source)) disposeVideo(source);
  images.delete(id);
  pendingImages.delete(id);
}

function updatePlayback(now: number) {
  playback = 0;
  const videos = [...images.values()].filter(isVideo);
  if (view !== 'editor' || !videos.length) {
    for (const video of videos) video.pause();
    playbackStarted = 0;
    return;
  }
  playbackStarted ||= now;
  const duration = Math.max(...videos.map(video => video.duration));
  const time = ((now - playbackStarted) / 1000) % duration;
  for (const video of videos) {
    if (time >= video.duration) {
      video.pause();
      if (video.currentTime < video.duration - 0.05) video.currentTime = video.duration;
    } else {
      if (Math.abs(video.currentTime - time) > 0.15) video.currentTime = time;
      if (video.paused) void video.play().catch(report);
    }
  }
  editor?.redraw();
  swiping?.redraw();
  playback = requestAnimationFrame(updatePlayback);
}
let editor: ReturnType<typeof studio> | undefined;
let swiping: ReturnType<typeof preview> | undefined;
let disposeThumbnails: (() => void) | undefined;
let disposePickerThumbnails: (() => void) | undefined;
let disposeProjectArtwork: (() => void) | undefined;
let resizeObserver: ResizeObserver | undefined;
let missingCheck: Promise<void> | undefined;

const project = () => library.projects.find((item) => item.id === library.active);
const selectedLayer = () => project() && findLayer(project()!.composition, activeLayer);
const photos = (ids: Iterable<string>) => Array.from(ids, (id) => photoIndex.get(id)).filter((photo): photo is Photo => Boolean(photo));

root.innerHTML = `
  <header class="app-header">
    <button class="brand" aria-label="Ritagli Home" data-action="view:home"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>Ritagli</button>
    <nav aria-label="Workspace">
      ${button('view:home', 'Home')}${button('view:library', 'Library')}${button('view:projects', 'Projects')}
    </nav>
    <div id="header-actions"></div>
  </header>
  <main id="workspace" aria-busy="true"><p class="startup">Opening the library…</p></main>
  <footer class="status-bar">
    <span id="status" role="status"></span>
    <button type="button" id="export-reveal" data-action="reveal-export" hidden>Reveal folder</button>
    <span id="save-state"></span>
  </footer>
  <dialog id="modal"></dialog>
`;

const workspace = root.querySelector<HTMLElement>('#workspace')!;
const modal = root.querySelector<HTMLDialogElement>('#modal')!;

function announce(message: string, { warning = false, folder }: { warning?: boolean; folder?: string } = {}) {
  exportDestination = folder;
  root.querySelector<HTMLButtonElement>('#export-reveal')!.hidden = !folder;
  const status = root.querySelector<HTMLElement>('#status')!;
  status.textContent = message;
  status.title = message;
  status.classList.toggle('warning', warning);
}

function saveLabel(message: string) {
  root.querySelector('#save-state')!.textContent = message;
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

type EditSnapshot = Pick<Project, 'name' | 'composition' | 'previous' | 'selected' | 'editorSlide' | 'editorLayer'>;
const histories = new Map<string, { past: EditSnapshot[]; present: EditSnapshot; future: EditSnapshot[] }>();

function snapshot(item: Project): EditSnapshot {
  const { name, composition, previous, selected, editorSlide, editorLayer } = item;
  return structuredClone({ name, composition, previous, selected, editorSlide, editorLayer });
}

function updateHistoryButtons() {
  const history = histories.get(library.active ?? '');
  for (const [action, count] of [['undo', history?.past.length], ['redo', history?.future.length]] as const) {
    const control = workspace.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
    if (control) control.disabled = Boolean(mediaAdjustment) || !count;
  }
}

function travelHistory(action: 'undo' | 'redo') {
  const current = project();
  const history = current && histories.get(current.id);
  if (!current || !history || mediaAdjustment) return;
  const [source, destination] = action === 'undo' ? [history.past, history.future] : [history.future, history.past];
  const next = source.pop();
  if (!next) return;
  destination.push(snapshot(current));
  Object.assign(current, structuredClone(next));
  history.present = snapshot(current);
  activeLayer = current.editorLayer;
  activeSlide = current.editorSlide ?? 0;
  mediaAdjustment = undefined;
  current.updated = Date.now();
  persist();
  show('editor');
}

function persist(touch = false) {
  if (!ready) return;
  const current = project();
  if (touch && current) {
    current.updated = Date.now();
    current.editorLayer = activeLayer;
    const history = histories.get(current.id);
    if (history) {
      const next = snapshot(current);
      if (JSON.stringify(next) !== JSON.stringify(history.present)) {
        history.past.push(history.present);
        if (history.past.length > 60) history.past.shift();
        history.present = next;
        history.future = [];
      }
    }
    updateHistoryButtons();
  }
  dirty = true;
  if (saving) return;
  saveLabel('Saving…');
  saving = (async () => {
    try {
      while (dirty) {
        dirty = false;
        await files.save(structuredClone(library));
      }
      saveLabel('Saved locally');
    } catch (error) {
      dirty = true;
      saveLabel('Unsaved changes');
      announce(`Could not save. ${errorText(error)}`);
    } finally {
      saving = undefined;
    }
  })();
}

function updateIndex() {
  photoIndex = new Map(library.photos.map((photo) => [photo.id, photo]));
}

function refreshMissing() {
  const check: Promise<void> = files.missing(library.photos).then((unavailable) => {
    if (check !== missingCheck) return missingCheck;
    const reported = new Set(unavailable);
    const changed = [...missing].some((id) => !reported.has(id)) || unavailable.some((id) => !missing.has(id));
    if (!changed) return;
    const inspectedId = previewIds[previewIndex];
    const inspectedChanged = missing.has(inspectedId) !== reported.has(inspectedId);
    for (const id of unavailable) removeMedia(id);
    missing.clear();
    unavailable.forEach((id) => missing.add(id));
    if (view === 'editor') {
      drawPlacementResults();
      updateEditorRecovery();
      updateInspector();
      editor?.redraw();
      swiping?.redraw();
      loadEditorImages();
    } else if (view === 'library') {
      drawLibrary();
      if (inspectedChanged && modal.open && modal.classList.contains('photo-dialog')) drawPhotoPreview();
    } else if (view === 'home' || view === 'projects') {
      mountProjectArtwork();
    }
    drawHeader();
  });
  missingCheck = check;
  return check;
}

function report(error: unknown) {
  announce(errorText(error));
}

function loadEditorImages() {
  const current = project();
  if (!current) return;
  void loadCompositionAssets(current.composition).then(() => {
    if (view !== 'editor' || project() !== current) return;
    editor?.redraw();
    swiping?.redraw();
    paintTextureSample();
  });
  const used = new Set(mediaFrames(current.composition).flatMap((layer) => layer.photoId ? [layer.photoId] : []));
  for (const id of images.keys()) if (!used.has(id)) removeMedia(id);
  for (const photo of photos(used)) {
    if (missing.has(photo.id) || images.has(photo.id) || pendingImages.has(photo.id)) continue;
    const request = Symbol();
    pendingImages.set(photo.id, request);
    void (isClip(photo) ? openVideo(photo) : photoImage(photo, 1250)).then((image) => {
      const stillUsed = project() && mediaFrames(project()!.composition).some(layer => layer.photoId === photo.id);
      if (view === 'editor' && stillUsed && pendingImages.get(photo.id) === request && photoIndex.get(photo.id)?.path === photo.path) {
        images.set(photo.id, image);
        if (isVideo(image) && !playback) playback = requestAnimationFrame(updatePlayback);
        editor?.redraw();
        swiping?.redraw();
        paintLayerSamples();
      } else if (isVideo(image)) disposeVideo(image);
    }).catch(async (error) => {
      if (pendingImages.get(photo.id) !== request) return;
      await refreshMissing();
      if (pendingImages.get(photo.id) === request) report(error);
    }).finally(() => {
      if (pendingImages.get(photo.id) === request) pendingImages.delete(photo.id);
    }).catch(report);
  }
}

function drawHeader() {
  for (const nav of root.querySelectorAll<HTMLButtonElement>('.app-header nav button')) {
    const active = nav.dataset.action === `view:${view}`;
    if (active) nav.setAttribute('aria-current', 'page');
    else nav.removeAttribute('aria-current');
    nav.disabled = !ready;
  }
  const headerActions = root.querySelector('#header-actions')!;
  const canCreate = ready && (view === 'library' || view === 'projects');
  if (canCreate !== headerActions.hasChildNodes()) headerActions.innerHTML = canCreate ? button('new', 'New carousel', 'primary') : '';
  const exportButton = workspace.querySelector<HTMLButtonElement>('.editor-heading [data-action="export"]');
  if (exportButton) {
    exportButton.disabled = exporting;
    exportButton.querySelector('span')!.textContent = exporting ? 'Exporting…' : 'Export';
  }
}

function show(viewName: View) {
  if ((viewName === 'editor' || viewName === 'change-template') && !project()) return;
  if (modal.open) modal.close();
  rememberInspectorScroll();
  editor?.dispose();
  resizeObserver?.disconnect();
  editor = undefined;
  disposeThumbnails?.();
  disposeProjectArtwork?.();
  disposeProjectArtwork = undefined;
  view = viewName;
  if (view !== 'editor') {
    mediaAdjustment = undefined;
    for (const id of images.keys()) removeMedia(id);
  }
  root.classList.toggle('editing', view === 'editor' || view === 'change-template');
  drawHeader();
  if (view === 'library') {
    drawLibrary();
    void refreshMissing().catch(report);
  }
  if (view === 'home') drawHome();
  if (view === 'projects') drawProjects();
  if (view === 'templates' || view === 'change-template') drawTemplates(view === 'change-template');
  if (view === 'editor') drawEditor();
  else workspace.scrollTop = 0;
}

function mountThumbnails(container: Element, inModal = false, resolvePhoto = (key: string) => photoIndex.get(key)) {
  const visible = new Map<Element, AbortController>();
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const element = entry.target as HTMLElement;
      if (!entry.isIntersecting) {
        visible.get(element)?.abort();
        visible.delete(element);
        if (element.firstElementChild) element.replaceChildren();
        continue;
      }
      if (visible.has(element) || element.firstElementChild) continue;
      const photo = resolvePhoto(element.dataset.thumbnail ?? '');
      if (!photo || element.classList.contains('unavailable')) continue;
      const controller = new AbortController();
      visible.set(element, controller);
      void photoImage(photo, 320, controller.signal).then((image) => {
        if (controller.signal.aborted || !element.isConnected) return;
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d')?.drawImage(image, 0, 0);
        element.replaceChildren(canvas);
      }).catch(() => {
        if (!controller.signal.aborted && element.isConnected) element.textContent = 'Unavailable';
      });
    }
  });
  for (const element of container.querySelectorAll('[data-thumbnail]')) observer.observe(element);
  const dispose = () => {
    observer.disconnect();
    for (const controller of visible.values()) controller.abort();
    visible.clear();
  };
  if (inModal) {
    disposePickerThumbnails?.();
    disposePickerThumbnails = dispose;
  } else {
    disposeThumbnails?.();
    disposeThumbnails = dispose;
  }
}

function thumb(photo: Photo) {
  return `<span class="thumbnail ${missing.has(photo.id) ? 'unavailable' : ''}" data-thumbnail="${escape(photo.id)}" aria-hidden="true">${missing.has(photo.id) ? 'Missing original' : ''}</span>`;
}

function browsePhotos(source: Photo[], { query, filter, sort }: PhotoBrowseOptions) {
  const search = query.trim().toLocaleLowerCase();
  const favorites = new Set(library.favorites);
  return source.filter((photo) => {
    if (search && !photo.name.toLocaleLowerCase().includes(search)) return false;
    if (filter === 'favorites') return favorites.has(photo.id);
    if (filter === 'missing') return missing.has(photo.id);
    return true;
  }).sort((a, b) => {
    const name = a.name.localeCompare(b.name, undefined, { numeric: true });
    if (sort === 'name-asc') return name;
    if (sort === 'name-desc') return -name;
    return (sort === 'modified-asc' ? a.modified - b.modified : b.modified - a.modified) || name;
  });
}

function libraryPhotoOptions() {
  const options = libraryBrowsers.get(filter) ?? { ...defaultPhotoBrowseOptions };
  libraryBrowsers.set(filter, options);
  return options;
}

function libraryPhotos() {
  const album = library.albums.find((item) => item.id === filter);
  const ids = filter === 'favorites' ? library.favorites : album?.photos;
  const source = filter === 'all' ? library.photos : photos(new Set(ids));
  return browsePhotos(source, libraryPhotoOptions());
}

function photoBrowseControls(prefix: string, { query, filter, sort }: PhotoBrowseOptions, offerMissing = true) {
  return `
    <label class="photo-search"><span class="sr-only">Search photos</span><input id="${prefix}-query" type="search" placeholder="Search filenames" value="${escape(query)}"></label>
    <label>Filter <select id="${prefix}-filter">${option('all', 'All photos', filter)}${option('favorites', 'Favorites', filter)}${offerMissing ? option('missing', 'Missing originals', filter) : ''}</select></label>
    <label>Sort <select id="${prefix}-sort">${option('modified-desc', offerMissing ? 'Last modified · newest' : 'Newest', sort)}${option('modified-asc', offerMissing ? 'Last modified · oldest' : 'Oldest', sort)}${option('name-asc', 'Name · A–Z', sort)}${option('name-desc', 'Name · Z–A', sort)}</select></label>`;
}

function drawLibrary() {
  const album = library.albums.find((item) => item.id === filter);
  const title = filter === 'favorites' ? 'Favorites' : album?.name ?? 'All photos';
  const scroll = workspace.querySelector('.library-scroll')?.scrollTop ?? 0;
  const search = workspace.querySelector<HTMLInputElement>('#photo-query');
  const searchFocused = search && document.activeElement === search;
  const selection = searchFocused ? [search.selectionStart, search.selectionEnd] as const : undefined;
  workspace.className = 'library-workspace';
  workspace.innerHTML = `
    <aside class="library-sidebar">
      <div class="side-group"><h2>Library</h2>
        ${button('filter:all', 'All photos', filter === 'all' ? 'current' : '')}
        ${button('filter:favorites', 'Favorites', filter === 'favorites' ? 'current' : '')}
      </div>
      <div class="side-group"><div class="side-heading"><h2>Albums</h2>${button('new-album', '+', 'icon-button')}</div>
        ${library.albums.map((item) => button(`filter:${item.id}`, item.name, filter === item.id ? 'current' : '')).join('') || '<p>No albums yet</p>'}
      </div>
      ${missing.size ? button('relink', `Relink ${missing.size} missing`, 'warning') : ''}
      <div class="library-bottom">${library.photos.length.toLocaleString()} photos</div>
    </aside>
    <section class="library-scroll">
      <div class="page-heading">
        <div><h1>${escape(title)}</h1><p id="photo-count" aria-live="polite"></p></div>
        <div class="heading-actions">
          ${button('import-folder', 'Import folder')}
          ${button('import-photos', 'Import photos', 'light')}
        </div>
      </div>
      <div class="library-tools">
        ${photoBrowseControls('photo', libraryPhotoOptions())}
        <label>Thumbnail size <input id="thumbnail-size" type="range" min="110" max="320" value="${library.zoom}"></label>
        ${album?.photos.length ? button('album-photos', 'Edit album photos') : ''}
      </div>
      <div id="library-results"></div>
    </section>
  `;
  drawLibraryResults();
  workspace.querySelector('.library-scroll')!.scrollTop = scroll;
  if (searchFocused) {
    const next = workspace.querySelector<HTMLInputElement>('#photo-query');
    next?.focus({ preventScroll: true });
    if (selection?.[0] != null && selection[1] != null) next?.setSelectionRange(selection[0], selection[1]);
  }
}

function drawLibraryResults() {
  const shown = libraryPhotos();
  const favorites = new Set(library.favorites);
  const album = library.albums.find((item) => item.id === filter);
  const title = filter === 'favorites' ? 'Favorites' : album?.name ?? 'All photos';
  const results = workspace.querySelector('#library-results')!;
  const { query, filter: photoFilter } = libraryPhotoOptions();
  workspace.querySelector('#photo-count')!.textContent = `${shown.length.toLocaleString()} ${shown.length === 1 ? 'photo' : 'photos'}`;
  results.innerHTML = shown.length ? `<div class="photo-grid" style="--thumb-size:${library.zoom}px">${shown.map((photo, index) => `
        <article class="photo-tile">
          <button type="button" class="photo-preview" data-action="photo:${index}" aria-label="Preview ${escape(photo.name)}"${missing.has(photo.id) ? ' aria-description="Original unavailable"' : ''}>
            ${thumb(photo)}
          </button>
          <div class="photo-meta">
            <span title="${escape(photo.name)}">${escape(photo.name)}</span>
            <button type="button" class="icon-button favorite" data-action="favorite:${escape(photo.id)}" aria-label="Favorite ${escape(photo.name)}" aria-pressed="${favorites.has(photo.id)}">${favorites.has(photo.id) ? '★' : '☆'}</button>
          </div>
        </article>`).join('')}</div>` : query.trim() || photoFilter !== 'all' ?
      `<div class="empty-state"><h2>No matching photos</h2>${button('reset-photo-filters', 'Clear filters')}</div>` :
      `<div class="empty-state"><div class="empty-mark" aria-hidden="true"><i></i><i></i><i></i></div>
          <h2>${filter === 'all' ? 'Bring in a shoot' : `No photos in ${escape(title.toLowerCase())}`}</h2>
          ${filter === 'all' ? '<p>Drop JPEGs, PNGs, MP4 clips or folders here.</p>' : ''}
          ${filter === 'all' ? button('import-folder', 'Choose a folder', 'primary') : album ? button('album-photos', 'Add photos', 'light') : ''}
        </div>`;
  mountThumbnails(results);
}

function drawHome() {
  const recent = recentProjects().slice(0, 3);
  workspace.className = recent.length ? 'page home-page has-recent' : 'page home-page';
  workspace.innerHTML = `
    <div class="page-heading">
      <div><h1>Compose a carousel</h1><p>Arrange photos and clips on one continuous canvas.</p></div>
      <div class="heading-actions">${button('import-photos', 'Import')}${button('new', 'New carousel', 'primary')}</div>
    </div>
    ${recent.length ? `<section class="recent-projects" aria-labelledby="recent-title"><h2 id="recent-title">Recent projects</h2>
      <div class="recent-grid">${recent.map(item => `<button class="recent-project" type="button" data-action="open:${escape(item.id)}" aria-label="Resume ${escape(item.name)}">
        ${projectArtwork(item)}<span class="recent-details"><strong title="${escape(item.name)}">${escape(item.name)}</strong><span>Resume ${icon('forward')}</span></span>
      </button>`).join('')}</div></section>` : ''}
    <section aria-labelledby="showcase-title">
      <div class="section-heading"><h2 id="showcase-title">Finished examples</h2>${button('browse-templates', 'Browse templates', 'subtle')}</div>
      <div class="showcase"></div>
    </section>`;
  const showcase = workspace.querySelector('.showcase')!;
  for (const item of featuredTemplates) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'example-card';
    card.dataset.action = `example:${item.id}`;
    card.setAttribute('aria-label', `Preview ${item.name}`);
    card.innerHTML = `<span class="example-art" aria-hidden="true"></span><span class="example-details">
      <strong>${item.name}</strong><span class="template-meta">${templateMetadata(item)}</span>
      <span class="example-play">${icon('play')}<span>Preview</span></span>
    </span>`;
    showcase.append(card);
    const sample = example(item);
    void loadShowcase().then(() => {
      if (!card.isConnected) return;
      for (let slide = 0; slide < (item.id === 'paper' ? 2 : 1); slide++) {
        const canvas = document.createElement('canvas');
        canvas.width = 480;
        canvas.height = Math.round(canvas.width * slideHeight(sample.composition) / compositionSlideWidth(sample.composition));
        renderSlide(canvas, sample.composition, slide, id => sample.images.get(id));
        card.firstElementChild!.append(canvas);
      }
    }).catch(report);
  }
  mountProjectArtwork();
}

const recentProjects = () => [...library.projects].sort((a, b) => b.updated - a.updated);

function projectArtwork(item: Project) {
  return `<span class="project-art" aria-hidden="true"><canvas data-project-art="${escape(item.id)}"></canvas></span>`;
}

async function paintProjectArtwork(canvas: HTMLCanvasElement, item: Project, signal: AbortSignal) {
  const composition = structuredClone(item.composition);
  const width = compositionSlideWidth(composition);
  const height = slideHeight(composition);
  const placed = mediaFrames(composition).filter(frame => frame.photoId && !missing.has(frame.photoId) && photoIndex.has(frame.photoId));
  const onSlide = (slide: number) => placed.filter(frame => mediaIntersectsSlide(composition, frame, slide, width));
  let slide = Math.max(0, Math.min(item.editorSlide ?? 0, composition.count - 1));
  if (placed.length && !onSlide(slide).length) {
    for (let index = 0; index < composition.count; index++) {
      if (onSlide(index).length) {
        slide = index;
        break;
      }
    }
  }
  const artwork = new Map<string, HTMLImageElement>();
  canvas.width = 360;
  canvas.height = Math.max(1, Math.round(canvas.width * height / width));
  const draw = () => renderSlide(canvas, composition, slide, id => artwork.get(id));
  draw();
  const refs = new Set(onSlide(slide).map(frame => frame.photoId!));
  await Promise.all([
    loadCompositionAssets(composition),
    Promise.allSettled(photos(refs).map(async photo => {
      const image = await photoImage(photo, 480, signal);
      if (!missing.has(photo.id)) artwork.set(photo.id, image);
    })),
  ]);
  if (!signal.aborted) draw();
}

function mountProjectArtwork() {
  disposeProjectArtwork?.();
  disposeProjectArtwork = undefined;
  const canvases = workspace.querySelectorAll<HTMLCanvasElement>('[data-project-art]');
  if (!canvases.length) return;
  const projects = new Map(library.projects.map(item => [item.id, item]));
  const requests = new AbortController();
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const canvas = entry.target as HTMLCanvasElement;
      const item = projects.get(canvas.dataset.projectArt!);
      if (item && !requests.signal.aborted) void paintProjectArtwork(canvas, item, requests.signal).catch(report);
      observer.unobserve(canvas);
    }
  });
  for (const canvas of canvases) observer.observe(canvas);
  disposeProjectArtwork = () => {
    observer.disconnect();
    requests.abort();
  };
}

function drawProjects() {
  const projects = recentProjects();
  workspace.className = 'page';
  workspace.innerHTML = `
    <div class="page-heading"><div><h1>Projects</h1><p>${projects.length} saved ${projects.length === 1 ? 'carousel' : 'carousels'}</p></div>
    <div class="heading-actions">${button('import-project', 'Open project file')}</div></div>
    <div class="project-grid"></div>
    ${projects.length ? '' : '<div class="empty-state"><h2>No saved carousels</h2></div>'}
  `;
  const grid = workspace.querySelector('.project-grid')!;
  for (const item of projects) {
    const card = document.createElement('article');
    card.className = 'project-card';
    card.innerHTML = projectArtwork(item);
    const details = document.createElement('div');
    details.className = 'card-details';
    details.innerHTML = `<h2>${escape(item.name)}</h2><p>${item.composition.count} slides</p>
      <div class="card-actions">${button(`open:${item.id}`, 'Open', 'light')}${button(`duplicate:${item.id}`, 'Duplicate')}
      ${button(`share:${item.id}`, 'Save project file')}</div>`;
    card.append(details);
    grid.append(card);
  }
  mountProjectArtwork();
}

const slotCount = (template: Template) => mediaFrames({
  template: template.id, ratio: template.ratio, count: template.count,
  background: template.background, slides: template.slides ?? {}, layers: template.layers,
}).length;

function templateMetadata(template: Template) {
  const ratio = template.ratio === 'custom' ? `${template.customRatio?.width}:${template.customRatio?.height}` : template.ratio;
  const count = slotCount(template);
  return `${ratio} · ${template.count} ${template.count === 1 ? 'slide' : 'slides'} · ${count} photo ${count === 1 ? 'slot' : 'slots'}`;
}

function drawTemplates(changing: boolean) {
  const action = changing ? 'confirm-template' : 'create-from';
  const custom = library.customTemplates ?? [];
  workspace.className = 'page';
  workspace.innerHTML = `
    <div class="page-heading">
      <div><h1 tabindex="-1">${changing ? 'Change template' : 'Templates'}</h1><p>${changing ? escape(project()!.name) : 'Choose an editable layout or start with a blank slide.'}</p></div>
      ${changing ? button('view:editor', 'Back to project') : ''}
    </div>
    <section class="catalog-section" aria-labelledby="blank-title">
      <div class="section-heading"><h2 id="blank-title">Blank canvas</h2><div class="heading-actions">${button(`${action}:blank-portrait`, 'Blank 4:5')}${button(`${action}:blank-square`, 'Blank 1:1')}</div></div>
    </section>
    <section class="catalog-section" aria-labelledby="built-in-title">
      <div class="section-heading"><h2 id="built-in-title">Built-in templates</h2></div><div class="template-grid" id="built-in-templates"></div>
    </section>
    ${custom.length ? `<section class="catalog-section" aria-labelledby="custom-title">
      <div class="section-heading"><h2 id="custom-title">Custom templates</h2></div><div class="template-grid" id="custom-templates"></div>
    </section>` : ''}
  `;
  for (const item of [...templates, ...custom]) {
    const grid = workspace.querySelector(templates.includes(item) ? '#built-in-templates' : '#custom-templates')!;
    const choice = document.createElement('button');
    choice.className = 'template-card';
    choice.type = 'button';
    choice.dataset.action = `${action}:${item.id}`;
    choice.append(gallery({ template: item.id, ratio: item.ratio, count: item.count, background: item.background, slides: item.slides ?? {}, customRatio: item.customRatio, pageHeight: item.pageHeight, layers: item.layers }));
    const details = document.createElement('div');
    details.className = 'card-details';
    details.innerHTML = `<h3>${escape(item.name)}</h3><p>${templateMetadata(item)}</p>`;
    choice.append(details);
    grid.append(choice);
  }
}

function setActiveSlide(slide: number) {
  activeSlide = slide;
  const current = project();
  if (!current) return;
  if (current.editorSlide !== slide) { current.editorSlide = slide; persist(); }
  const jump = workspace.querySelector<HTMLSelectElement>('#slide-jump');
  if (jump) {
    jump.value = String(slide);
    workspace.querySelector<HTMLButtonElement>('[data-action="prev-slide"]')!.disabled = slide === 0;
    workspace.querySelector<HTMLButtonElement>('[data-action="next-slide"]')!.disabled = slide === current.composition.count - 1;
  }
  const slideOption = workspace.querySelector<HTMLOptionElement>('#fill-scope option[value=slide]');
  if (slideOption) slideOption.textContent = `Slide ${slide + 1}`;
  if (workspace.querySelector<HTMLSelectElement>('#fill-scope')?.value === 'slide') paintFillControls();
}

function editCanvasText() {
  const layer = selectedLayer();
  const host = workspace.querySelector<HTMLElement>('#canvas-host');
  const first = host?.querySelector('canvas');
  if (layer?.kind !== 'text' || !host || !first) return;
  host.querySelector('.canvas-caption')?.remove();
  const bounds = first.getBoundingClientRect();
  const hostBounds = host.getBoundingClientRect();
  const scale = bounds.width / compositionSlideWidth(project()!.composition);
  const input = document.createElement('textarea');
  input.className = 'canvas-caption';
  input.setAttribute('aria-label', 'Edit text on canvas');
  input.value = layer.text;
  Object.assign(input.style, {
    left: `${bounds.left - hostBounds.left + host.scrollLeft + layer.x * scale}px`,
    top: `${bounds.top - hostBounds.top + layer.y * scale}px`,
    width: `${Math.max(90, layer.w * scale)}px`,
    height: `${Math.max(42, layer.h * scale)}px`,
    fontSize: `${Math.max(12, layer.size * scale)}px`,
  });
  input.addEventListener('input', event => {
    event.stopPropagation();
    layer.text = input.value;
    layer.h = Math.max(layer.h, layer.text.split('\n').length * layer.size * 1.25);
    const caption = workspace.querySelector<HTMLTextAreaElement>('#caption');
    if (caption) caption.value = input.value;
    editor?.redraw();
  });
  input.addEventListener('blur', () => {
    input.remove();
    persist(true);
    updateInspector();
  }, { once: true });
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      input.blur();
    }
  });
  host.append(input);
  input.focus({ preventScroll: true });
  input.select();
}

function drawEditor() {
  const current = project();
  if (!current) return;
  workspace.className = 'editor-workspace';
  workspace.innerHTML = `
    <header class="editor-heading">
      <div class="editor-project">
        ${editorButton('view:projects', 'Projects', 'back')}
        <label><span class="sr-only">Project name</span><input id="project-name" value="${escape(current.name)}"></label>
        <details class="project-menu">
          <summary aria-label="Project options" title="Project options">${icon('down')}</summary>
          <div class="project-menu-items">
            ${button('view:library', 'Library')}
            ${button('view:change-template', 'Change template')}
            ${button('restore', 'Restore layout', '', !current.previous)}
            ${button('format', 'Project format')}
            ${button('save-template', 'Save as template')}
            ${button('add-slide', 'Add slide')}
            ${button('remove-slide', 'Remove last slide', '', current.composition.count <= 1)}
          </div>
        </details>
      </div>
      <div class="editor-actions">
        ${editorButton('undo', 'Undo', 'back', { compact: true })}
        ${editorButton('redo', 'Redo', 'forward', { compact: true })}
        ${editorButton('panel:photos', 'Photos', 'photos', { controls: 'editor-tray' })}
        ${editorButton('panel:fill', 'Fill', 'fill', { controls: 'inspector' })}
        ${editorButton('preview', 'Preview', 'play')}
        ${editorButton('export', 'Export', 'export', { primary: true })}
      </div>
    </header>
    <div class="editor-body">
      <aside class="editor-tray" id="editor-tray" aria-label="Photo Library" hidden>
        <div class="panel-heading"><h2>Photo Library</h2>
          ${editorButton('close-photos', 'Close Photo Library', 'close', { compact: true })}</div>
        ${placementControls('tray')}
        <div class="tray-content tray-photos"></div>
      </aside>
      <section class="editor-center" aria-label="Carousel">
        <div class="canvas-host ${showCuts ? 'show-cuts' : ''} ${fitEntire ? 'fit-entire' : ''}" id="canvas-host" tabindex="0" aria-label="Continuous canvas"></div>
        <div class="editor-recovery" aria-live="polite"></div>
        <div class="slide-navigation" role="group" aria-label="Slides">
          <button data-action="fit" aria-pressed="${fitEntire}">Fit entire carousel</button>
          <button data-action="cuts" aria-pressed="${showCuts}">Show cuts</button>
          ${editorButton('prev-slide', 'Previous slide', 'back', { compact: true })}
          <label class="slide-picker">
            <span class="sr-only">Jump to slide</span>
            <select id="slide-jump">${Array.from({ length: current.composition.count }, (_, index) =>
              option(String(index), `Slide ${index + 1} of ${current.composition.count}`, String(activeSlide))).join('')}</select>
            ${icon('down')}
          </label>
          ${editorButton('next-slide', 'Next slide', 'forward', { compact: true })}
        </div>
      </section>
      <aside class="inspector" id="inspector" aria-label="Inspector" hidden></aside>
    </div>
    <div class="editor-dock">
      <details class="add-menu">
        <summary class="editor-button">${icon('add')}<span>Add</span></summary>
        <div class="project-menu-items">
          ${editorButton('media', 'Media', 'photos')}
          ${editorButton('add-text', 'Text', 'caption')}
          ${editorButton('sticker', 'Sticker', 'fill')}
          ${editorButton(hasArtwork('frame') ? 'frame-picker' : 'add-frame', 'Frame', 'frame')}
          ${editorButton('grid', 'Grid', 'layers')}
        </div>
      </details>
      <div class="editor-tools" role="group" aria-label="Editing tools">
      </div>
      ${editorButton('panel:layers', 'Layers', 'layers', { controls: 'inspector' })}
    </div>
  `;
  syncEditorPanels();
  updateHistoryButtons();
  drawHeader();
  buildEditor();
  drawPlacementResults('tray');
  loadEditorImages();
  const host = workspace.querySelector<HTMLElement>('#canvas-host')!;
  resizeObserver = new ResizeObserver(() => {
    const width = editorWidth(host);
    if (width !== Number(host.dataset.slideWidth)) buildEditor();
  });
  resizeObserver.observe(host);
}

function placementControls(surface: 'tray' | 'picker') {
  const prefix = `placement-${surface}`;
  return `<div class="library-tools placement-tools">
    <label>Album <select id="${prefix}-album">${placementAlbumOptions()}</select></label>
    ${photoBrowseControls(prefix, placementBrowser, false)}
  </div>`;
}

function placementAlbumOptions() {
  return option('', 'All photos', placementBrowser.albumId) + (library.albums.length
    ? `<optgroup label="Albums">${library.albums.map(({ id, name }) => option(id, name, placementBrowser.albumId)).join('')}</optgroup>` : '');
}

function drawPlacementResults(surface?: 'tray' | 'picker') {
  const state = placementBrowser;
  const album = library.albums.find((item) => item.id === state.albumId);
  const source = album ? photos(new Set(album.photos)) : library.photos;
  const available = source.filter(({ id }) => !missing.has(id));
  const shown = browsePhotos(available, state);
  const empty = !library.photos.length ? 'Import media into the Photo Library to place it here.'
    : !available.length ? (album ? 'No available media in this album.' : 'No available media in the Photo Library.')
      : 'No matching photos.';
  const tray = surface !== 'picker' && workspace.querySelector<HTMLElement>('.tray-photos');
  if (tray) {
    tray.innerHTML = shown.map((photo) =>
      `<button class="tray-photo" data-tray-photo="${escape(photo.id)}" title="${escape(photo.name)}" type="button"
        data-action="assign-active:${escape(photo.id)}" aria-label="Place ${escape(photo.name)}">${thumb(photo)}</button>`).join('') ||
      `<p class="hint">${empty}</p>`;
    tray.scrollTop = state.trayScroll;
    tray.onscroll = () => { if (!tray.closest<HTMLElement>('#editor-tray')?.hidden) state.trayScroll = tray.scrollTop; };
    mountThumbnails(tray);
  }
  const picker = surface !== 'tray' && modal.open && placementPicker && modal.querySelector<HTMLElement>('#placement-results');
  if (picker && placementPicker) {
    const layer = findLayer(project()!.composition, placementPicker.layerId);
    const command = placementPicker.layerId ? 'pick' : 'insert-photo';
    const card = (photo: Photo) =>
      `<button type="button" class="picker-card" data-action="${command}:${escape(photo.id)}"
        aria-label="Use ${escape(photo.name)}" ${layer?.kind === 'frame' ? `aria-pressed="${layer.photoId === photo.id}"` : ''}>
        ${thumb(photo)}<span class="picker-filename" title="${escape(photo.name)}">${escape(photo.name)}</span></button>`;
    picker.innerHTML = shown.map(card).join('') ||
      `<p class="picker-empty">${empty}</p>`;
    const imported = modal.querySelector<HTMLElement>('.picker-import-results')!;
    const shownIds = new Set(shown.map(({ id }) => id));
    const extra = photos(placementPicker.importedIds).filter(({ id }) => !missing.has(id) && !shownIds.has(id));
    imported.hidden = !extra.length;
    imported.querySelector('.picker-grid')!.innerHTML = extra.map(card).join('');
    modal.querySelector('[data-action="import-photos"]')!.classList.toggle('primary',
      !library.photos.some(({ id }) => !missing.has(id)));
    picker.scrollTop = state.pickerScroll;
    picker.onscroll = () => { if (picker.isConnected && modal.open) state.pickerScroll = picker.scrollTop; };
    mountThumbnails(modal, true);
  }
}

function changePlacementScope(input: HTMLInputElement | HTMLSelectElement) {
  const [, surface, field] = input.id.split('-');
  if (field === 'album') placementBrowser.albumId = input.value;
  else if (field === 'query' || field === 'filter' || field === 'sort') placementBrowser[field] = input.value;
  placementBrowser.trayScroll = 0;
  placementBrowser.pickerScroll = 0;
  const other = root.querySelector<HTMLInputElement | HTMLSelectElement>(`#placement-${surface === 'tray' ? 'picker' : 'tray'}-${field}`);
  if (other) other.value = input.value;
  drawPlacementResults();
}

function updateEditorRecovery() {
  const recovery = workspace.querySelector('.editor-recovery');
  const composition = project()?.composition;
  if (!recovery || !composition) return;
  const unavailable = new Set(mediaFrames(composition).map(({ photoId }) => photoId).filter((id) => id && missing.has(id)));
  const count = unavailable.size;
  const label = count ? `Relink ${count} missing ${count === 1 ? 'original' : 'originals'}` : '';
  if (recovery.textContent === label) return;
  const restoreFocus = recovery.contains(document.activeElement);
  recovery.innerHTML = count ? button('relink', label, 'warning') : '';
  if (restoreFocus) (recovery.querySelector('button') ?? workspace.querySelector<HTMLElement>('#canvas-host'))?.focus();
}

function editorWidth(host: HTMLElement) {
  const composition = project()!.composition;
  const visible = fitEntire ? project()!.composition.count : Math.min(2, project()!.composition.count);
  return Math.max(1, Math.floor(Math.min(640, (host.clientWidth - 32) / visible, (host.clientHeight - 48) * compositionSlideWidth(composition) / slideHeight(composition))));
}

function selectEditorLayer(id?: string) {
  const current = project();
  activeLayer = id;
  if (!current || current.editorLayer === id) return;
  current.editorLayer = id;
  const history = histories.get(current.id);
  if (history) history.present.editorLayer = id;
  persist();
}

function buildEditor() {
  const current = project();
  const host = workspace.querySelector<HTMLElement>('#canvas-host');
  if (!current || !host) return;
  updateEditorRecovery();
  editor?.dispose();
  editor = studio(host, {
    composition: current.composition, missing, images, active: activeLayer, slide: activeSlide, size: editorWidth(host),
    overview: fitEntire,
    adjustment: mediaAdjustment,
    cropBoundsChanged: updateEditingTools,
    select: (layer) => {
      host.focus({ preventScroll: true });
      selectEditorLayer(layer?.id);
      updateInspector();
      editor?.select(activeLayer);
    },
    pick: openPicker,
    commit: () => { paintLayerSamples(); persist(true); },
    slideChanged: setActiveSlide,
  });
}

let fillScope = 'carousel';

function rememberInspectorScroll() {
  const panel = workspace.querySelector<HTMLElement>('#inspector:not([hidden])');
  const mode = panel?.dataset.mode as InspectorMode | undefined;
  if (!panel || !mode) return;
  inspectorScroll.set(mode, {
    list: panel.querySelector('.layer-list')?.scrollTop ?? 0,
    content: panel.querySelector('.inspector-content')?.scrollTop ?? 0,
  });
}

function syncEditorPanels() {
  const tray = workspace.querySelector<HTMLElement>('#editor-tray')!;
  const inspector = workspace.querySelector<HTMLElement>('#inspector')!;
  const results = tray.querySelector<HTMLElement>('.tray-photos')!;
  const sharedSpace = compactEditor.matches && showPhotos && Boolean(inspectorMode);
  const trayVisible = showPhotos && (!sharedSpace || lastEditorPanel === 'photos');
  const inspectorVisible = Boolean(inspectorMode) && (!sharedSpace || lastEditorPanel === 'inspector');
  const focus = document.activeElement;
  const hiddenPanel = !trayVisible && tray.contains(focus) ? 'photos'
    : !inspectorVisible && inspector.contains(focus) ? inspector.dataset.mode : undefined;
  if (!tray.hidden && !trayVisible) placementBrowser.trayScroll = results.scrollTop;
  if (tray.hidden && trayVisible) {
    tray.hidden = false;
    results.scrollTop = placementBrowser.trayScroll;
  }
  tray.hidden = !trayVisible;
  rememberInspectorScroll();
  inspector.hidden = !inspectorVisible;
  for (const name of ['photos', 'layers', 'fill']) {
    const expanded = name === 'photos' ? trayVisible : inspectorVisible && inspectorMode === name;
    workspace.querySelector(`[data-action="panel:${name}"]`)!.setAttribute('aria-expanded', String(expanded));
  }
  updateInspector(false);
  if (hiddenPanel) workspace.querySelector<HTMLButtonElement>(`[data-action="panel:${hiddenPanel}"]`)?.focus();
}

compactEditor.addEventListener('change', () => {
  if (view === 'editor') syncEditorPanels();
});

function layerStartSlide(x: number, count: number) {
  return Math.min(count - 1, Math.max(0, Math.floor(x / compositionSlideWidth(project()!.composition))));
}

function hasArtwork(type: AssetType) {
  return artworkCatalog.assets.some(asset => asset.type === type && !asset.hidden);
}

function editingTarget(layer: NonNullable<ReturnType<typeof selectedLayer>>) {
  const layers = project()?.composition.layers ?? [];
  const index = layers.indexOf(layer);
  if (layer.kind === 'frame') {
    const composition = project()?.composition;
    const parent = composition && decorativeParent(composition, layer.id);
    if (parent) {
      const index = decorativeSlots(parent).findIndex(({ frame }) => frame.id === layer.id);
      return `Media slot ${index + 1}`;
    }
    if (index >= 0) return `Frame ${index + 1}`;
    const grid = layers.find(item => item.kind === 'grid' && item.cells.includes(layer));
    return grid?.kind === 'grid' ? `Grid cell ${grid.cells.indexOf(layer) + 1}` : 'Grid cell';
  }
  if (layer.kind === 'text') return 'Text';
  if (layer.kind === 'grid') return 'Grid';
  if (layer.kind === 'decorative-frame' || layer.kind === 'catalog-sticker') {
    return findAsset(layer.assetId)?.name ?? (layer.kind === 'decorative-frame' ? 'Decorative Frame' : 'Sticker');
  }
  return 'Sticker';
}

function updateEditingTools() {
  const tools = workspace.querySelector<HTMLElement>('.editor-tools');
  if (!tools) return;
  const selected = selectedLayer();
  const adjustment = mediaAdjustment;
  const focused = document.activeElement instanceof HTMLElement && tools.contains(document.activeElement)
    ? document.activeElement
    : undefined;
  const host = workspace.querySelector('#canvas-host');
  tools.classList.toggle('adjusting', Boolean(adjustment));
  tools.setAttribute('aria-label', adjustment ? 'Adjust media' : 'Editing tools');
  host?.classList.toggle('adjusting', Boolean(adjustment));
  if (!selected) {
    tools.replaceChildren();
    host?.removeAttribute('aria-describedby');
    return;
  }
  const composition = project()!.composition;
  const parent = decorativeParent(composition, selected.id);
  const target = editingTarget(selected);
  const photo = selected.kind === 'frame' && selected.photoId ? photoIndex.get(selected.photoId) : undefined;
  const targetLabel = photo ? `${target} · ${photo.name}` : target;
  const targetText = `<span class="editing-target" id="editing-target" title="${escape(targetLabel)}">${escape(targetLabel)}</span>`;
  host?.setAttribute('aria-describedby', 'editing-target');
  tools.innerHTML = targetText + (adjustment ? `
    <div class="adjustment-modes" role="group" aria-label="Media adjustment mode">
      <button type="button" data-action="adjust-mode:reframe" aria-pressed="${adjustment.mode === 'reframe'}">Reframe</button>
      <button type="button" data-action="adjust-mode:crop" aria-pressed="${adjustment.mode === 'crop'}">Crop</button>
    </div>
    ${adjustment.mode === 'crop' ? cropPresetMenu(adjustment) : `<label class="adjustment-field">Zoom <input id="crop-zoom" type="range" min="1" max="4" step="0.01" value="${adjustment.crop.zoom}"></label>`}
    <div class="adjustment-actions">
      ${button('reset-adjustment', 'Reset')}${button('cancel-adjustment', 'Cancel')}${button('apply-adjustment', 'Done', 'primary')}
    </div>
  ` : [
    ...(selected.kind === 'frame' ? [button('pick-active', selected.photoId ? 'Replace media' : 'Choose media'),
      ...(selected.photoId ? [button('adjust-media', 'Adjust media', '', missing.has(selected.photoId))] : [])] : []),
    ...(selected.kind === 'text' ? [button('edit-text', 'Edit text'), button('text-style:handwritten', 'Handwritten'), button('text-style:sans', 'Label'), button('text-style:serif', 'Title')] : []),
    ...(selected.kind === 'grid' ? [button('edit-grid', 'Grid layout')] : []),
    ...(selected.kind === 'decorative-frame' && decorativeSlots(selected).length ? [button('show-slots', 'Media slots')] : []),
    ...(selected.kind === 'paper-tape' || selected.kind === 'catalog-sticker' || selected.kind === 'decorative-frame' ||
      (selected.kind === 'frame' && composition.layers.includes(selected))
      ? [button('rotate-layer', selected.kind === 'paper-tape' || selected.kind === 'catalog-sticker' ? 'Rotate sticker' : 'Rotate frame')] : []),
    ...(parent ? [button(`select-layer:${parent.id}`, 'Select frame')] : [
      button('duplicate-layer', 'Duplicate layer'), button('remove-layer', 'Delete layer'),
    ]),
    button('deselect', 'Done'),
  ].join(''));
  if (focused?.dataset.action) focusEditingAction(focused.dataset.action);
  else if (focused?.id) tools.querySelector<HTMLElement>(`#${CSS.escape(focused.id)}`)?.focus({ preventScroll: true });
}

function cropPresetMenu(adjustment: MediaAdjustment) {
  const ratios = cropRatios.map(label => {
    const [width, height] = label.split(':').map(Number);
    return { label, ratio: width / height };
  });
  const active = ratios.find(({ ratio }) => ratio === adjustment.crop.ratio)?.label ??
    (adjustment.crop.bounds || adjustment.crop.ratio ? 'Custom' : 'Original');
  return `<details class="crop-presets">
    <summary class="editor-button" aria-label="Aspect ratio" aria-description="${active}" id="crop-preset-trigger"><span>Aspect ${active}</span>${icon('down')}</summary>
    <div class="project-menu-items" role="group" aria-label="Crop presets">
      <button type="button" data-action="crop-ratio:original" aria-pressed="${active === 'Original'}">Original</button>
      ${ratios.map(({ label, ratio }) => `<button type="button" data-action="crop-ratio:${ratio}"
        aria-pressed="${active === label}"><span class="crop-preset-shape" aria-hidden="true" style="--crop-ratio:${ratio}"></span>${label}</button>`).join('')}
    </div>
  </details>`;
}

function focusEditingAction(action: string) {
  workspace.querySelector<HTMLButtonElement>(`.editor-tools [data-action="${CSS.escape(action)}"]`)?.focus();
}

function finishMediaAdjustment(apply: boolean) {
  const adjustment = mediaAdjustment;
  if (!adjustment) return;
  const frame = selectedLayer();
  mediaAdjustment = undefined;
  editor?.adjust();
  if (apply && frame?.kind === 'frame' && frame.id === adjustment.id &&
      JSON.stringify(frame.crop) !== JSON.stringify(adjustment.crop)) {
    frame.crop = adjustment.crop;
    persist(true);
  }
  updateInspector();
  updateHistoryButtons();
  workspace.querySelector<HTMLElement>('#canvas-host')?.focus({ preventScroll: true });
}

function updateInspector(rememberScroll = true) {
  updateEditingTools();
  const panel = workspace.querySelector<HTMLElement>('#inspector');
  const current = project();
  if (!panel || panel.hidden || !current || !inspectorMode) return;
  if (rememberScroll) rememberInspectorScroll();
  const layer = selectedLayer();
  const parent = decorativeParent(current.composition, layer?.id);
  const decorative = layer?.kind === 'decorative-frame' ? layer : parent;
  if ((layer?.kind !== 'frame' || parent) && fillScope === 'slot') fillScope = 'carousel';
  const fields = ['x', 'y', 'w', 'h'] as const;
  panel.setAttribute('aria-label', inspectorMode === 'layers' ? 'Layers' : 'Fill');
  const scroll = inspectorScroll.get(inspectorMode);
  panel.dataset.mode = inspectorMode;
  const activeControl = document.activeElement;
  panel.innerHTML = `
    <div class="panel-heading"><h2>${inspectorMode === 'layers' ? 'Layers' : 'Fill'}</h2>
      ${editorButton('close-inspector', 'Close inspector', 'close', { compact: true })}</div>
    <div class="inspector-content" ${mediaAdjustment ? 'inert' : ''}>
    ${inspectorMode === 'layers' ? `<section>
      <div class="layer-list" role="group" aria-label="Select layer">${current.composition.layers.map((item, index) => {
        const photo = item.kind === 'frame' && item.photoId ? photoIndex.get(item.photoId) : undefined;
        const title = item.kind === 'text' ? item.text.split('\n')[0] || 'Caption'
          : item.kind === 'paper-tape' ? stickerStyles[item.style ?? 'tape']
          : item.kind === 'frame' ? photo?.name ?? `Frame ${index + 1}` : editingTarget(item);
        const slide = layerStartSlide(item.x, current.composition.count) + 1;
        return `<button type="button" class="layer-item" data-layer-id="${escape(item.id)}" data-action="select-layer:${escape(item.id)}" aria-pressed="${activeLayer === item.id || parent?.id === item.id}" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Delete"
          title="${escape(title)}"><span class="layer-sample" aria-hidden="true">
            ${icon(item.kind === 'text' ? 'caption' : photo ? 'photos' : 'frame')}
            ${item.kind === 'frame' && (photo || item.fill) ? `<canvas width="80" height="56" data-layer-sample="${escape(item.id)}" hidden></canvas>` : ''}
          </span><span class="layer-name">${escape(title)}</span>
          <span class="layer-slide"><span class="sr-only">Slide </span><span>${slide}</span></span>
          <span class="layer-grip" aria-hidden="true">${icon('grip')}</span></button>`;
      }).reverse().join('') || '<p class="hint">Add a frame or caption to start layering.</p>'}</div>
      ${layer && !parent ? `<div class="button-row">${button('remove-layer', 'Delete', 'warning')}</div>
        <div class="geometry">${(current.composition.layers.includes(layer) ? fields : []).map((field, index) => `<label>${['X', 'Y', 'Width', 'Height'][index]}<input type="number" data-geometry="${field}" value="${Math.round(layer[field])}"></label>`).join('')}</div>` : ''}
    </section>
    ${decorative ? `<section><h2>Media slots</h2>
      <div class="asset-slots" role="group" aria-label="Media slots">${decorativeSlots(decorative).map(({ frame }, index) => {
        const photo = frame.photoId && photoIndex.get(frame.photoId);
        const name = `Media slot ${index + 1}`;
        const description = !frame.photoId ? 'Empty' : !photo ? 'Missing original' :
          missing.has(photo.id) ? `Missing: ${photo.name}` : photo.name;
        return `<button type="button" data-action="select-layer:${escape(frame.id)}" aria-pressed="${layer?.id === frame.id}">
          <span>${name}</span><small>${escape(description)}</small></button>`;
      }).join('')}</div>
      ${layer?.kind === 'frame' ? button('remove-photo', 'Clear media', '', !layer.photoId) : ''}
    </section>` : layer?.kind === 'frame' ? `<section><h2>Photo</h2>
      ${layer.photoId && missing.has(layer.photoId) ? '<p class="warning">Missing original</p>' : ''}
      <div class="button-row">${button('pick-active', layer.photoId ? 'Replace photo' : 'Add photo')}${button('remove-photo', 'Clear photo', '', !layer.photoId)}</div>
      <label class="field-row">Border <input id="border-color" type="color" value="${escape(layer.border ?? '#f9f4e8')}"></label>
      <label class="field-row">Border width <input id="border-width" type="range" min="0" max="25" value="${layer.borderWidth ?? 0}"></label>
    </section>` : layer?.kind === 'grid' ? `<section><h2>Grid</h2>
      <label>Layout <select id="grid-layout">${gridPresets.map(([id, name]) => option(id, name, layer.layout)).join('')}</select></label>
      <label>Gap <input id="grid-gap" type="range" min="0" max="40" value="${layer.gap}"></label>
    </section>` : layer?.kind === 'text' ? `<section><h2>Caption</h2>
      <textarea id="caption" aria-label="Caption text" rows="3">${escape(layer.text)}</textarea>
      <label class="field-row">Text color <input id="text-color" type="color" value="${escape(layer.color)}"></label>
      <label class="field-row">Text size <input id="text-size" type="range" min="8" max="90" value="${layer.size}"></label>
      <label class="field-row">Typeface <select id="text-face">${option('serif', 'Serif', layer.font ?? (layer.serif ? 'serif' : 'sans'))}${option('sans', 'Sans serif', layer.font ?? (layer.serif ? 'serif' : 'sans'))}${option('handwritten', 'Handwritten', layer.font)}</select></label>
      <label class="field-row">Alignment <select id="text-align">${['left', 'center', 'right'].map(align => option(align, align, layer.align ?? 'left')).join('')}</select></label>
      <label class="field-row">Opacity <input id="text-opacity" type="range" min="0" max="1" step="0.01" value="${layer.opacity ?? 1}"></label>
    </section>` : ''}
    ` : `<section>
      <label><span class="sr-only">Fill target</span><select id="fill-scope">${option('carousel', 'Whole carousel', fillScope)}
        ${option('slide', `Slide ${activeSlide + 1}`, fillScope)}${layer?.kind === 'frame' && !parent ? option('slot', 'Selected frame', fillScope) : ''}
      </select></label><div id="fill-controls"></div>
    </section>`}
    ${missing.size ? button('relink', 'Relink missing photos', 'warning') : ''}
    </div>
  `;
  if (scroll) {
    panel.querySelector('.layer-list')?.scrollTo({ top: scroll.list });
    panel.querySelector('.inspector-content')?.scrollTo({ top: scroll.content });
  }
  if (activeControl instanceof HTMLButtonElement && activeControl.dataset.action && !activeControl.isConnected) {
    panel.querySelector<HTMLButtonElement>(`[data-action="${CSS.escape(activeControl.dataset.action)}"]`)?.focus({ preventScroll: true });
  }
  paintFillControls();
  paintLayerSamples();
}

function paintLayerSamples() {
  if (view !== 'editor' || inspectorMode !== 'layers') return;
  const layers = new Map(project()?.composition.layers.map((layer) => [layer.id, layer]));
  for (const canvas of workspace.querySelectorAll<HTMLCanvasElement>('[data-layer-sample]')) {
    const layer = layers.get(canvas.dataset.layerSample ?? '');
    if (layer?.kind !== 'frame') continue;
    const image = layer.photoId ? images.get(layer.photoId) : undefined;
    canvas.hidden = !image && !layer.fill;
    if (canvas.hidden) continue;
    const ctx = canvas.getContext('2d')!;
    const visibleWidth = layerWidth(layer);
    const scale = Math.min(canvas.width / visibleWidth, canvas.height / layer.h);
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, (canvas.width - visibleWidth * scale) / 2 - layer.x * scale,
      (canvas.height - layer.h * scale) / 2 - layer.y * scale);
    ctx.save();
    ctx.beginPath();
    ctx.rect(layer.x, layer.y, visibleWidth, layer.h);
    ctx.clip();
    if (layer.fill) drawFill(ctx, layer.fill, layer);
    if (image) {
      drawFrameImage(ctx, layer, image);
    }
    ctx.restore();
  }
}

function currentFill() {
  const current = project()?.composition;
  const layer = selectedLayer();
  if (!current) return;
  return fillScope === 'slide' ? current.slides[activeSlide] : fillScope === 'slot' && layer?.kind === 'frame' ? layer.fill : current.background;
}

function assignFill(fill?: Fill) {
  const current = project()?.composition;
  const layer = selectedLayer();
  if (!current) return;
  if (fillScope === 'slide') {
    if (fill) current.slides[activeSlide] = fill;
    else delete current.slides[activeSlide];
  } else if (fillScope === 'slot' && layer?.kind === 'frame') layer.fill = fill;
  else current.background = fill ?? { color: '#efebe1' };
  editor?.redraw();
  if (fill?.imageId) loadEditorImages();
  persist(true);
}

function paintFillControls() {
  const control = workspace.querySelector('#fill-controls');
  if (!control) return;
  const fill = currentFill();
  control.innerHTML = `
    ${fillScope !== 'slot' && (fill?.imageId || hasArtwork('background')) ? `<div class="background-image-control">
      ${hasArtwork('background') ? button('background-picker', fill?.imageId ? 'Change background' : 'Choose background') : ''}
      ${fill?.imageId ? `<canvas class="texture-sample" width="240" height="42" aria-hidden="true"></canvas>
        <span>${escape(findAsset(fill.imageId)?.name ?? 'Image background')}</span>
        ${findAsset(fill.imageId)?.seamless ? `<label class="field-row">Repeat seamless image <input id="background-repeat" type="checkbox" ${fill.repeat ? 'checked' : ''}></label>` : ''}
        ${button('clear-background-image', 'Remove image')}` : ''}
    </div>` : ''}
    <div class="palette">${palette.map((color) =>
      `<button type="button" data-action="fill:${color}" style="--chip:${color}" aria-label="Color ${color}" aria-pressed="${fill?.color === color}"></button>`).join('')}</div>
    <label class="field-row">Custom color <input id="fill-color" type="color" value="${escape(fillStyle(fill))}"></label>
    <label class="field-row">Texture <select id="texture">${option('', 'None', fill?.texture ?? '')}${Object.entries(textureNames).map(
      ([key, name]) => option(key, name, fill?.texture)).join('')}</select></label>
    ${fill?.texture ? `${fill.imageId ? '' : '<canvas class="texture-sample" width="240" height="28" aria-hidden="true"></canvas>'}<label class="field-row">Intensity <input id="intensity" type="range" min="0" max="1" step="0.01" value="${fill.intensity ?? 0.65}"></label>` : ''}
    ${fill && fillScope !== 'carousel' ? button('clear-fill', 'Clear fill') : ''}
  `;
  paintTextureSample();
}

function paintTextureSample() {
  const sample = workspace.querySelector<HTMLCanvasElement>('.texture-sample');
  const fill = currentFill();
  if (sample && fill) drawFill(sample.getContext('2d')!, fill, { x: 0, y: 0, w: sample.width, h: sample.height });
}

function openModal(contents: string, name: string, className = '') {
  placementPicker = undefined;
  disposePickerThumbnails?.();
  disposePickerThumbnails = undefined;
  modal.className = className;
  modal.setAttribute('aria-label', name);
  modal.innerHTML = contents;
  if (!modal.open) modal.showModal();
  else modal.querySelector<HTMLButtonElement>('button')?.focus();
}

function modalHeading(title: string, subtitle = '', closeButton = true) {
  return `<div class="modal-heading"><div><h2>${escape(title)}</h2>${subtitle ? `<p>${escape(subtitle)}</p>` : ''}</div>
    ${closeButton ? button('close', 'Close') : ''}</div>`;
}

const assetPickerTitles: Record<AssetType, string> = {
  sticker: 'Stickers', frame: 'Decorative Frames', background: 'Backgrounds',
};

function builtInStickerButtons() {
  return Object.entries(stickerStyles).map(([style, label]) => button(`insert-sticker:${style}`, label)).join('');
}

function showAssetPicker(type: AssetType) {
  const title = assetPickerTitles[type];
  openModal(`${modalHeading(title)}
    <div class="library-tools asset-filters">
      <label class="photo-search"><span class="sr-only">Search assets</span><input type="search" id="asset-query" placeholder="Search name, tag, or color" autofocus></label>
      <label>Collection <select id="asset-collection">${option('', 'All collections')}
        ${artworkCatalog.collections.map(({ id, name }) => option(id, name)).join('')}</select></label>
      <label>Sort <select id="asset-sort">${option('name', 'Name A–Z')}${option('reverse', 'Name Z–A')}</select></label>
      <label class="asset-favorites"><input type="checkbox" id="asset-favorites"> Favorites</label>
    </div>
    <div id="asset-results" class="picker-grid" aria-label="${title}" data-asset-type="${type}"></div>
    ${type === 'sticker' ? `<section class="asset-built-ins"><h3>Paper stickers</h3><div class="button-row">${builtInStickerButtons()}</div></section>` : ''}
    ${type === 'frame' ? `<div class="modal-actions">${button('add-frame', 'Add plain frame')}</div>` : ''}
  `, title, 'picker-dialog asset-picker');
  drawAssetResults();
}

function drawAssetResults() {
  const results = modal.querySelector<HTMLElement>('#asset-results');
  if (!results) return;
  const type = results.dataset.assetType;
  const query = modal.querySelector<HTMLInputElement>('#asset-query')!.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const collection = modal.querySelector<HTMLSelectElement>('#asset-collection')!.value;
  const reverse = modal.querySelector<HTMLSelectElement>('#asset-sort')!.value === 'reverse';
  const favoritesOnly = modal.querySelector<HTMLInputElement>('#asset-favorites')!.checked;
  const favorites = new Set(library.assetFavorites);
  const assets = artworkCatalog.assets.filter(asset => asset.type === type && !asset.hidden &&
    (!collection || asset.collections.includes(collection)) && (!favoritesOnly || favorites.has(asset.id)) &&
    query.every(token => [asset.name, ...asset.tags, ...asset.colors].some(value => value.toLowerCase().includes(token))));
  assets.sort((a, b) => (reverse ? -1 : 1) * (a.name.localeCompare(b.name) || a.id.localeCompare(b.id)));
  const active = document.activeElement;
  const action = active instanceof HTMLButtonElement && results.contains(active) ? active.dataset.action : undefined;
  results.innerHTML = assets.map(asset => {
    const favorite = favorites.has(asset.id);
    return `<div class="asset-card">
      <button type="button" class="picker-card" data-action="place-asset:${escape(asset.id)}" aria-label="${escape(asset.name)}">
        <span class="asset-artwork" aria-hidden="true"></span>
        <span class="picker-filename" title="${escape(asset.name)}">${escape(asset.name)}</span>
        ${asset.mediaSlots?.length ? `<small>${asset.mediaSlots.length} media ${asset.mediaSlots.length === 1 ? 'slot' : 'slots'}</small>` : ''}
      </button>
      <button type="button" class="favorite-asset" data-action="favorite-asset:${escape(asset.id)}" aria-pressed="${favorite}"
        aria-label="Favorite ${escape(asset.name)}" title="Favorite ${escape(asset.name)}">${icon('favorite')}</button>
    </div>`;
  }).join('') || '<p class="picker-empty" role="status">No assets match these filters.</p>';
  for (const [index, artwork] of [...results.querySelectorAll('.asset-artwork')].entries()) {
    void assetFileUrl(assets[index].thumbnail)?.then(url => {
      if (!artwork.isConnected) return;
      const image = new Image();
      image.alt = '';
      image.src = url;
      artwork.append(image);
    }).catch(report);
  }
  if (action) {
    const button = results.querySelector<HTMLButtonElement>(`[data-action="${CSS.escape(action)}"]`);
    (button ?? modal.querySelector<HTMLInputElement>('#asset-favorites'))?.focus({ preventScroll: true });
  }
}

function placeCatalogAsset(id: string) {
  const current = project();
  const asset = findAsset(id);
  if (!current || !asset || asset.hidden) return;
  modal.close();
  if (asset.type === 'background') {
    if (fillScope === 'slot') return;
    const { color, texture, intensity } = currentFill() ?? { color: '#efebe1' };
    assignFill({ color, texture, intensity, imageId: asset.id });
    paintFillControls();
    workspace.querySelector<HTMLButtonElement>('[data-action="background-picker"]')?.focus();
    return;
  }
  finishMediaAdjustment(false);
  const composition = current.composition;
  const width = compositionSlideWidth(composition);
  const height = slideHeight(composition);
  const factor = asset.type === 'frame' ? 0.72 : 0.3;
  const scale = Math.min(width * factor / asset.width, height * factor / asset.height);
  const w = asset.width * scale;
  const h = asset.height * scale;
  const box = { id: crypto.randomUUID(), assetId: asset.id, w, h,
    x: activeSlide * width + (width - w) / 2, y: (height - h) / 2 };
  const layer: Layer = asset.type === 'frame'
    ? { ...box, kind: 'decorative-frame', slots: {} }
    : { ...box, kind: 'catalog-sticker' };
  if (layer.kind === 'decorative-frame') decorativeSlots(layer);
  composition.layers.push(layer);
  activeLayer = layer.id;
  if (layer.kind === 'decorative-frame') {
    inspectorMode = 'layers';
    lastEditorPanel = 'inspector';
    syncEditorPanels();
  } else updateInspector();
  buildEditor();
  loadEditorImages();
  persist(true);
}


function askName(title: string, action: string, value: string) {
  openModal(`${modalHeading(title)}<form data-form="${action}">
    <label>Name <input name="name" required maxlength="120" value="${escape(value)}" autofocus></label>
    <button class="primary" type="submit">Create</button>
  </form>`, title);
  modal.querySelector('input')?.select();
}

let previewIndex = 0;
let previewIds: string[] = [];

function inspectPhoto(index: number) {
  previewIds = libraryPhotos().map((photo) => photo.id);
  previewIndex = index;
  drawPhotoPreview();
}

let libraryVideo: HTMLVideoElement | undefined;

function drawPhotoPreview() {
  if (libraryVideo) disposeVideo(libraryVideo);
  libraryVideo = undefined;
  const photo = photoIndex.get(previewIds[previewIndex]);
  if (!photo) return;
  openModal(`${modalHeading(photo.name, `${previewIndex + 1} of ${previewIds.length}`)}
    <div id="photo-large" class="photo-large">${missing.has(photo.id) ? 'Original unavailable' : 'Opening photo…'}</div>
    <div class="modal-actions">
      ${button('photo-prev', 'Previous', '', previewIndex === 0)}
      ${button('photo-next', 'Next', '', previewIndex === previewIds.length - 1)}
      ${button(`favorite:${photo.id}`, library.favorites.includes(photo.id) ? 'Remove favorite' : 'Favorite')}
    </div>`, 'Photo preview', 'photo-dialog');
  const container = modal.querySelector('#photo-large')!;
  if (isClip(photo) && !missing.has(photo.id)) {
    void openVideo(photo).then(video => {
      if (!container.isConnected) { disposeVideo(video); return; }
      libraryVideo = video;
      video.controls = true;
      video.setAttribute('aria-label', photo.name);
      container.replaceChildren(video);
    }).catch(report);
  } else if (!missing.has(photo.id)) void photoImage(photo, 1600).then((image) => {
    if (!container.isConnected) return;
    image.alt = photo.name;
    container.replaceChildren(image);
  }).catch(() => {
    if (container.isConnected) container.textContent = 'Could not open this photo.';
  });
}

function openPicker(layerId?: string, importedIds: string[] = []) {
  const current = project();
  const layer = current && findLayer(current.composition, layerId);
  if (!current || (layerId && layer?.kind !== 'frame')) return;
  const title = layer?.kind === 'frame' && layer.photoId ? 'Replace media' : 'Choose media';
  openModal(`${modalHeading(title, layer ? editingTarget(layer) : '')}
    ${placementControls('picker')}
    <section class="picker-import-results" aria-labelledby="picker-import-heading" hidden>
      <h3 id="picker-import-heading">From this import</h3>
      <div class="picker-grid"></div>
    </section>
    <div class="picker-grid" id="placement-results" role="region" aria-label="Library results"></div>
    <div class="modal-actions">${button('import-folder', 'Import folder')}${button('import-photos', 'Import')}</div>`,
  'Photo Library picker', 'picker-dialog');
  placementPicker = { layerId, importedIds };
  drawPlacementResults('picker');
  void refreshMissing().catch(report);
}

let pendingFormat: Pick<Composition, 'ratio' | 'customRatio' | 'pageHeight'> | undefined;

function chooseFormat(composition: Composition) {
  openModal(`${modalHeading('Project format')}
    <form data-form="format">
      <label>Ratio <select name="ratio">${projectRatios.map(ratio => option(ratio, ratio === 'custom' ? 'Custom' : ratio, composition.ratio)).join('')}</select></label>
      <div class="geometry">
        <label>Custom width <input type="number" name="width" min="1" value="${composition.customRatio?.width ?? 4}"></label>
        <label>Custom height <input type="number" name="height" min="1" value="${composition.customRatio?.height ?? 5}"></label>
      </div>
      <p role="alert" id="format-error"></p>
      <button type="submit" class="primary">Preview format</button>
    </form>`, 'Project format');
}

function showPreview(template?: Template, format?: typeof pendingFormat) {
  const sample = template && example(template);
  const current = project()?.composition;
  const composition = sample?.composition ?? (format && current ? { ...current, ...format } : current);
  if (!composition) return;
  const opener = template ? `example:${template.id}` : 'preview';
  previewReturnFocus = format ? undefined : workspace.querySelector<HTMLButtonElement>(`[data-action="${CSS.escape(opener)}"]`) ?? undefined;
  const title = template?.name ?? (format ? 'Format preview' : 'Carousel preview');
  openModal(`${modalHeading(title)}
    <div id="swipe" class="swipe" role="region" tabindex="0" aria-label="Swipe through slides" aria-keyshortcuts="ArrowLeft ArrowRight"></div>
    <div class="modal-actions preview-actions">${button('preview-prev', 'Previous')}<span id="preview-counter" aria-live="polite"></span>${button('preview-next', 'Next')}
    ${template ? button(`create-from:${template.id}`, 'Use this template', 'primary') : format ? button('apply-format', 'Apply format', 'primary') : ''}</div>`,
  title, 'swipe-dialog');
  const host = modal.querySelector<HTMLElement>('#swipe')!;
  const width = Math.max(1, Math.floor(Math.min(modal.clientWidth - 44, (window.innerHeight - 245) * compositionSlideWidth(composition) / slideHeight(composition), 480)));
  host.style.width = `${width}px`;
  const counter = modal.querySelector('#preview-counter')!;
  const previous = modal.querySelector<HTMLButtonElement>('[data-action="preview-prev"]')!;
  const next = modal.querySelector<HTMLButtonElement>('[data-action="preview-next"]')!;
  swiping?.dispose();
  swiping = preview(host, {
    composition, images: sample?.images ?? images, slide: template ? 0 : activeSlide, size: width,
    slideChanged: slide => {
      const count = `${slide + 1} / ${composition.count}`;
      if (counter.textContent !== count) counter.textContent = count;
      const atStart = slide === 0;
      const atEnd = slide === composition.count - 1;
      const focused = document.activeElement;
      if ((atStart && focused === previous) || (atEnd && focused === next)) host.focus({ preventScroll: true });
      previous.disabled = atStart;
      next.disabled = atEnd;
    },
  });
  if (sample) void loadShowcase().then(() => swiping?.redraw()).catch(report);
  void loadCompositionAssets(composition).then(() => { if (host.isConnected) swiping?.redraw(); });
  host.focus({ preventScroll: true });
}

function placePhoto(id: string, layer = selectedLayer()) {
  const current = project();
  if (!current || !photoIndex.has(id) || missing.has(id)) return;
  if (layer?.kind !== 'frame') {
    announce('Select a frame before placing a photo.');
    return;
  }
  const existingImage = layer.photoId === id;
  if (!existingImage) assignPhoto(layer, id);
  activeLayer = layer.id;
  mediaAdjustment = undefined;
  updateInspector();
  buildEditor();
  loadEditorImages();
  drawHeader();
  persist(true);
  if (modal.open) {
    if (placementPicker) placementBrowser.pickerScroll = modal.querySelector('#placement-results')!.scrollTop;
    modal.close();
  }
}

function drawImportReview(review: ImportReview) {
  const registered = new Map(library.photos.map((photo) => [photo.path, photo.id]));
  const count = review.candidates.length;
  const destination = view === 'library' && library.albums.some((album) => album.id === filter) ? `album:${filter}` : 'library';
  openModal(`${modalHeading('Review import', count ? `${count.toLocaleString()} supported ${count === 1 ? 'file' : 'files'} found. Originals stay in place.` : '', false)}
    ${count ? `<div class="library-tools import-destination">
      <label>Destination <select id="import-destination">
        ${option('library', 'Library only', destination)}
        ${library.albums.map((album) => option(`album:${album.id}`, album.name, destination)).join('')}
        ${option('new-album', 'New album')}
      </select></label>
      <label id="import-album-field" hidden>Album name <input id="import-album-name" placeholder="e.g. November shoot" required></label>
    </div>
    <div class="picker-grid import-candidates">${review.candidates.map((photo, index) => {
      const reference = registered.get(photo.path);
      const video = isClip(photo);
      return `<label class="picker-card">
        <input type="checkbox" data-import-candidate="${index}" aria-label="${escape(photo.name)}" ${reference || video ? `aria-describedby="import-details-${index}"` : ''}>
        <span class="thumbnail" data-thumbnail="${index}" aria-hidden="true"></span>
        <span class="picker-filename" title="${escape(photo.path)}">${escape(photo.name)}</span>
        ${reference || video ? `<span class="import-candidate-detail" id="import-details-${index}">
          ${video ? '<span>Video</span>' : ''}
          ${reference ? `<span>Already in Library</span><span data-import-member="${escape(reference)}" hidden>Already in album</span>` : ''}
        </span>` : ''}
      </label>`;
    }).join('')}</div>` : '<p class="picker-empty">No supported JPEG, PNG or H.264 MP4 files found.</p>'}
    <div class="modal-actions selection-actions">
      ${count ? '<span id="import-count" aria-live="polite">0 selected</span>' : ''}
      ${button('close', 'Cancel')}
      ${count ? button('register-import:selected', 'Import selected', '', true) + button('register-import:all', 'Import all', 'primary') : ''}
    </div>`, 'Review import', 'picker-dialog import-review');
  if (count) {
    updateImportDestination();
    mountThumbnails(modal, true, (key) => review.candidates[Number(key)]);
    modal.querySelector<HTMLInputElement>('[data-import-candidate]')?.focus();
  }
}

function updateImportSelection(input: HTMLInputElement) {
  const review = importReview;
  const candidate = review?.candidates[Number(input.dataset.importCandidate)];
  if (!review || !candidate) return;
  if (input.checked) review.selected.add(candidate);
  else review.selected.delete(candidate);
  updateImportActions();
}

function importDestination() {
  const value = modal.querySelector<HTMLSelectElement>('#import-destination')?.value;
  const album = library.albums.find((item) => value === `album:${item.id}`);
  const newName = value === 'new-album' ? modal.querySelector<HTMLInputElement>('#import-album-name')!.value.trim() : undefined;
  return { album, newName };
}

function updateImportDestination() {
  const { album, newName } = importDestination();
  modal.querySelector<HTMLElement>('#import-album-field')!.hidden = newName === undefined;
  const members = new Set(album?.photos);
  for (const candidate of modal.querySelectorAll<HTMLElement>('[data-import-member]')) {
    candidate.hidden = !members.has(candidate.dataset.importMember!);
  }
  updateImportActions();
}

function updateImportActions() {
  const count = importReview!.selected.size;
  const { newName } = importDestination();
  const valid = newName !== '';
  modal.querySelector('#import-count')!.textContent = `${count.toLocaleString()} selected`;
  const selected = modal.querySelector<HTMLButtonElement>('[data-action="register-import:selected"]')!;
  const all = modal.querySelector<HTMLButtonElement>('[data-action="register-import:all"]')!;
  selected.disabled = !count || !valid;
  all.disabled = !valid;
  selected.classList.toggle('primary', !!count);
  all.classList.toggle('primary', !count);
}

async function importPaths(paths: string[]) {
  if (!paths.length || importReview || !ready) return;
  const opener = document.activeElement;
  const picker = modal.open ? placementPicker : undefined;
  const current = project();
  const action = opener instanceof HTMLButtonElement && modal.contains(opener) ? opener.dataset.action : undefined;
  const onClose = picker && ((entries?: Photo[]) => {
    if (view !== 'editor' || project() !== current) return;
    openPicker(picker.layerId, entries?.map(({ id }) => id) ?? picker.importedIds);
    const focus = entries && modal.querySelector<HTMLButtonElement>('.picker-import-results:not([hidden]) button');
    const returnButton = action ? modal.querySelector<HTMLButtonElement>(`button[data-action="${CSS.escape(action)}"]`) : null;
    (focus || returnButton)?.focus({ preventScroll: true });
  });
  const review: ImportReview = { candidates: [], selected: new Set(), onClose, opener: opener instanceof HTMLElement ? opener : undefined };
  importReview = review;
  openModal(`${modalHeading('Review import', '', false)}<p role="status">Finding supported files…</p>
    <div class="modal-actions">${button('close', 'Cancel')}</div>`, 'Review import', 'picker-dialog import-review');
  try {
    const candidates = await files.scanImportCandidates(paths);
    if (importReview !== review || !modal.open) return;
    review.candidates = candidates.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }) || a.path.localeCompare(b.path));
    drawImportReview(review);
  } catch (error) {
    if (importReview !== review || !modal.open) return;
    openModal(`${modalHeading('Review import', '', false)}<p role="alert">Could not review the source. ${escape(errorText(error))}</p>
      <div class="modal-actions">${button('close', 'Cancel')}</div>`, 'Review import', 'picker-dialog import-review');
  }
}

function registerImport(candidates: Photo[]) {
  const known = new Map(library.photos.map((photo) => [photo.path, photo]));
  let added = 0;
  const entries = candidates.map((candidate) => {
    const existing = known.get(candidate.path);
    if (existing) return existing;
    const entry = photoIndex.has(candidate.id) ? { ...candidate, id: crypto.randomUUID() } : candidate;
    photoIndex.set(entry.id, entry);
    library.photos.push(entry);
    known.set(entry.path, entry);
    added++;
    return entry;
  });
  return { entries, added };
}

function finishImport(scope: string) {
  const review = importReview;
  if (!review || !modal.open) return;
  const candidates = scope === 'all' ? review.candidates : review.candidates.filter((photo) => review.selected.has(photo));
  const { album: destination, newName } = importDestination();
  if (!candidates.length || newName === '') return;
  const album = newName ? createAlbum(newName) : destination;
  const { entries, added } = registerImport(candidates);
  let memberships = 0;
  if (album) {
    const ids = new Set(album.photos);
    const previousCount = ids.size;
    for (const entry of entries) ids.add(entry.id);
    memberships = ids.size - previousCount;
    album.photos = [...ids];
  }
  if (added || memberships) persist();
  review.entries = entries;
  modal.close();
  if (view === 'editor') {
    const trayAlbum = workspace.querySelector<HTMLSelectElement>('#placement-tray-album');
    if (newName && trayAlbum) trayAlbum.innerHTML = placementAlbumOptions();
    drawPlacementResults('tray');
  } else {
    filter = album?.id ?? 'all';
    const options = libraryPhotoOptions();
    options.query = '';
    options.filter = 'all';
    if (view === 'library') drawLibrary();
    else show('library');
  }
  const reused = entries.length - added;
  const libraryResult = added
    ? `Imported ${added} ${added === 1 ? 'photo' : 'photos'}.${reused ? ` ${reused} already in the Library.` : ''}`
    : `${reused === 1 ? 'This original is' : 'These originals are'} already in the Library.`;
  const albumResult = album ? memberships
    ? ` Added ${memberships} to ${album.name}.`
    : ` ${new Set(entries.map((entry) => entry.id)).size} already in ${album.name}.` : '';
  announce(libraryResult + albumResult);
  void refreshMissing().catch(report);
}

async function relink() {
  await refreshMissing();
  const folder = await files.pickFolder();
  if (typeof folder !== 'string') return;
  const result = await files.relink(folder, library.photos);
  const replacements = new Map(result.photos.map((photo) => [photo.id, photo]));
  library.photos = library.photos.map((photo) => replacements.get(photo.id) ?? photo);
  for (const photo of result.photos) removeMedia(photo.id);
  updateIndex();
  persist();
  await refreshMissing();
  if (view === 'editor') loadEditorImages();
  announce(`Relinked ${result.photos.length} ${result.photos.length === 1 ? 'photo' : 'photos'}.${result.ambiguous ? ` ${result.ambiguous} could not be matched uniquely.` : ''}`);
}

async function exportProject() {
  const current = project();
  if (!current || exporting) return;
  const composition = structuredClone(current.composition);
  exporting = true;
  drawHeader();
  const originals = new Map<string, Media>();
  try {
    const folder = await files.pickFolder();
    if (typeof folder !== 'string') return;
    await Promise.all([refreshMissing(), loadCompositionAssets(composition)]);

    const slides: number[][] = [];
    for (let i = 0; i < composition.count; i++) {
      announce(`Rendering slide ${i + 1} of ${composition.count}…`);
      const used = new Set(mediaFrames(composition).flatMap((layer) => layer.photoId &&
        mediaIntersectsSlide(composition, layer, i, compositionSlideWidth(composition)) ? [layer.photoId] : []));
      for (const [id, source] of originals) {
        if (used.has(id)) continue;
        if (isVideo(source)) disposeVideo(source);
        originals.delete(id);
      }
      for (const photo of photos(used)) {
        if (missing.has(photo.id) || originals.has(photo.id)) continue;
        try {
          originals.set(photo.id, await (isClip(photo) ? openVideo(photo) : photoImage(photo)));
        } catch (error) {
          await refreshMissing();
          if (!missing.has(photo.id)) throw new Error(`Could not read ${photo.name}. ${errorText(error)}`);
        }
      }
      const motion = [...originals.values()].some(isVideo);
      const media = motion ? await mp4Slide(composition, i, originals) : await jpegSlide(composition, i, originals);
      slides.push(Array.from(new Uint8Array(await media.arrayBuffer())));
    }
    await files.export(folder, slides);
    announce(`Exported ${slides.length} ${slides.length === 1 ? 'slide' : 'slides'} to ${folder}`, { folder });
  } catch (error) {
    announce(`Could not export. ${errorText(error)}`, { warning: true });
  } finally {
    for (const source of originals.values()) if (isVideo(source)) disposeVideo(source);
    exporting = false;
    drawHeader();
  }
}

const blank = (square: boolean): Template => ({
  id: square ? 'blank-square' : 'blank-portrait', name: 'Blank',
  ratio: square ? '1:1' : '4:5', count: 1, layers: [], background: { color: '#efebe1' },
});
const catalog = () => [...templates, ...library.customTemplates ?? [], blank(false), blank(true)];

function activate(item: Project, destination: View, keepPanels = false) {
  if (!keepPanels) {
    fitEntire = false;
    showCuts = false;
    showPhotos = false;
    inspectorMode = undefined;
    lastEditorPanel = 'photos';
  }
  library.active = item.id;
  placementBrowser = placementBrowsers.get(item.id) ?? { ...defaultPhotoBrowseOptions, albumId: '', trayScroll: 0, pickerScroll: 0 };
  placementBrowsers.set(item.id, placementBrowser);
  item.updated = Date.now();
  activeSlide = Math.min(item.composition.count - 1, Math.max(0, item.editorSlide ?? 0));
  activeLayer = keepPanels ? undefined : item.editorLayer;
  if (keepPanels) {
    item.editorLayer = undefined;
    persist(true);
  }
  if (!histories.has(item.id)) histories.set(item.id, { past: [], present: snapshot(item), future: [] });
  mediaAdjustment = undefined;
  fillScope = 'carousel';
  persist();
  show(destination);
  if (!keepPanels) inspectorScroll.clear();
}

function updateChoice(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id];
}

function createAlbum(name: string) {
  const album = { id: crypto.randomUUID(), name, photos: [] as string[] };
  library.albums.push(album);
  return album;
}

function albumPhotos() {
  const album = library.albums.find((item) => item.id === filter);
  if (!album) return;
  const ids = new Set(album.photos);
  openModal(`${modalHeading(album.name, 'Choose photos for this album.')}
    <form data-form="album-photos"><div class="album-checklist">${library.photos.map((photo) =>
      `<label><input type="checkbox" name="photo" value="${escape(photo.id)}" ${ids.has(photo.id) ? 'checked' : ''}> ${escape(photo.name)}</label>`).join('') ||
      '<p>Import photos to start this album.</p>'}</div><button type="submit" class="primary">Save album</button></form>`, 'Edit album photos');
}

async function act(action: string) {
  const [command, arg = ''] = action.split(/:(.*)/s);
  const current = project();
  const layer = selectedLayer();
  if (!ready) return;
  if (['add-frame', 'add-text', 'insert-sticker', 'insert-grid', 'remove-layer'].includes(command)) {
    finishMediaAdjustment(false);
  }
  switch (command) {
    case 'example': {
      const template = featuredTemplates.find(item => item.id === arg);
      if (template) showPreview(template);
      break;
    }
    case 'view': show(arg as View); break;
    case 'filter': filter = arg; drawLibrary(); workspace.querySelector('.library-scroll')!.scrollTop = 0; break;
    case 'close': modal.close(); break;
    case 'new':
    case 'browse-templates':
      show('templates');
      workspace.querySelector('h1')?.focus({ preventScroll: true });
      break;
    case 'reset-photo-filters': {
      const options = libraryPhotoOptions();
      options.query = '';
      options.filter = 'all';
      drawLibrary();
      workspace.querySelector<HTMLInputElement>('#photo-query')?.focus();
      break;
    }
    case 'new-album': askName('New album', 'album', ''); break;
    case 'album-photos': albumPhotos(); break;
    case 'open': {
      const item = library.projects.find((item) => item.id === arg);
      if (item) activate(item, 'editor');
      break;
    }
    case 'duplicate': {
      const source = library.projects.find((item) => item.id === arg);
      if (!source) break;
      const copy = { ...structuredClone(source), id: crypto.randomUUID(), name: `${source.name} Copy`, updated: Date.now() };
      library.projects.push(copy);
      persist();
      drawProjects();
      break;
    }
    case 'share': {
      const item = library.projects.find((item) => item.id === arg);
      if (!item) break;
      const path = await files.saveProject(item.name);
      if (path) {
        await files.writeProject(path, makeTransfer(item, library.photos));
        announce('Saved project file.');
      }
      break;
    }
    case 'import-project': {
      const path = await files.openProject();
      if (typeof path !== 'string') break;
      const item = importTransfer(library, await files.readProject(path));
      updateIndex();
      activate(item, 'editor');
      await refreshMissing();
      break;
    }
    case 'create-from':
      if ((view === 'templates' || view === 'home') && catalog().some((template) => template.id === arg)) {
        swiping?.dispose();
        swiping = undefined;
        askName('New carousel', `new:${arg}`, 'Untitled carousel');
      }
      break;
    case 'confirm-template': {
      const template = catalog().find((item) => item.id === arg);
      if (view !== 'change-template' || !current || !template) break;
      openModal(`${modalHeading(`Apply ${template.name}?`, 'The new layout starts with empty frames. You can restore the current layout from Project options.')}
        <div class="modal-actions">${button(`replace-template:${arg}`, 'Apply template', 'primary')}</div>`, 'Confirm template change');
      break;
    }
    case 'replace-template': {
      const template = catalog().find((item) => item.id === arg);
      if (view !== 'change-template' || !current || !template) break;
      applyTemplate(current, template);
      current.editorSlide = 0;
      current.updated = Date.now();
      activate(current, 'editor', true);
      break;
    }
    case 'restore':
      if (current) { restoreComposition(current); current.updated = Date.now(); activate(current, 'editor', true); }
      break;
    case 'import-photos': {
      const paths = await files.pickPhotos();
      await importPaths(Array.isArray(paths) ? paths : paths ? [paths] : []);
      break;
    }
    case 'register-import': finishImport(arg); break;
    case 'import-folder': {
      const path = await files.pickFolder();
      if (typeof path === 'string') await importPaths([path]);
      break;
    }
    case 'relink':
      if (modal.open) modal.close();
      await relink();
      break;
    case 'photo': inspectPhoto(Number(arg)); break;
    case 'photo-prev': if (previewIndex > 0) { previewIndex--; drawPhotoPreview(); } break;
    case 'photo-next': if (previewIndex < previewIds.length - 1) { previewIndex++; drawPhotoPreview(); } break;
    case 'favorite':
      library.favorites = updateChoice(library.favorites, arg);
      persist();
      drawLibrary();
      if (modal.classList.contains('photo-dialog') && modal.open) drawPhotoPreview();
      break;
    case 'panel': {
      const expanded = workspace.querySelector(`[data-action="panel:${arg}"]`)?.getAttribute('aria-expanded') === 'true';
      if (arg === 'photos') {
        showPhotos = !expanded;
        if (showPhotos) {
          lastEditorPanel = 'photos';
          void refreshMissing().catch(report);
        }
      } else if (arg === 'layers' || arg === 'fill') {
        inspectorMode = expanded ? undefined : arg;
        if (inspectorMode) lastEditorPanel = 'inspector';
      }
      syncEditorPanels();
      break;
    }
    case 'close-photos':
    case 'close-inspector': {
      const panel = command === 'close-photos' ? 'photos' : inspectorMode;
      if (panel === 'photos') showPhotos = false;
      else inspectorMode = undefined;
      syncEditorPanels();
      workspace.querySelector<HTMLButtonElement>(`[data-action="panel:${panel}"]`)?.focus();
      break;
    }
    case 'select-layer': {
      const selection = current && findLayer(current.composition, arg);
      if (!current || !selection) break;
      selectEditorLayer(selection.id);
      mediaAdjustment = undefined;
      activeSlide = layerStartSlide(selection.x, current.composition.count);
      updateInspector();
      buildEditor();
      break;
    }
    case 'undo':
    case 'redo': travelHistory(command); break;
    case 'fit':
      fitEntire = !fitEntire;
      workspace.querySelector('#canvas-host')?.classList.toggle('fit-entire', fitEntire);
      workspace.querySelector('[data-action="fit"]')?.setAttribute('aria-pressed', String(fitEntire));
      buildEditor();
      break;
    case 'cuts':
      showCuts = !showCuts;
      workspace.querySelector('#canvas-host')?.classList.toggle('show-cuts', showCuts);
      workspace.querySelector('[data-action="cuts"]')?.setAttribute('aria-pressed', String(showCuts));
      break;
    case 'deselect':
      selectEditorLayer();
      mediaAdjustment = undefined;
      updateInspector();
      buildEditor();
      break;
    case 'media': openPicker(); break;
    case 'insert-photo':
      if (current && photoIndex.has(arg) && !missing.has(arg)) placePhoto(arg, addLayer(current.composition, activeSlide, 'frame'));
      break;
    case 'duplicate-layer':
      if (layer && current) {
        const copy = structuredClone(layer);
        copy.id = crypto.randomUUID();
        if (copy.kind === 'grid') copy.cells.forEach((cell, index) => { cell.id = `${copy.id}:${index}`; });
        if (copy.kind === 'decorative-frame') {
          for (const [slotId, slot] of Object.entries(copy.slots)) slot.id = `${copy.id}:${slotId}`;
        }
        editGeometry(current.composition, copy, { x: copy.x + 12, y: copy.y + 12 });
        current.composition.layers.push(copy);
        activeLayer = copy.id;
        buildEditor();
        updateInspector();
        persist(true);
      }
      break;
    case 'sticker':
      if (hasArtwork('sticker')) showAssetPicker('sticker');
      else openModal(`${modalHeading('Stickers')}<div class="button-row">${builtInStickerButtons()}</div>`, 'Stickers');
      break;
    case 'frame-picker': showAssetPicker('frame'); break;
    case 'background-picker': showAssetPicker('background'); break;
    case 'place-asset': placeCatalogAsset(arg); break;
    case 'favorite-asset': {
      if (!findAsset(arg)) break;
      library.assetFavorites = updateChoice(library.assetFavorites ?? [], arg);
      persist();
      drawAssetResults();
      break;
    }
    case 'show-slots':
      inspectorMode = 'layers';
      lastEditorPanel = 'inspector';
      syncEditorPanels();
      workspace.querySelector<HTMLButtonElement>('.asset-slots button')?.focus();
      break;
    case 'rotate-layer':
      if (layer && (layer.kind === 'paper-tape' || layer.kind === 'frame' ||
          layer.kind === 'catalog-sticker' || layer.kind === 'decorative-frame')) {
        layer.rotation = ((layer.rotation ?? 0) + Math.PI / 12) % (Math.PI * 2);
        editor?.redraw();
        persist(true);
      }
      break;
    case 'text-style':
      if (layer?.kind === 'text' && (arg === 'handwritten' || arg === 'serif' || arg === 'sans')) {
        layer.font = arg;
        layer.size = arg === 'serif' ? 38 : arg === 'sans' ? 14 : 24;
        layer.h = Math.max(layer.h, layer.size * 1.25);
        editor?.redraw();
        updateInspector();
        persist(true);
      }
      break;
    case 'edit-text': editCanvasText(); break;
    case 'insert-sticker':
      if (current && Object.hasOwn(stickerStyles, arg)) {
        modal.close();
        const tape = { id: crypto.randomUUID(), kind: 'paper-tape' as const, style: arg as keyof typeof stickerStyles, x: activeSlide * compositionSlideWidth(current.composition) + 55, y: 80, w: 80, h: 24 };
        current.composition.layers.push(tape);
        activeLayer = tape.id;
        updateInspector();
        buildEditor();
        persist(true);
      }
      break;
    case 'grid':
    case 'edit-grid':
      openModal(`${modalHeading('Grid layouts')}<div class="picker-grid">${gridPresets
        .map(([id, name]) => button(`${command === 'grid' ? 'insert-grid' : 'grid-layout'}:${id}`, name)).join('')}</div>`, 'Grid layouts');
      break;
    case 'insert-grid':
    case 'grid-layout':
      if (current && gridPresets.some(([id]) => id === arg)) {
        const grid = command === 'grid-layout' && layer?.kind === 'grid' ? layer : {
          id: crypto.randomUUID(), kind: 'grid' as const, layout: arg, gap: 6, dividers: {}, cells: [],
          x: activeSlide * compositionSlideWidth(current.composition) + 48, y: 72, w: 264, h: 294,
        };
        if (layer !== grid) current.composition.layers.push(grid);
        if (grid.layout !== arg) grid.dividers = {};
        grid.layout = arg;
        gridFrames(grid);
        activeLayer = grid.id;
        modal.close();
        inspectorMode = 'layers';
        lastEditorPanel = 'inspector';
        syncEditorPanels();
        buildEditor();
        loadEditorImages();
        persist(true);
      }
      break;
    case 'pick-active': if (layer) openPicker(layer.id); break;
    case 'assign-active': placePhoto(arg); break;
    case 'pick': {
      const target = current && placementPicker?.layerId && findLayer(current.composition, placementPicker.layerId);
      if (target) placePhoto(arg, target);
      break;
    }
    case 'save-template':
      if (current) askName('Save template', 'save-template', current.name);
      break;
    case 'format':
      if (current) chooseFormat(current.composition);
      break;
    case 'apply-format':
      if (current && pendingFormat) {
        Object.assign(current.composition, pendingFormat);
        modal.close();
        buildEditor();
        persist(true);
      }
      pendingFormat = undefined;
      break;
    case 'preview':
      await refreshMissing();
      if (view === 'editor' && project() === current && !modal.open) showPreview();
      break;
    case 'preview-prev': swiping?.step(-1); break;
    case 'preview-next': swiping?.step(1); break;
    case 'prev-slide': editor?.go(activeSlide - 1); break;
    case 'next-slide': editor?.go(activeSlide + 1); break;
    case 'export': await exportProject(); break;
    case 'reveal-export': {
      const folder = exportDestination;
      if (!folder) break;
      try {
        await files.revealExportFolder(folder);
      } catch (error) {
        if (exportDestination === folder) announce(`Could not reveal ${folder}. ${errorText(error)}`, { warning: true, folder });
      }
      break;
    }
    case 'add-slide':
    case 'remove-slide': {
      if (!current) break;
      const count = current.composition.count + (command === 'add-slide' ? 1 : -1);
      setSlideCount(current.composition, count);
      activeSlide = command === 'add-slide' ? count - 1 : Math.min(activeSlide, current.composition.count - 1);
      if (!selectedLayer()) { activeLayer = undefined; mediaAdjustment = undefined; }
      persist(true);
      show('editor');
      break;
    }
    case 'add-frame':
    case 'add-text':
      if (current) {
        if (modal.open) modal.close();
        activeLayer = addLayer(current.composition, activeSlide, command === 'add-frame' ? 'frame' : 'text').id;
        mediaAdjustment = undefined;
        inspectorMode = 'layers';
        lastEditorPanel = 'inspector';
        syncEditorPanels();
        buildEditor();
        if (command === 'add-text') {
          editCanvasText();
        }
        persist(true);
      }
      break;
    case 'remove-layer': {
      if (!layer || !current) break;
      if (decorativeParent(current.composition, layer.id)) {
        await act('remove-photo');
        break;
      }
      const layers = current.composition.layers;
      const index = layers.indexOf(layer);
      if (index >= 0) layers.splice(index, 1);
      else if (layer.kind === 'frame') delete layer.photoId;
      activeLayer = undefined;
      mediaAdjustment = undefined;
      updateInspector();
      buildEditor();
      loadEditorImages();
      persist(true);
      break;
    }
    case 'adjust-media':
      if (layer?.kind !== 'frame' || !layer.photoId || missing.has(layer.photoId)) break;
      mediaAdjustment = { id: layer.id, crop: structuredClone(layer.crop), mode: 'reframe' };
      editor?.adjust(mediaAdjustment);
      updateInspector();
      updateHistoryButtons();
      focusEditingAction('apply-adjustment');
      break;
    case 'adjust-mode':
      if (mediaAdjustment && (arg === 'crop' || arg === 'reframe')) {
        mediaAdjustment.mode = arg;
        updateEditingTools();
        focusEditingAction(action);
        editor?.redraw();
      }
      break;
    case 'crop-ratio':
      if (mediaAdjustment?.mode === 'crop') {
        delete mediaAdjustment.crop.bounds;
        if (arg === 'original') delete mediaAdjustment.crop.ratio;
        else mediaAdjustment.crop.ratio = Number(arg);
        updateEditingTools();
        workspace.querySelector<HTMLElement>('#crop-preset-trigger')?.focus();
        editor?.redraw();
      }
      break;
    case 'reset-adjustment':
      if (mediaAdjustment) {
        mediaAdjustment.crop = defaultCrop();
        updateEditingTools();
        focusEditingAction(action);
        editor?.redraw();
      }
      break;
    case 'apply-adjustment': finishMediaAdjustment(true); break;
    case 'cancel-adjustment': finishMediaAdjustment(false); break;
    case 'remove-photo':
      if (layer?.kind === 'frame') {
        delete layer.photoId;
        layer.crop = defaultCrop();
        updateInspector();
        buildEditor();
        loadEditorImages();
        persist(true);
      }
      break;
    case 'fill':
      assignFill({ ...currentFill(), color: arg });
      paintFillControls();
      break;
    case 'clear-background-image': {
      const fill = currentFill();
      if (fill) assignFill({ color: fill.color, texture: fill.texture, intensity: fill.intensity });
      paintFillControls();
      workspace.querySelector<HTMLButtonElement>('[data-action="background-picker"]')?.focus();
      break;
    }
    case 'clear-fill':
      assignFill();
      paintFillControls();
      break;
  }
}

root.addEventListener('click', (event) => {
  const target = (event.target as Element).closest<HTMLButtonElement>('button[data-action]');
  for (const menu of workspace.querySelectorAll<HTMLDetailsElement>('.project-menu[open], .add-menu[open], .crop-presets[open]')) {
    if (target || !menu.contains(event.target as Node)) {
      if (target && menu.classList.contains('add-menu') && menu.contains(target)) menu.querySelector('summary')?.focus();
      menu.open = false;
    }
  }
  if (target?.dataset.action) {
    const action = target.dataset.action;
    if (action === 'import-photos' || action === 'import-folder') target.focus();
    void act(action).then(() => {
      if (!target.isConnected && !modal.open && action.startsWith('favorite:')) {
        workspace.querySelector<HTMLButtonElement>(`button[data-action="${CSS.escape(action)}"]`)?.focus({ preventScroll: true });
      }
    }).catch(report);
  }
});

root.addEventListener('submit', (event) => {
  const form = event.target as HTMLFormElement;
  if (!form.dataset.form) return;
  event.preventDefault();
  const values = new FormData(form);
  const name = String(values.get('name') ?? '').trim();
  if (form.dataset.form === 'save-template' && name && view === 'editor') {
    const current = project();
    if (!current) return;
    (library.customTemplates ??= []).push(saveTemplate(current.composition, name));
    persist();
    modal.close();
    announce(`Saved ${name} to Templates.`);
  } else if (form.dataset.form === 'format') {
    const ratio = projectRatios.find(ratio => ratio === values.get('ratio'));
    const width = Number(values.get('width'));
    const height = Number(values.get('height'));
    if (!ratio) return;
    if (ratio === 'custom' && !validCustomRatio(width, height)) {
      form.querySelector('#format-error')!.textContent = 'Enter a custom height between 10% and 400% of its width.';
      return;
    }
    pendingFormat = { ratio: ratio as Ratio, pageHeight: slideHeight(project()!.composition), customRatio: ratio === 'custom' ? { width, height } : project()?.composition.customRatio };
    showPreview(undefined, pendingFormat);
  } else if (form.dataset.form.startsWith('new:') && name && (view === 'templates' || view === 'home')) {
    const templateId = form.dataset.form.slice(4);
    const template = catalog().find((item) => item.id === templateId);
    if (!template) return;
    const item = newProject(template, name);
    library.projects.push(item);
    activate(item, 'editor');

  } else if (form.dataset.form === 'album' && name) {
    filter = createAlbum(name).id;
    persist();
    modal.close();
    drawLibrary();
  } else if (form.dataset.form === 'album-photos') {
    const album = library.albums.find((item) => item.id === filter);
    if (album) album.photos = values.getAll('photo').map(String);
    persist();
    modal.close();
    drawLibrary();
  }
});

root.addEventListener('input', (event) => {
  const input = event.target as HTMLInputElement;
  const layer = selectedLayer();
  const value = input.value;
  if (input.id === 'import-album-name') {
    updateImportActions();
  } else if (input.id === 'asset-query') {
    drawAssetResults();
  } else if (input.id === 'photo-query') {
    libraryPhotoOptions().query = value;
    workspace.querySelector('.library-scroll')!.scrollTop = 0;
    drawLibraryResults();
  } else if (input.id.startsWith('placement-') && input.type === 'search') {
    changePlacementScope(input);
  } else if (input.id === 'thumbnail-size') {
    library.zoom = Number(value);
    workspace.querySelector<HTMLElement>('.photo-grid')?.style.setProperty('--thumb-size', `${value}px`);
  } else if (input.id === 'intensity') {
    const fill = currentFill();
    if (fill) { fill.intensity = Number(value); paintTextureSample(); editor?.redraw(); }
  } else if (input.id === 'crop-zoom' && mediaAdjustment) {
    mediaAdjustment.crop.zoom = Number(value);
    editor?.redraw();
  } else if (layer?.kind === 'frame') {
    if (input.id === 'border-width') layer.borderWidth = Number(value);
    if (input.id === 'border-color') layer.border = value;
    editor?.redraw();
  } else if (layer?.kind === 'text') {
    if (input.id === 'caption') {
      layer.text = value;
      layer.h = Math.max(layer.h, value.split('\n').length * layer.size * 1.25);
      const item = workspace.querySelector<HTMLButtonElement>('.layer-item[aria-pressed=true]');
      if (item) {
        item.title = value.split('\n')[0] || 'Caption';
        item.querySelector('.layer-name')!.textContent = item.title;
      }
    }
    if (input.id === 'text-size') {
      layer.size = Number(value);
      layer.h = Math.max(layer.h, layer.size * 1.25);
    }
    if (input.id === 'text-color') layer.color = value;
    editor?.redraw();
  }
});

root.addEventListener('change', (event) => {
  const target = event.target;
  if (target instanceof HTMLInputElement && target.dataset.importCandidate !== undefined) {
    updateImportSelection(target);
    return;
  }
  const input = event.target as HTMLInputElement;
  const value = input.value;
  const current = project();
  const layer = selectedLayer();
  if (input.id === 'import-destination') {
    updateImportDestination();
    return;
  }
  if (['asset-collection', 'asset-sort', 'asset-favorites'].includes(input.id)) {
    drawAssetResults();
    return;
  }
  if (input.id === 'photo-filter' || input.id === 'photo-sort') {
    const options = libraryPhotoOptions();
    if (input.id === 'photo-filter') options.filter = value;
    else options.sort = value;
    workspace.querySelector('.library-scroll')!.scrollTop = 0;
    drawLibraryResults();
    return;
  }
  if (input.id.startsWith('placement-')) {
    if (input.tagName === 'SELECT') changePlacementScope(input);
    return;
  }
  if (input.id === 'slide-jump') {
    editor?.go(Number(value), false);
    return;
  }
  if (input.id === 'crop-zoom') return;
  if (input.closest('form') || input.id === 'photo-query') return;
  if (input.id === 'thumbnail-size') { persist(); return; }
  if (!current) return;
  if (input.id === 'project-name') {
    current.name = value.trim() || 'Untitled carousel';
    input.value = current.name;
  } else if (input.id === 'fill-scope') {
    fillScope = value;
    paintFillControls();
    return;
  } else if (input.id === 'background-repeat') {
    const fill = currentFill();
    if (fill?.imageId && findAsset(fill.imageId)?.seamless) assignFill({ ...fill, repeat: input.checked });
    return;
  } else if (input.id === 'fill-color') {
    assignFill({ ...currentFill(), color: value });
    paintFillControls();
    return;
  } else if (input.id === 'texture') {
    const texture = Object.hasOwn(textureNames, value) ? value as Fill['texture'] : undefined;
    assignFill({ ...currentFill(), color: fillStyle(currentFill()), texture });
    paintFillControls();
    return;
  } else if (layer && input.dataset.geometry) {
    const field = input.dataset.geometry as 'x' | 'y' | 'w' | 'h';
    const number = Number(value);
    if (Number.isFinite(number) && value !== '') editGeometry(current.composition, layer, { [field]: number });
    for (const control of workspace.querySelectorAll<HTMLInputElement>('[data-geometry]')) {
      const field = control.dataset.geometry as 'x' | 'y' | 'w' | 'h';
      control.value = String(Math.round(layer[field]));
    }
    const slideLabel = workspace.querySelector('.layer-item[aria-pressed=true] .layer-slide span:last-child');
    if (slideLabel) slideLabel.textContent = String(layerStartSlide(layer.x, current.composition.count) + 1);
    paintLayerSamples();
  } else if (layer?.kind === 'grid' && input.id === 'grid-layout') {
    void act(`grid-layout:${value}`);
    return;
  } else if (layer?.kind === 'grid' && input.id === 'grid-gap') {
    layer.gap = Number(value);
  } else if (layer?.kind === 'text' && input.id === 'text-face') {
    if (value === 'serif' || value === 'sans' || value === 'handwritten') layer.font = value;
  } else if (layer?.kind === 'text' && input.id === 'text-align') {
    if (value === 'left' || value === 'center' || value === 'right') layer.align = value;
  } else if (layer?.kind === 'text' && input.id === 'text-opacity') {
    layer.opacity = Number(value);
  }
  editor?.redraw();
  persist(true);
});

function moveLayer(id: string, targetId: string, before: boolean) {
  const layers = project()?.composition.layers;
  if (!layers || id === targetId) return;
  const source = layers.findIndex((layer) => layer.id === id);
  const target = layers.findIndex((layer) => layer.id === targetId);
  if (source < 0 || target < 0) return;
  // The panel shows front to back, the reverse of the canvas drawing order.
  const insertion = target + Number(before) - Number(source < target);
  if (source === insertion) return;
  const [layer] = layers.splice(source, 1);
  layers.splice(insertion, 0, layer);
  updateInspector();
  editor?.redraw();
  persist(true);
}

let suppressDragClick = false;

function suppressClickAfterDrag() {
  suppressDragClick = true;
  setTimeout(() => { suppressDragClick = false; }, 0);
}

root.addEventListener('pointerdown', (down) => {
  const source = (down.target as Element).closest<HTMLButtonElement>('.layer-item');
  const list = source?.closest('.layer-list');
  const id = source?.dataset.layerId;
  if (!source || !list || !id || !down.isPrimary || down.button !== 0) return;
  let frame = 0;
  let dragging = false;
  let x = down.clientX;
  let y = down.clientY;
  let target: HTMLButtonElement | undefined;
  let before = false;
  const markTarget = () => {
    target?.removeAttribute('data-drop-edge');
    const row = document.elementFromPoint(x, y)?.closest<HTMLButtonElement>('.layer-item');
    target = row && row !== source && list.contains(row) ? row : undefined;
    if (!target) return;
    const bounds = target.getBoundingClientRect();
    before = y < bounds.top + bounds.height / 2;
    target.dataset.dropEdge = before ? 'before' : 'after';
  };
  const scroll = () => {
    const bounds = list.getBoundingClientRect();
    if (x >= bounds.left && x <= bounds.right && y >= bounds.top && y < bounds.bottom) {
      if (y < bounds.top + 12) list.scrollTop -= 8;
      if (y > bounds.bottom - 12) list.scrollTop += 8;
    }
    markTarget();
    frame = requestAnimationFrame(scroll);
  };
  const follow = (event: PointerEvent) => {
    if (event.pointerId !== down.pointerId) return;
    x = event.clientX;
    y = event.clientY;
    if (!dragging && Math.hypot(x - down.clientX, y - down.clientY) > 6) {
      dragging = true;
      source.classList.add('layer-dragging');
      frame = requestAnimationFrame(scroll);
    }
    if (dragging) markTarget();
  };
  const finish = (event: PointerEvent) => {
    if (event.pointerId !== down.pointerId) return;
    window.removeEventListener('pointermove', follow);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', finish);
    if (!dragging) return;
    cancelAnimationFrame(frame);
    x = event.clientX;
    y = event.clientY;
    markTarget();
    const targetId = target?.dataset.layerId;
    target?.removeAttribute('data-drop-edge');
    source.classList.remove('layer-dragging');
    suppressClickAfterDrag();
    if (event.type === 'pointerup' && targetId && source.isConnected) moveLayer(id, targetId, before);
  };
  window.addEventListener('pointermove', follow);
  window.addEventListener('pointerup', finish);
  window.addEventListener('pointercancel', finish);
});

root.addEventListener('pointerdown', (down) => {
  const source = (down.target as Element).closest<HTMLButtonElement>('[data-tray-photo]');
  const id = source?.dataset.trayPhoto;
  if (!source || !id || down.button !== 0 || missing.has(id)) return;
  let ghost: HTMLElement | undefined;
  const follow = (event: PointerEvent) => {
    if (event.pointerId !== down.pointerId) return;
    if (!ghost && Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) > 6) {
      ghost = document.createElement('div');
      ghost.className = 'photo-ghost';
      ghost.textContent = photoIndex.get(id)?.name ?? 'Photo';
      root.append(ghost);
    }
    if (ghost) {
      ghost.style.left = `${event.clientX + 12}px`;
      ghost.style.top = `${event.clientY + 12}px`;
    }
  };
  const finish = (event: PointerEvent) => {
    if (event.pointerId !== down.pointerId) return;
    window.removeEventListener('pointermove', follow);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', finish);
    if (ghost) {
      ghost.remove();
      suppressClickAfterDrag();
      const target = document.elementFromPoint(event.clientX, event.clientY);
      if (event.type === 'pointerup' && target?.closest('#canvas-host')) {
        const frame = editor?.hit(event.clientX, event.clientY);
        if (frame?.kind === 'frame') placePhoto(id, frame);
      }
    }
  };
  window.addEventListener('pointermove', follow);
  window.addEventListener('pointerup', finish);
  window.addEventListener('pointercancel', finish);
});

root.addEventListener('click', (event) => {
  if (suppressDragClick && (event.target as Element).closest('[data-tray-photo], .layer-item')) event.stopImmediatePropagation();
}, true);

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && view === 'editor' && !modal.open) {
    const menu = workspace.querySelector<HTMLDetailsElement>('.project-menu[open], .add-menu[open], .crop-presets[open]');
    if (menu) {
      menu.open = false;
      menu.querySelector('summary')?.focus();
    } else if (mediaAdjustment) {
      event.preventDefault();
      finishMediaAdjustment(false);
    } else if (workspace.querySelector('#inspector:not([hidden])')) {
      void act('close-inspector');
    } else if (workspace.querySelector('#editor-tray:not([hidden])')) {
      void act('close-photos');
    }
    return;
  }
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.matches('input, textarea, select') || target.isContentEditable) return;
  if (!modal.open && view === 'editor') {
    if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      travelHistory(event.shiftKey ? 'redo' : 'undo');
      return;
    }
    if (!mediaAdjustment && selectedLayer() && (event.key === 'Delete' || event.key === 'Backspace') &&
        !event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      void act('remove-layer').catch(report);
      return;
    }
    const row = target.closest<HTMLButtonElement>('.layer-item');
    if (row && event.altKey && !event.metaKey && !event.ctrlKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      const before = event.key === 'ArrowUp';
      const neighbor = (before ? row.previousElementSibling : row.nextElementSibling) as HTMLElement | null;
      if (row.dataset.layerId && neighbor?.dataset.layerId) {
        moveLayer(row.dataset.layerId, neighbor.dataset.layerId, before);
        document.activeElement?.scrollIntoView({ block: 'nearest' });
      }
      event.preventDefault();
      return;
    }
  }
  const next = event.key === 'ArrowRight';
  if (!next && event.key !== 'ArrowLeft') return;
  const direction = next ? 1 : -1;
  if (modal.open && swiping) swiping.step(direction);
  else if (modal.open && modal.classList.contains('photo-dialog')) void act(next ? 'photo-next' : 'photo-prev');
  else if (!modal.open && view === 'editor') editor?.go(activeSlide + direction);
  else return;
  event.preventDefault();
});

modal.addEventListener('close', () => {
  if (modal.open) return;
  const review = importReview;
  importReview = undefined;
  if (libraryVideo) disposeVideo(libraryVideo);
  libraryVideo = undefined;
  placementPicker = undefined;
  pendingFormat = undefined;
  disposePickerThumbnails?.();
  swiping?.dispose();
  swiping = undefined;
  previewReturnFocus?.focus({ preventScroll: true });
  previewReturnFocus = undefined;
  if (review?.onClose) review.onClose(review.entries);
  else if (review?.opener) {
    const action = review.opener.dataset.action;
    const opener = review.opener.isConnected
      ? review.opener
      : action && workspace.querySelector<HTMLElement>(`[data-action="${CSS.escape(action)}"]`);
    if (opener) opener.focus({ preventScroll: true });
  }
});

async function start() {
  try {
    await loadPilotCatalog();
    library = await files.load() ?? emptyLibrary();
    updateIndex();
    ready = true;
    workspace.removeAttribute('aria-busy');
    const current = project();
    if (current) activeSlide = Math.min(current.composition.count - 1, Math.max(0, current.editorSlide ?? 0));
    show('home');
    await refreshMissing();
    void files.onDrop((paths) => { void importPaths(paths).catch(report); }).catch(report);
    void files.onFocus(() => { void refreshMissing().catch(report); }).catch(report);
    void files.onClose(() => {
      if (!saving && !dirty) return undefined;
      if (!saving) persist();
      return saving?.then(() => !dirty);
    }).catch(report);
    window.addEventListener('focus', () => { if (dirty && !saving) persist(); });
  } catch (error) {
    workspace.innerHTML = `<div class="empty-state"><h1>Could not open the library</h1><p>${escape(errorText(error))}</p></div>`;
  }
}

void start();
