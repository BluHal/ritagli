import { batchFillPlan, browsePhotos, defaultPhotoBrowseOptions, placementResults, reconcileBatchSelection, sameBatchDestinations, toggleBatchPhoto } from './placement-browsing';
import type { AlbumView, BatchFill, PhotoBrowseOptions } from './placement-browsing';
import { commitPhotoImport, createAlbum } from './photo-import';
import { icon, icons } from './ui-icons';
import { cameraFrame, cameraFrames } from './camera-frames';
import { assetFileUrl, catalog as artworkCatalog, findAsset } from './asset-library/catalog';
import type { AssetType } from './asset-library/catalog';
import { loadPilotCatalog } from './asset-library/pilot-loader';
import { slideProduction } from './slide-production';
import { storyPreview } from './stories';
import { mountPhotoReview } from './photo-review';
import type { PhotoReviewOptions } from './photo-review';
import { disposeVideo, isClip, isVideo, openVideo } from './video';
import type { Media } from './video';
import { presets as gridPresets } from './grid';
import './style.css';
import { example, featuredTemplates, loadShowcase } from './showcase';
import {
  applyTemplate, assignPhoto, containingGrid, decorativeParent, decorativeSlots, defaultCrop, editGeometry, emptyLibrary, findLayer, gridCells, gridFrames, mediaFrames, importTransfer, loadCompositionAssets, mediaIntersectsSlide, layerWidth, makeTransfer, newProject,
  palette, paperEdgeStyles, projectRatios, removeLibraryPhotos, removePhotoReferences, restoreComposition, rotatePoint, saveTemplate, setAlbumPhotos, setSlideCount, slideHeight, compositionSlideWidth, formatPageHeight, validCustomRatio, stickerStyles, templates, textureNames,
} from './project';
import type { Album, Composition, Fill, Frame, Grid, Layer, Photo, Project, Ratio, Template } from './project';
import { files } from './desktop';
import { displayPhoto, mountablePhotoImage, photoImage } from './original-images';
import { drawFrame, drawFill, drawPaperSticker, frameArtworkUrl, loadFrameArtwork, renderSlide, rotationHandle } from './render';
import type { MediaAdjustment } from './render';
import { addLayer, fillStyle, gallery, preview, studio } from './studio';

type View = 'home' | 'library' | 'projects' | 'templates' | 'change-template' | 'editor';
const root = document.querySelector<HTMLElement>('#app')!;
const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const option = (value: string, name: string, active?: string) => `<option value="${escape(value)}" ${value === active ? 'selected' : ''}>${escape(name)}</option>`;
const button = (action: string, label: string, classes = '', disabled = false) =>
  `<button type="button" data-action="${escape(action)}" class="${classes}" ${disabled ? 'disabled' : ''}>${escape(label)}</button>`;

function photoButton(action: string, label: string, glyph: keyof typeof icons, classes = '', disabled = false) {
  return `<button type="button" class="photo-control ${classes}" data-action="${escape(action)}" ${disabled ? 'disabled' : ''}>
    ${icon(glyph)}<span>${escape(label)}</span>
  </button>`;
}

function editorAction(action: string, label: string, classes = '', disabled = false) {
  return button(action, label, `photo-control ${classes}`, disabled);
}

function editorButton(action: string, label: string, glyph: keyof typeof icons, options: {
  compact?: boolean; collapseLabel?: boolean; primary?: boolean; soft?: boolean; controls?: string; expanded?: boolean; pressed?: boolean;
} = {}) {
  return `<button type="button" class="editor-button photo-control${options.compact ? ' photo-icon-button' : ''}${options.soft ? ' photo-control-soft' : ''}${options.primary ? ' primary' : ''}${options.collapseLabel ? ' collapse-label' : ''}" data-action="${action}"
    ${options.controls ? `aria-controls="${options.controls}" aria-expanded="${options.expanded ?? false}"` : ''}
    ${options.pressed === undefined ? '' : `aria-pressed="${options.pressed}"`}
    ${options.compact ? `aria-label="${label}"` : ''} ${options.compact || options.collapseLabel ? `title="${label}"` : ''}>${icon(glyph)}${options.compact ? '' : `<span>${label}</span>`}</button>`;
}

let library = emptyLibrary();
let view: View = 'home';
let filter = 'all';
let collectionSelection: Set<string> | undefined;
let deletion: { view: 'library' | 'projects'; ids: Set<string>; label: string } | undefined;
const libraryBrowsers = new Map<string, PhotoBrowseOptions & { albumView: AlbumView }>();
let copyingPhotos = false;
type PlacementBrowser = PhotoBrowseOptions & {
  albumId: string;
  albumView: AlbumView;
  trayScroll: number;
  pickerScroll: number;
  pickerZoom: number;
  batchScroll?: number;
};
const singlePhotoZoom = 200;
const placementBrowsers = new Map<string, PlacementBrowser>();
let placementBrowser: PlacementBrowser;
type PlacementPicker = { layerId?: string; importedIds: string[]; opener?: string; batch?: BatchFill };
let placementPicker: PlacementPicker | undefined;
let activeLayer: string | undefined;
let activeSlide = 0;
let mediaAdjustment: MediaAdjustment | undefined;
type ProjectFormat = Pick<Composition, 'ratio' | 'customRatio' | 'pageHeight'>;
let formatDraft: {
  slide: number;
  offset: number | undefined;
  overview: boolean;
  cuts: boolean;
  format?: ProjectFormat;
} | undefined;
const cropRatios = ['1:1', '2:3', '3:4', '4:3', '4:5', '9:16', '16:9'];
let fitEntire = false;
let showCuts = false;
let showPhotos = false;
type InspectorMode = 'layers' | 'fill' | 'properties';
let adjustmentReturn: {
  inspector: InspectorMode | undefined;
  lastPanel: typeof lastEditorPanel;
  focus: 'floating' | 'properties' | undefined;
} | undefined;
let inspectorMode: InspectorMode | undefined;
let lastEditorPanel: 'photos' | 'inspector' = 'photos';
const compactEditor = matchMedia('(max-width: 960px)');
const inspectorScroll = new Map<InspectorMode, { list: number; content: number }>();
let previewReturnFocus: HTMLButtonElement | undefined;
let storiesPreview: ReturnType<typeof storyPreview> | undefined;
let storiesComposition: Composition | undefined;
let ready = false;
type ImportReview = {
  candidates: Photo[];
  selected: Set<Photo>;
  onClose?: (entries?: Photo[]) => void;
  finishPhotoSelection?: () => void;
  placementEntries?: Photo[];
  opener?: HTMLElement;
};
let importReview: ImportReview | undefined;
let photoReview: (ReturnType<typeof mountPhotoReview> & { onClose?: () => void }) | undefined;
let exporting = false;
let exportDestination: string | undefined;
let dirty = false;
let saving: Promise<void> | undefined;
let photoIndex = new Map<string, Photo>();
const missing = new Set<string>();
const images = new Map<string, Media>();
const pendingImages = new Map<string, AbortController>();
let playback = 0;
let playbackStarted = 0;

function removeMedia(id: string) {
  const source = images.get(id);
  if (source && isVideo(source)) disposeVideo(source);
  images.delete(id);
  pendingImages.get(id)?.abort();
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
  <main id="workspace" tabindex="-1" aria-busy="true"><p class="startup">Opening the library…</p></main>
  <div class="app-notice">
    <span id="status" role="status"></span>
    <button type="button" id="export-reveal" data-action="reveal-export" hidden>Reveal folder</button>
    <button type="button" class="notice-dismiss" data-action="dismiss-notice" aria-label="Dismiss notification" hidden>${icon('close')}</button>
  </div>
  <dialog id="modal"></dialog>
`;

const workspace = root.querySelector<HTMLElement>('#workspace')!;
const modal = root.querySelector<HTMLDialogElement>('#modal')!;

function announce(message: string, { warning = false, folder }: { warning?: boolean; folder?: string } = {}) {
  exportDestination = folder;
  root.querySelector<HTMLButtonElement>('#export-reveal')!.hidden = !folder;
  root.querySelector<HTMLButtonElement>('.notice-dismiss')!.hidden = !message;
  const status = root.querySelector<HTMLElement>('#status')!;
  status.textContent = message;
  status.classList.toggle('warning', warning);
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
    if (control) control.disabled = Boolean(mediaAdjustment || formatDraft) || !count;
  }
}

function travelHistory(action: 'undo' | 'redo') {
  const current = project();
  const history = current && histories.get(current.id);
  if (!current || !history || mediaAdjustment || formatDraft) return;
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
  if (saving) return saving;
  saving = (async () => {
    try {
      while (dirty) {
        dirty = false;
        await files.save(structuredClone(library));
      }
    } catch (error) {
      dirty = true;
      announce(`Could not save. ${errorText(error)}`, { warning: true });
    } finally {
      saving = undefined;
    }
  })();
  return saving;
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
      rememberPickerScroll();
      drawPlacementResults();
      updateEditorRecovery();
      updateInspector();
      editor?.redraw();
      swiping?.redraw();
      loadEditorImages();
    } else if (view === 'library') {
      drawLibrary();
      if (inspectedChanged && modal.open && modal.classList.contains('photo-dialog')) drawPhotoPreview();
      photoReview?.drawPhoto();
    } else if (view === 'home' || view === 'projects') {
      mountProjectArtwork();
    }
    drawHeader();
  });
  missingCheck = check;
  return check;
}

function report(error: unknown) {
  announce(errorText(error), { warning: true });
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
  for (const id of new Set([...images.keys(), ...pendingImages.keys()])) if (!used.has(id)) removeMedia(id);
  for (const photo of photos(used)) {
    if (missing.has(photo.id) || images.has(photo.id) || pendingImages.has(photo.id)) continue;
    const request = new AbortController();
    pendingImages.set(photo.id, request);
    const paint = (image: Media) => {
      const current = project();
      const stillUsed = current && mediaFrames(current.composition).some(layer => layer.photoId === photo.id);
      if (view === 'editor' && stillUsed && !request.signal.aborted && photoIndex.get(photo.id)?.path === photo.path) {
        images.set(photo.id, image);
        if (isVideo(image) && !playback) playback = requestAnimationFrame(updatePlayback);
        editor?.redraw();
        swiping?.redraw();
        paintLayerSamples();
      } else if (isVideo(image)) disposeVideo(image);
    };
    const image = isClip(photo) ? openVideo(photo) : displayPhoto(photo, paint, request.signal);
    void image.then(paint).catch(async (error) => {
      if (request.signal.aborted) return;
      await refreshMissing();
      if (!request.signal.aborted) report(error);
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
    nav.classList.toggle('photo-control', view === 'library');
  }
  const headerActions = root.querySelector('#header-actions')!;
  const canCreate = ready && (view === 'library' || view === 'projects');
  if (canCreate !== headerActions.hasChildNodes()) headerActions.innerHTML = canCreate ? button('new', 'New carousel', 'primary') : '';
  const create = headerActions.querySelector('button');
  if (create) {
    create.classList.toggle('photo-control', view === 'library');
    create.classList.toggle('photo-control-soft', view === 'library');
    create.classList.toggle('primary', view !== 'library');
  }
  const exportButton = workspace.querySelector<HTMLButtonElement>('.editor-heading [data-action="export"]');
  if (exportButton) {
    exportButton.disabled = exporting;
    exportButton.querySelector('span')!.textContent = exporting ? 'Exporting…' : 'Export';
  }
  const format = workspace.querySelector('.project-format span');
  const ratio = project()?.composition.ratio;
  if (format && ratio) format.textContent = ratio === 'custom' ? 'Custom' : ratio;
  const storyOptions = workspace.querySelector<HTMLElement>('.export-options');
  if (storyOptions) {
    storyOptions.hidden = ratio !== '9:16';
    storyOptions.querySelector('button')!.disabled = exporting;
    if (storyOptions.hidden || exporting) setExportOptions(false);
  }
}

function setExportOptions(open: boolean, restoreFocus = false) {
  const trigger = workspace.querySelector<HTMLButtonElement>('[data-action="export-options"]');
  const options = workspace.querySelector<HTMLElement>('#export-options');
  if (!trigger || !options) return;
  trigger.setAttribute('aria-expanded', String(open));
  options.hidden = !open;
  if (restoreFocus) trigger.focus({ preventScroll: true });
}

function show(viewName: View) {
  if ((viewName === 'editor' || viewName === 'change-template') && !project()) return;
  if (modal.open) modal.close();
  formatDraft = undefined;
  rememberInspectorScroll();
  editor?.dispose();
  resizeObserver?.disconnect();
  editor = undefined;
  disposeThumbnails?.();
  disposeProjectArtwork?.();
  disposeProjectArtwork = undefined;
  if (view !== viewName) collectionSelection = undefined;
  view = viewName;
  if (view !== 'editor') {
    restoreAdjustmentPanels();
    mediaAdjustment = undefined;
    for (const id of new Set([...images.keys(), ...pendingImages.keys()])) removeMedia(id);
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

function mountThumbnails(container: Element, inModal = false, resolvePhoto = (key: string) => photoIndex.get(key), large = false) {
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
      if (visible.has(element)) continue;
      const photo = resolvePhoto(element.dataset.thumbnail ?? '');
      if (!photo || element.classList.contains('unavailable')) continue;
      const controller = new AbortController();
      visible.set(element, controller);
      const paint = (image: HTMLImageElement) => {
        if (controller.signal.aborted || !element.isConnected) return;
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d')?.drawImage(image, 0, 0);
        element.replaceChildren(canvas);
      };
      const image = large && !isClip(photo)
        ? displayPhoto(photo, paint, controller.signal, true)
        : photoImage(photo, large ? 1200 : 320, controller.signal);
      void image.then(paint).catch(() => {
        if (!controller.signal.aborted && element.isConnected && !element.firstElementChild) element.textContent = 'Unavailable';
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

function libraryPhotoOptions() {
  const options = libraryBrowsers.get(filter) ?? { ...defaultPhotoBrowseOptions, albumView: 'full' as const };
  libraryBrowsers.set(filter, options);
  return options;
}

function currentAlbum() {
  return library.albums.find((item) => item.id === filter);
}

function shortlistPhotos(album: Album) {
  return photos(new Set(album.shortlist)).filter((photo) => !isClip(photo));
}

function selectedLibraryPhotos() {
  return photos(collectionSelection ?? []).filter((photo) => !isClip(photo));
}

function refreshPhotoCopyButtons() {
  const all = workspace.querySelector<HTMLButtonElement>('[data-action="copy-shortlist"]');
  if (all) all.disabled = copyingPhotos || !currentAlbum()?.shortlist?.length;
  const selected = workspace.querySelector<HTMLButtonElement>('[data-action="copy-selected-photos"]');
  if (selected) selected.disabled = copyingPhotos || !selectedLibraryPhotos().length;
}

function libraryPhotos() {
  const album = currentAlbum();
  const options = libraryPhotoOptions();
  if (album && options.albumView === 'shortlist') return browsePhotos(shortlistPhotos(album), options, library.favorites, missing);
  const ids = filter === 'favorites' ? library.favorites : album?.photos;
  const source = filter === 'all' ? library.photos : photos(new Set(ids));
  return browsePhotos(source, options, library.favorites, missing);
}

function photoBrowseControls(prefix: string, { query, filter, sort }: PhotoBrowseOptions) {
  return `
    <label class="photo-search"><span class="sr-only">Search photos</span>${icon('search')}<input id="${prefix}-query" type="search" placeholder="Search filenames" value="${escape(query)}"></label>
    <label>Filter <span class="library-select"><select id="${prefix}-filter">${option('all', 'All photos', filter)}${option('favorites', 'Favorites', filter)}${option('missing', 'Missing originals', filter)}</select>${icon('down')}</span></label>
    <label>Sort <span class="library-select"><select id="${prefix}-sort">${photoSortOptions(sort, true)}</select>${icon('down')}</span></label>`;
}

function photoSortOptions(sort: string, showDateLabel: boolean) {
  return option('modified-desc', showDateLabel ? 'Last modified · newest' : 'Newest', sort) +
    option('modified-asc', showDateLabel ? 'Last modified · oldest' : 'Oldest', sort) +
    option('name-asc', 'Name · A–Z', sort) + option('name-desc', 'Name · Z–A', sort);
}

function selectionBar() {
  if (!collectionSelection) return '';
  const isLibrary = view === 'library';
  return `<div class="collection-selection" role="group" aria-label="Selection actions">
    <span id="collection-selection-count" aria-live="polite"></span>
    <div class="button-row">
      ${button('select-all-items', 'Select all', isLibrary ? 'photo-control' : '')}
      ${isLibrary ? photoButton('copy-selected-photos', 'Copy selected photos…', 'copy', '', true) : ''}
      ${isLibrary ? photoButton('delete-selected-items', 'Delete selected', 'trash', 'destructive', true)
        : button('delete-selected-items', 'Delete selected', 'destructive', true)}
      ${isLibrary ? photoButton('finish-item-selection', 'Done', 'check', 'primary') : button('finish-item-selection', 'Done')}
    </div>
  </div>`;
}

function selectionLabel(count: number) {
  const noun = view === 'library' ? 'photo' : 'project';
  return `${count.toLocaleString()} ${noun}${count === 1 ? '' : 's'}`;
}

function updateSelectionBar(total: number) {
  const count = collectionSelection?.size ?? 0;
  const label = workspace.querySelector('#collection-selection-count');
  if (!label) return;
  label.textContent = `${selectionLabel(count)} selected`;
  const selectAll = workspace.querySelector<HTMLButtonElement>('[data-action="select-all-items"]')!;
  selectAll.textContent = total && count === total ? 'Clear selection' : 'Select all';
  selectAll.disabled = !total;
  workspace.querySelector<HTMLButtonElement>('[data-action="delete-selected-items"]')!.disabled = !count;
  refreshPhotoCopyButtons();
}

function selectItemAttributes(id: string, name: string) {
  return `data-action="select-item:${escape(id)}" data-select-item aria-label="Select ${escape(name)}" aria-pressed="${collectionSelection?.has(id) ?? false}"`;
}

const selectionMark = () => `<span class="collection-check" aria-hidden="true">${icon('check')}</span>`;

function deleteItemButton(id: string, name: string) {
  const photo = view === 'library';
  return `<button type="button" class="collection-delete${photo ? ' photo-control photo-icon-button destructive' : ''}" data-action="delete-item:${escape(id)}"
    aria-label="Delete ${escape(name)}" title="${photo ? 'Delete from Library' : 'Delete project'}">${icon('trash')}</button>`;
}

function libraryDestination(id: string, label: string, glyph: keyof typeof icons) {
  return `<button type="button" class="photo-control library-destination" data-action="filter:${escape(id)}"${filter === id ? ' aria-current="page"' : ''} title="${escape(label)}">
    ${icon(glyph)}<span>${escape(label)}</span>
  </button>`;
}

function drawLibrary() {
  const album = currentAlbum();
  const options = libraryPhotoOptions();
  const showingShortlist = !!album && options.albumView === 'shortlist';
  const canReview = album && photos(album.photos).some((photo) => !isClip(photo));
  const title = filter === 'favorites' ? 'Favorites' : album?.name ?? 'All photos';
  const scroll = workspace.querySelector('.library-scroll')?.scrollTop ?? 0;
  const search = workspace.querySelector<HTMLInputElement>('#photo-query');
  const searchFocused = search && document.activeElement === search;
  const selection = searchFocused ? [search.selectionStart, search.selectionEnd] as const : undefined;
  workspace.className = 'library-workspace';
  workspace.innerHTML = `
    <aside class="library-sidebar">
      <div class="side-group"><h2>Library</h2>
        ${libraryDestination('all', 'All photos', 'photos')}
        ${libraryDestination('favorites', 'Favorites', 'favorite')}
      </div>
      <div class="side-group"><div class="side-heading"><h2>Albums</h2>
        <button type="button" class="photo-control photo-icon-button photo-control-soft" data-action="new-album"
          aria-label="New album" title="New album">${icon('add')}</button>
      </div>
        ${library.albums.map((item) => libraryDestination(item.id, item.name, 'folder')).join('') || '<p>No albums yet</p>'}
      </div>
      ${missing.size ? photoButton('relink', `Relink ${missing.size} missing`, 'link', 'warning') : ''}
      <div class="library-bottom">${library.photos.length.toLocaleString()} photos</div>
    </aside>
    <section class="library-scroll">
      <div class="page-heading">
        <div><h1>${escape(title)}</h1><p id="photo-count" aria-live="polite"></p></div>
        <div class="heading-actions">
          ${!collectionSelection && library.photos.length ? photoButton('start-item-selection', 'Select', 'check') : ''}
          ${photoButton('import-folder', 'Import folder', 'folder')}
          ${photoButton('import-photos', 'Import photos', 'add', canReview ? 'photo-control-soft' : 'primary')}
          ${canReview ? photoButton('review-album', 'Review album', 'compare', 'primary') : ''}
        </div>
      </div>
      ${album ? `<div class="album-toolbar">
        <div class="album-view-switch" role="group" aria-label="Album view">
          <button type="button" class="photo-control" data-action="album-view:full" aria-pressed="${!showingShortlist}">${icon('photos')} Full album</button>
          <button type="button" class="photo-control" data-action="album-view:shortlist" aria-pressed="${showingShortlist}">${icon('bookmark')} Shortlist</button>
        </div>
        <div class="album-tools">
          ${showingShortlist && !collectionSelection
            ? photoButton('copy-shortlist', 'Copy Shortlist…', 'copy', '', copyingPhotos || !album.shortlist?.length) : ''}
          ${album.photos.length ? photoButton('album-photos', 'Edit album photos', 'settings') : ''}
        </div>
      </div>` : ''}
      <div class="library-tools">
        ${photoBrowseControls('photo', options)}
        <label>Thumbnail size <input id="thumbnail-size" type="range" min="110" max="320" value="${library.zoom}"></label>
      </div>
      ${selectionBar()}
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
  const select = workspace.querySelector<HTMLButtonElement>('[data-action="start-item-selection"]');
  if (select) select.disabled = !shown.length;
  if (collectionSelection) {
    const visibleIds = new Set(shown.map(photo => photo.id));
    for (const id of collectionSelection) if (!visibleIds.has(id)) collectionSelection.delete(id);
    updateSelectionBar(shown.length);
  }
  const favorites = new Set(library.favorites);
  const album = currentAlbum();
  const title = filter === 'favorites' ? 'Favorites' : album?.name ?? 'All photos';
  const results = workspace.querySelector('#library-results')!;
  const { query, filter: photoFilter, albumView } = libraryPhotoOptions();
  workspace.querySelector('#photo-count')!.textContent = `${shown.length.toLocaleString()} ${shown.length === 1 ? 'photo' : 'photos'}`;
  results.innerHTML = shown.length ? `<div class="photo-grid" style="--thumb-size:${library.zoom}px">${shown.map((photo, index) => `
        <article class="photo-tile">
          <button type="button" class="photo-preview" ${collectionSelection ? selectItemAttributes(photo.id, photo.name) :
            `data-action="photo:${index}" aria-label="Preview ${escape(photo.name)}"`}${missing.has(photo.id) ? ' aria-description="Original unavailable"' : ''}>
            ${thumb(photo)}${collectionSelection ? selectionMark() : ''}
          </button>
          <div class="photo-meta">
            <span title="${escape(photo.name)}">${escape(photo.name)}</span>
            ${collectionSelection ? '' : `<button type="button" class="photo-control photo-icon-button favorite" data-action="favorite:${escape(photo.id)}"
              aria-label="Favorite ${escape(photo.name)}" aria-pressed="${favorites.has(photo.id)}" title="Favorite">${icon('favorite')}</button>
            ${deleteItemButton(photo.id, photo.name)}`}
          </div>
        </article>`).join('')}</div>` : query.trim() || photoFilter !== 'all' ?
      `<div class="empty-state"><h2>No matching photos</h2>${photoButton('reset-photo-filters', 'Clear filters', 'close', 'photo-control-soft')}</div>` :
      album && albumView === 'shortlist' ?
      `<div class="empty-state"><h2>Your Shortlist is empty</h2><p>Add photos to it in Review album.</p></div>` :
      `<div class="empty-state"><div class="empty-mark" aria-hidden="true"><i></i><i></i><i></i></div>
          <h2>${filter === 'all' ? 'Bring in a shoot' : `No photos in ${escape(title.toLowerCase())}`}</h2>
          ${filter === 'all' ? '<p>Drop JPEGs, PNGs, MP4 clips or folders here.</p>' : ''}
          ${filter === 'all' ? photoButton('import-folder', 'Choose a folder', 'folder', 'photo-control-soft') : album ? photoButton('album-photos', 'Add photos', 'add', 'primary') : ''}
        </div>`;
  mountThumbnails(results);
}

function previewCue() {
  return `<span class="example-play">${icon('play')}<span>Preview</span></span>`;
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
      ${previewCue()}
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
    <div class="heading-actions">${!collectionSelection && projects.length ? button('start-item-selection', 'Select') : ''}${button('import-project', 'Open project file')}</div></div>
    ${selectionBar()}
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
    details.innerHTML = `<h2>${escape(item.name)}</h2><p>${item.composition.count} ${item.composition.count === 1 ? 'slide' : 'slides'}</p>
      ${collectionSelection ? `<button type="button" class="project-select" ${selectItemAttributes(item.id, item.name)}>${selectionMark()}</button>` :
        `<div class="card-actions">${button(`open:${item.id}`, 'Open', 'light')}${button(`duplicate:${item.id}`, 'Duplicate')}
        ${button(`share:${item.id}`, 'Save project file')}${deleteItemButton(item.id, item.name)}</div>`}`;
    card.append(details);
    grid.append(card);
  }
  updateSelectionBar(projects.length);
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
    const builtIn = templates.includes(item);
    const grid = workspace.querySelector(builtIn ? '#built-in-templates' : '#custom-templates')!;
    const choice = document.createElement('button');
    choice.className = 'template-card';
    choice.type = 'button';
    choice.dataset.action = `${builtIn ? 'preview-template' : action}:${item.id}`;
    choice.append(gallery({ template: item.id, ratio: item.ratio, count: Math.min(item.count, 4), background: item.background, slides: item.slides ?? {}, customRatio: item.customRatio, pageHeight: item.pageHeight, layers: item.layers }));
    const details = document.createElement('div');
    details.className = builtIn ? 'card-details template-preview-details' : 'card-details';
    details.innerHTML = `<h3>${escape(item.name)}</h3><p>${templateMetadata(item)}</p>${builtIn ? previewCue() : ''}`;
    choice.append(details);
    grid.append(choice);
  }
}

function setActiveSlide(slide: number) {
  activeSlide = slide;
  const current = project();
  if (!current) return;
  if (!formatDraft && current.editorSlide !== slide) { current.editorSlide = slide; persist(); }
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
  const opener = document.activeElement instanceof HTMLButtonElement && document.activeElement.dataset.action === 'edit-text'
    ? document.activeElement : undefined;
  const bounds = first.getBoundingClientRect();
  const hostBounds = host.getBoundingClientRect();
  const scale = bounds.width / compositionSlideWidth(project()!.composition);
  const inset = 4;
  const layerLeft = bounds.left - hostBounds.left + host.scrollLeft + layer.x * scale;
  const left = Math.max(inset, layerLeft);
  const width = Math.min(host.clientWidth - 2 * inset, Math.max(90, layer.w * scale));
  const input = document.createElement('textarea');
  input.className = 'canvas-caption';
  input.setAttribute('aria-label', 'Edit text on canvas');
  input.value = layer.text;
  Object.assign(input.style, {
    left: `${left}px`,
    top: `${bounds.top - hostBounds.top + layer.y * scale}px`,
    width: `${width}px`,
    height: `${Math.max(42, layer.h * scale)}px`,
    fontSize: `${Math.max(12, layer.size * scale)}px`,
    transform: layer.rotation ? `rotate(${layer.rotation}rad)` : '',
    transformOrigin: `${layerLeft - left + layer.w * scale / 2}px ${layer.h * scale / 2}px`,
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
    editor?.redraw();
    persist(true);
    updateCaptionLabel(layer.text);
  }, { once: true });
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      event.preventDefault();
      input.blur();
      if (opener && !opener.closest('[hidden]')) opener.focus({ preventScroll: true });
      else host.focus({ preventScroll: true });
    }
  });
  host.append(input);
  editor?.redraw();
  const offset = Math.min(left - inset, Math.max(host.scrollLeft, left + width + inset - host.clientWidth));
  host.scrollTo({ left: offset, behavior: 'instant' });
  input.focus({ preventScroll: true });
  input.select();
  positionSelectionActions();
}

function drawEditor() {
  const current = project();
  if (!current) return;
  workspace.className = 'editor-workspace';
  workspace.innerHTML = `
    <header class="editor-heading">
      <div class="editor-project">
        ${editorButton('view:projects', 'Projects', 'back', { collapseLabel: true })}
        <div class="project-identity">
          <label class="project-name-field" data-name="${escape(current.name)}">
            <span class="sr-only">Project name</span><input id="project-name" value="${escape(current.name)}">
          </label>
          <div class="project-controls" role="group" aria-label="Project settings">
            <div class="project-format-control">
              <button type="button" class="editor-button photo-control project-format" data-action="format" aria-label="Project format" aria-describedby="project-format-value" aria-controls="format-panel" aria-expanded="false" title="Change slide format">
                ${icon('format')}<span id="project-format-value">${current.composition.ratio === 'custom' ? 'Custom' : current.composition.ratio}</span>
              </button>
              <form class="header-popover" id="format-panel" data-form="format" aria-label="Slide format" novalidate hidden></form>
            </div>
            <details class="project-menu">
              <summary aria-label="Project options" title="Project options">${icon('more')}</summary>
              <div class="project-menu-items">
                ${editorAction('view:library', 'Library')}
                ${editorAction('view:change-template', 'Change template')}
                ${editorAction('restore', 'Restore layout', '', !current.previous)}
                ${editorAction('save-template', 'Save as template')}
                ${editorAction('remove-slide', 'Remove last slide', 'destructive', current.composition.count <= 1)}
              </div>
            </details>
          </div>
        </div>
      </div>
      <div class="editor-actions">
        <div class="add-control">
          ${editorButton('add', 'Add', 'add', { controls: 'add-menu', soft: true })}
          <div class="header-popover add-menu" id="add-menu" role="group" aria-label="Insert elements" hidden>
            ${editorButton('media', 'Media', 'photos')}
            ${editorButton('add-text', 'Text', 'caption')}
            ${editorButton('sticker', 'Sticker', 'sticker')}
            ${editorButton('frame-picker', 'Frame', 'frame')}
            ${editorButton('grid', 'Grid', 'grid')}
          </div>
        </div>
        <div class="editor-command-group editor-control-group" role="group" aria-label="Edit history">
          ${editorButton('undo', 'Undo', 'undo', { compact: true })}
          ${editorButton('redo', 'Redo', 'redo', { compact: true })}
        </div>
        <div class="editor-command-group editor-control-group" role="group" aria-label="Workspace panels">
          ${editorButton('panel:photos', 'Photos', 'photos', { controls: 'editor-tray', collapseLabel: true })}
          ${editorButton('panel:layers', 'Layers', 'layers', { controls: 'inspector', collapseLabel: true })}
          ${editorButton('panel:properties', 'Properties', 'settings', { controls: 'inspector', collapseLabel: true })}
          ${editorButton('panel:fill', 'Fill', 'fill', { controls: 'inspector', collapseLabel: true })}
        </div>
        <div class="editor-command-group">
          ${editorButton('preview', 'Preview', 'play')}
          <div class="export-control">
            ${editorButton('export', 'Export', 'export', { primary: true })}
            <div class="export-options" ${current.composition.ratio === '9:16' ? '' : 'hidden'}>
              ${editorButton('export-options', 'Export options', 'down', { compact: true, controls: 'export-options' })}
              <div id="export-options" class="header-popover" role="group" aria-label="Export options" hidden>
                ${editorAction('stories-preview', 'Export for Stories')}
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>
    <div class="editor-body">
      <aside class="editor-tray" id="editor-tray" aria-label="Photo Library" hidden>
        <div class="panel-heading"><h2>Photo Library</h2><span id="tray-result-count" aria-live="polite"></span>
          ${editorButton('close-photos', 'Close Photo Library', 'close', { compact: true })}</div>
        ${placementControls('tray')}
        <div class="tray-content tray-photos"></div>
      </aside>
      <section class="editor-center" aria-label="Carousel">
        <div class="canvas-stage">
          <div class="canvas-host ${showCuts ? 'show-cuts' : ''} ${fitEntire ? 'fit-entire' : ''}" id="canvas-host" tabindex="0" aria-label="Continuous canvas"></div>
          <div id="selection-actions" role="group" aria-label="Selection actions" aria-describedby="editing-target" hidden></div>
          <span id="editing-target" class="sr-only"></span>
        </div>
        <div class="editor-recovery" aria-live="polite"></div>
        <div class="slide-navigation" role="group" aria-label="Slides">
          <div class="editor-command-group">
            <div class="editor-control-group">
              ${editorButton('prev-slide', 'Previous slide', 'back', { compact: true })}
              <label class="slide-picker">
                <span class="sr-only">Jump to slide</span>
                <select id="slide-jump">${Array.from({ length: current.composition.count }, (_, index) =>
                  option(String(index), `Slide ${index + 1} of ${current.composition.count}`, String(activeSlide))).join('')}</select>
                ${icon('down')}
              </label>
              ${editorButton('next-slide', 'Next slide', 'forward', { compact: true })}
            </div>
            ${editorButton('add-slide', 'Add slide', 'slide', { compact: true })}
          </div>
          <div class="editor-command-group">
            ${editorButton('cuts', 'Show cuts', 'cuts', { pressed: showCuts, collapseLabel: true })}
            ${editorButton('fit', 'Fit entire carousel', 'fit', { pressed: fitEntire, collapseLabel: true })}
          </div>
        </div>
      </section>
      <aside class="inspector" id="inspector" aria-label="Inspector" hidden></aside>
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
    const previousWidth = Number(host.dataset.slideWidth);
    if (width !== previousWidth) {
      const offset = host.scrollLeft / previousWidth;
      buildEditor();
      if (!fitEntire && Number.isFinite(offset)) host.scrollLeft = offset * width;
    }
    editor?.redraw();
    positionSelectionActions();
  });
  resizeObserver.observe(host);
}

function placementControls(surface: 'tray' | 'picker') {
  const prefix = `placement-${surface}`;
  const { albumId, albumView, query, filter, sort } = placementBrowser;
  return `<div class="placement-tools ${surface === 'tray' ? 'tray-tools' : 'picker-tools'}">
    <div class="placement-album">
      ${editorSelect(`${prefix}-album`, 'Album', placementAlbumOptions())}
      ${editorSelect(`${prefix}-view`, 'Album view', option('full', 'Full album', albumView) +
        option('shortlist', 'Shortlist', albumView), !albumId)}
    </div>
    <label class="placement-search">${icon('search')}<span class="sr-only">Search photos</span>
      <input id="${prefix}-query" type="search" placeholder="Search filenames" value="${escape(query)}">
    </label>
    <div class="placement-refine">
      ${editorSelect(`${prefix}-filter`, 'Filter', option('all', 'All media', filter) + option('favorites', 'Favorites', filter))}
      ${editorSelect(`${prefix}-sort`, 'Sort', photoSortOptions(sort, false))}
    </div>
  </div>`;
}

function placementThumbnail(photo: Photo, current = false) {
  return `<span class="placement-thumbnail">${thumb(photo)}
    ${isClip(photo) ? `<span class="placement-video">${icon('play')}</span>` : ''}
    ${current ? `<span class="picker-current" aria-hidden="true">${icon('check')}</span>` : ''}
  </span>`;
}

function editorSelect(id: string, label: string, options: string, hidden = false) {
  return `<label class="editor-select"${hidden ? ' hidden' : ''}><span id="${id}-label">${label}</span>
    <span class="editor-select-control"><select id="${id}" aria-labelledby="${id}-label">${options}</select>${icon('down')}</span>
  </label>`;
}

function placementAlbumOptions() {
  return option('', 'All photos', placementBrowser.albumId) + (library.albums.length
    ? `<optgroup label="Albums">${library.albums.map(({ id, name }) => option(id, name, placementBrowser.albumId)).join('')}</optgroup>` : '');
}

function drawPlacementResults(surface?: 'tray' | 'picker', preserveThumbnails = false) {
  const state = placementBrowser;
  const { album, inShortlist, scoped, available, shown, shownIds, extra } =
    placementResults(library, photoIndex, missing, state, placementPicker?.importedIds);
  const resultCount = (total: number) => `${total.toLocaleString()} ${total === 1 ? 'item' : 'items'}`;
  const emptyShortlist = inShortlist && !scoped.length;
  const scope = inShortlist ? 'this Shortlist' : album ? 'this album' : 'the Photo Library';
  const empty = !library.photos.length ? 'Import media into the Photo Library to place it here.'
    : emptyShortlist ? 'This Shortlist is empty.'
      : !available.length ? `No available media in ${scope}.` : 'No matching photos.';
  const tray = surface !== 'picker' && workspace.querySelector<HTMLElement>('.tray-photos');
  if (tray) {
    const count = workspace.querySelector('#tray-result-count')!;
    const countText = resultCount(shown.length);
    if (count.textContent !== countText) count.textContent = countText;
    const focused = tray.contains(document.activeElement) ? document.activeElement as HTMLButtonElement : undefined;
    tray.innerHTML = shown.map((photo) => {
      const video = isClip(photo);
      return `<div class="placement-tile"><button class="tray-photo" data-tray-photo="${escape(photo.id)}" title="${escape(photo.name)}" type="button"
        data-action="assign-active:${escape(photo.id)}" aria-label="Place ${escape(photo.name)}" ${video ? 'aria-description="Video"' : ''}>
        ${placementThumbnail(photo)}
        <span class="tray-filename">${escape(photo.name)}</span>
      </button></div>`;
    }).join('') ||
      `<div class="tray-empty"><p class="hint">${empty}</p>
        ${!library.photos.length ? photoButton('import-photos', 'Import media', 'add', 'photo-control-soft') : ''}</div>`;
    tray.scrollTop = state.trayScroll;
    tray.onscroll = () => { if (!tray.closest<HTMLElement>('#editor-tray')?.hidden) state.trayScroll = tray.scrollTop; };
    mountThumbnails(tray);
    if (focused?.dataset.action) {
      (tray.querySelector<HTMLButtonElement>(`[data-action="${CSS.escape(focused.dataset.action)}"]`) ??
        workspace.querySelector<HTMLInputElement>('#placement-tray-query'))?.focus({ preventScroll: true });
    }
  }
  const picker = surface !== 'tray' && modal.open && placementPicker && modal.querySelector<HTMLElement>('#placement-results');
  if (picker && placementPicker) {
    const { batch, layerId } = placementPicker;
    const thumbnails = preserveThumbnails
      ? Array.from(modal.querySelectorAll<HTMLCanvasElement>('[data-thumbnail] > canvas'), canvas => ({
        id: canvas.parentElement!.dataset.thumbnail!, canvas,
      }))
      : [];
    const singlePhoto = state.pickerZoom === singlePhotoZoom;
    const inlineImports = singlePhoto && !inShortlist;
    const focused = document.activeElement;
    const focusedCard = focused?.closest<HTMLButtonElement>('.picker-card');
    const search = modal.querySelector<HTMLInputElement>('#placement-picker-query');
    const layer = findLayer(project()!.composition, layerId);
    const command = batch ? 'toggle-batch-photo' : layerId ? 'pick' : 'insert-photo';
    const count = modal.querySelector('#picker-result-count')!;
    const countText = resultCount(shown.length + (inlineImports ? extra.length : 0));
    if (count.textContent !== countText) count.textContent = countText;
    const card = (photo: Photo) => {
      const current = layer?.kind === 'frame' && layer.photoId === photo.id;
      const description = [isClip(photo) ? 'Video' : '', current ? 'Currently placed' : ''].filter(Boolean).join('. ');
      return `<div class="placement-tile"><button type="button" class="picker-card" data-action="${command}:${escape(photo.id)}"
        ${description ? `aria-description="${description}"` : ''}
        ${batch ? `data-batch-photo="${escape(photo.id)}" aria-label="Select ${escape(photo.name)}"`
          : `aria-label="Use ${escape(photo.name)}" ${layer?.kind === 'frame' ? `aria-pressed="${current}"` : ''}`}>
        ${placementThumbnail(photo, current && !batch)}<span class="picker-filename" title="${escape(photo.name)}">${escape(photo.name)}</span>
        ${inlineImports && !shownIds.has(photo.id) ? '<span class="picker-import-label">From this import</span>' : ''}
        ${batch ? '<span class="batch-order" aria-hidden="true" hidden></span>' : ''}</button></div>`;
    };
    picker.innerHTML = (inlineImports ? [...extra, ...shown] : shown).map(card).join('') || `<div class="picker-empty">
      <h3>${!library.photos.length ? 'Your library is empty'
        : emptyShortlist ? 'This Shortlist is empty' : !available.length ? 'No available media' : 'No matching media'}</h3>
      <p>${!library.photos.length ? 'Import photos or clips to place them in the carousel.'
        : !available.length ? inShortlist ? 'Switch to the full album to see other media.'
          : album ? 'Choose another album or import media.' : 'Import media or relink unavailable originals in the Photo Library.'
          : 'Try a different search or change the filter.'}</p></div>`;
    const imported = modal.querySelector<HTMLElement>('.picker-import-results')!;
    imported.hidden = inlineImports || !extra.length;
    imported.querySelector('.picker-grid')!.innerHTML = inlineImports ? '' : extra.map(card).join('');
    modal.querySelector('[data-action="import-photos"]')!.classList.toggle('primary',
      !library.photos.some(({ id }) => !missing.has(id)));
    if (batch) {
      const availableSelection = reconcileBatchSelection(batch, photoIndex, missing);
      const removed = batch.selected.length - availableSelection.length;
      if (removed) {
        batch.selected = availableSelection;
        const removal = removed === 1 ? '1 unavailable item was removed' : `${removed} unavailable items were removed`;
        const next = availableSelection.length ? 'Review the updated selection.' : 'Choose available media to fill cells.';
        modal.querySelector('.batch-notice')!.textContent = `${removal}. ${next}`;
        if (focused?.matches('[data-action="confirm-batch"]')) search?.focus({ preventScroll: true });
      }
      drawBatchSelection(batch);
    }
    const scrollKey = batch ? 'batchScroll' : 'pickerScroll';
    picker.scrollTop = state[scrollKey] ?? state.pickerScroll;
    picker.onscroll = () => { if (picker.isConnected && modal.open) state[scrollKey] = picker.scrollTop; };
    for (const { id, canvas } of thumbnails) {
      modal.querySelector(`[data-thumbnail="${CSS.escape(id)}"]`)?.append(canvas);
    }
    mountThumbnails(modal, true, undefined, singlePhoto);
    if (focusedCard?.dataset.action && !focusedCard.isConnected) {
      const replacement = modal.querySelector<HTMLButtonElement>(
        `.picker-card[data-action="${CSS.escape(focusedCard.dataset.action)}"]:not(:disabled)`);
      (replacement ?? search)?.focus({ preventScroll: true });
      replacement?.scrollIntoView({ block: 'nearest' });
    }
  }
}

function rememberPickerScroll() {
  if (!placementPicker || !modal.open) return;
  const results = modal.querySelector('#placement-results');
  if (results) placementBrowser[placementPicker.batch ? 'batchScroll' : 'pickerScroll'] = results.scrollTop;
}

function changePlacementScope(input: HTMLInputElement | HTMLSelectElement) {
  const [, surface, field] = input.id.split('-');
  if (field === 'album') {
    placementBrowser.albumId = input.value;
    placementBrowser.albumView = 'full';
    for (const select of root.querySelectorAll<HTMLSelectElement>('#placement-tray-view, #placement-picker-view')) {
      select.value = placementBrowser.albumView;
      select.closest('label')!.hidden = !input.value;
    }
  } else if (field === 'view') {
    placementBrowser.albumView = input.value === 'shortlist' ? 'shortlist' : 'full';
  } else if (field === 'query' || field === 'filter' || field === 'sort') placementBrowser[field] = input.value;
  placementBrowser.trayScroll = 0;
  placementBrowser.pickerScroll = 0;
  placementBrowser.batchScroll = undefined;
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
  recovery.innerHTML = count ? photoButton('relink', label, 'link', 'warning') : '';
  if (restoreFocus) (recovery.querySelector('button') ?? workspace.querySelector<HTMLElement>('#canvas-host'))?.focus();
}

function editorWidth(host: HTMLElement, composition = editorComposition()) {
  const visible = fitEntire ? composition.count : Math.min(2, composition.count);
  return Math.max(1, Math.floor(Math.min(640, (host.clientWidth - 48) / visible, (host.clientHeight - 32) * compositionSlideWidth(composition) / slideHeight(composition))));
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

function editorComposition() {
  const composition = project()!.composition;
  return formatDraft?.format ? { ...composition, ...formatDraft.format } : composition;
}

function buildEditor() {
  const current = project();
  const host = workspace.querySelector<HTMLElement>('#canvas-host');
  if (!current || !host) return;
  updateEditorRecovery();
  editor?.dispose();
  const composition = editorComposition();
  const readOnly = Boolean(formatDraft);
  host.classList.toggle('format-preview', readOnly);
  host.classList.toggle('show-cuts', formatDraft?.cuts ?? showCuts);
  editor = studio(host, {
    composition: readOnly ? structuredClone(composition) : composition,
    missing, images, active: activeLayer, slide: activeSlide, size: editorWidth(host, composition),
    overview: fitEntire,
    readOnly,
    adjustment: readOnly ? undefined : mediaAdjustment,
    cropBoundsChanged: updateInspector,
    viewportChanged: positionSelectionActions,
    dragChanged: dragging => {
      host.classList.toggle('moving-layer', dragging);
      positionSelectionActions();
    },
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
  host.classList.remove('moving-layer');
  positionSelectionActions();
}

let fillScope = 'carousel';

function rememberInspectorScroll() {
  const panel = workspace.querySelector<HTMLElement>('#inspector:not([hidden])');
  const mode = panel?.dataset.mode as InspectorMode | undefined;
  if (!panel || !mode || panel.querySelector('.media-adjustment')) return;
  inspectorScroll.set(mode, {
    list: panel.querySelector('.layer-list')?.scrollTop ?? 0,
    content: panel.querySelector('.inspector-content')?.scrollTop ?? 0,
  });
}

function syncEditorPanels() {
  const tray = workspace.querySelector<HTMLElement>('#editor-tray')!;
  const inspector = workspace.querySelector<HTMLElement>('#inspector')!;
  const results = tray.querySelector<HTMLElement>('.tray-photos')!;
  tray.toggleAttribute('inert', Boolean(mediaAdjustment || formatDraft));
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
  for (const name of ['photos', 'layers', 'fill', 'properties']) {
    const expanded = name === 'photos' ? trayVisible : inspectorVisible && inspectorMode === name;
    const control = workspace.querySelector<HTMLButtonElement>(`[data-action="panel:${name}"]`)!;
    control.setAttribute('aria-expanded', String(expanded));
    control.disabled = Boolean(mediaAdjustment);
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

function editingTarget(layer: Layer) {
  const layers = project()?.composition.layers ?? [];
  const index = layers.indexOf(layer);
  if (layer.kind === 'frame') {
    const composition = project()?.composition;
    const parent = composition && decorativeParent(composition, layer.id);
    if (parent) {
      const index = decorativeSlots(parent).findIndex(({ frame }) => frame.id === layer.id);
      return `Media slot ${index + 1}`;
    }
    if (index >= 0) return cameraFrame(layer.artworkId)?.name ?? `Frame ${index + 1}`;
    const grid = containingGrid(project()!.composition, layer);
    return grid?.kind === 'grid' ? `Grid cell ${grid.cells.indexOf(layer) + 1}` : 'Grid cell';
  }
  if (layer.kind === 'text') return 'Text';
  if (layer.kind === 'grid') return 'Grid';
  if (layer.kind === 'decorative-frame' || layer.kind === 'catalog-sticker') {
    return findAsset(layer.assetId)?.name ?? (layer.kind === 'decorative-frame' ? 'Decorative Frame' : 'Sticker');
  }
  return 'Sticker';
}

function editingTargetLabel(layer: Layer) {
  const target = editingTarget(layer);
  const name = layer.kind === 'frame' && layer.photoId ? photoIndex.get(layer.photoId)?.name
    : layer.kind === 'text' ? layer.text.split('\n')[0] || 'Caption'
      : layer.kind === 'paper-tape' ? stickerStyles[layer.style ?? 'tape'] : undefined;
  return name ? `${target} · ${name}` : target;
}

function mediaAdjustButton(layer: Frame) {
  return editorAction('adjust-media', 'Adjust', 'photo-control-soft', !layer.photoId || missing.has(layer.photoId));
}

function primarySelectionCommand(layer: Layer) {
  if (layer.kind === 'frame') return layer.photoId ? mediaAdjustButton(layer) : editorAction('pick-active', 'Choose media', 'photo-control-soft');
  if (layer.kind === 'text') return editorAction('edit-text', 'Edit text', 'photo-control-soft');
  if (layer.kind === 'grid') return editorAction('open-properties:grid-layout', 'Grid settings', 'photo-control-soft');
  if (layer.kind === 'decorative-frame') return editorAction('show-slots', 'Media slots', 'photo-control-soft');
  return editorAction('rotate-layer', 'Rotate sticker', 'photo-control-soft');
}

function secondarySelectionCommands(layer: Layer, floating: boolean) {
  const composition = project()!.composition;
  const standalone = composition.layers.includes(layer);
  const parent = decorativeParent(composition, layer.id);
  return `
    ${layer.kind === 'frame' && layer.photoId ? editorAction('pick-active', 'Replace media') : ''}
    ${layer.kind === 'frame' && !layer.photoId && !standalone && !parent ? editorAction('batch-active', 'Batch Fill') : ''}
    ${standalone && (layer.kind === 'text' || layer.kind === 'grid' || layer.kind === 'decorative-frame')
      ? editorAction('rotate-layer', 'Rotate 15°') : ''}
    ${floating && layer.kind !== 'grid' ? editorAction('open-properties', 'Properties') : ''}
    ${parent ? editorAction(`select-layer:${parent.id}`, 'Select frame') : ''}
    ${standalone ? editorAction('duplicate-layer', 'Duplicate layer') + (!floating ? editorButton('remove-layer', 'Delete layer', 'trash') : '') : ''}
    ${layer.kind === 'frame' && layer.photoId ? editorAction('remove-photo', 'Remove media', 'destructive') : ''}
    ${floating ? editorAction('deselect', 'Deselect') : ''}
  `;
}

function setAddMenu(open: boolean, restoreFocus = false) {
  const menu = workspace.querySelector<HTMLElement>('#add-menu')!;
  const trigger = workspace.querySelector<HTMLButtonElement>('[data-action="add"]')!;
  menu.hidden = !open;
  trigger.setAttribute('aria-expanded', String(open));
  if (open) menu.querySelector('button')?.focus({ preventScroll: true });
  else if (restoreFocus) trigger.focus({ preventScroll: true });
}

function setSelectionMenu(open: boolean, restoreFocus = false) {
  const more = workspace.querySelector<HTMLButtonElement>('#selection-actions [data-action="selection-more"]');
  const menu = workspace.querySelector<HTMLElement>('#selection-menu');
  if (!more || !menu) return;
  menu.hidden = !open;
  more.setAttribute('aria-expanded', String(open));
  positionSelectionActions();
  if (open && !menu.hidden) menu.querySelector('button')?.focus({ preventScroll: true });
  else if (restoreFocus) more.focus({ preventScroll: true });
}

function positionSelectionActions() {
  const actions = workspace.querySelector<HTMLElement>('#selection-actions');
  const host = workspace.querySelector<HTMLElement>('#canvas-host');
  const canvas = host?.querySelector('canvas');
  const layer = selectedLayer();
  if (!actions || !host) return;
  const hide = () => {
    if (actions.contains(document.activeElement)) host.focus({ preventScroll: true });
    actions.hidden = true;
    const menu = actions.querySelector<HTMLElement>('#selection-menu');
    if (menu) menu.hidden = true;
    actions.querySelector('[data-action="selection-more"]')?.setAttribute('aria-expanded', 'false');
  };
  if (!canvas || !layer || mediaAdjustment || formatDraft ||
      host.querySelector('.canvas-caption') || host.classList.contains('moving-layer')) {
    hide();
    return;
  }

  const workspaceBounds = host.getBoundingClientRect();
  const canvasBounds = canvas.getBoundingClientRect();
  const composition = project()!.composition;
  const scale = canvasBounds.width / compositionSlideWidth(composition);
  const widthOnCanvas = layerWidth(layer);
  const right = layer.x + widthOnCanvas;
  const bottom = layer.y + layer.h;
  const pivot = layer.kind === 'frame' ? decorativeParent(composition, layer.id) ?? containingGrid(composition, layer) ?? layer : layer;
  const toViewport = (x: number, y: number) => {
    const rotated = rotatePoint(pivot, x, y, pivot.rotation ?? 0);
    return { x: canvasBounds.left - workspaceBounds.left + rotated.x * scale,
      y: canvasBounds.top - workspaceBounds.top + rotated.y * scale };
  };
  const corners = [[layer.x, layer.y], [right, layer.y], [right, bottom], [layer.x, bottom]]
    .map(([x, y]) => toViewport(x, y));
  const targetLeft = Math.max(0, Math.min(...corners.map(({ x }) => x)));
  const targetRight = Math.min(host.clientWidth, Math.max(...corners.map(({ x }) => x)));
  const targetTop = Math.min(...corners.map(({ y }) => y));
  const targetBottom = Math.max(...corners.map(({ y }) => y));
  const inset = 8;
  const gap = 10;
  actions.hidden = false;
  const { offsetWidth: width, offsetHeight: height } = actions;
  const rotation = composition.layers.includes(layer) ? rotationHandle({ ...layer, w: widthOnCanvas }, 1 / scale) : undefined;
  const rotationY = rotation ? toViewport(rotation.x, rotation.y).y : undefined;
  const above = Math.min(targetTop, rotationY === undefined ? targetTop : rotationY - 4) - gap - height;
  const below = Math.max(targetBottom, rotationY === undefined ? targetBottom : rotationY + 4) + gap;
  if (targetRight <= targetLeft || targetBottom <= 0 || targetTop >= host.clientHeight ||
      width > host.clientWidth - 2 * inset || (above < inset && below + height > host.clientHeight - inset)) {
    hide();
    return;
  }

  const top = above >= inset ? above : below;
  const left = Math.max(inset, Math.min((targetLeft + targetRight - width) / 2, host.clientWidth - inset - width));
  actions.style.left = `${left}px`;
  actions.style.top = `${top}px`;

  const menu = actions.querySelector<HTMLElement>('#selection-menu:not([hidden])');
  if (menu) {
    menu.style.maxHeight = '';
    const { offsetWidth: menuWidth, offsetHeight: menuHeight } = menu;
    const menuGap = 6;
    const menuLeft = Math.max(inset, Math.min(left + width - menuWidth, host.clientWidth - inset - menuWidth));
    const upperEdge = Math.min(top, targetTop) - menuGap;
    const lowerEdge = Math.max(top + height, targetBottom) + menuGap;
    const aboveSpace = upperEdge - inset;
    const belowSpace = host.clientHeight - inset - lowerEdge;
    const leftEdge = Math.min(left, targetLeft) - menuGap;
    const rightEdge = Math.max(left + width, targetRight) + menuGap;
    let x = menuLeft;
    let y: number;
    if (menuHeight <= aboveSpace) {
      y = upperEdge - menuHeight;
    } else if (menuHeight <= belowSpace) {
      y = lowerEdge;
    } else if (menuWidth <= host.clientWidth - inset - rightEdge || menuWidth <= leftEdge - inset) {
      x = menuWidth <= host.clientWidth - inset - rightEdge ? rightEdge : leftEdge - menuWidth;
      const height = Math.min(menuHeight, host.clientHeight - 2 * inset);
      menu.style.maxHeight = `${height}px`;
      y = Math.max(inset, Math.min(top, host.clientHeight - inset - height));
    } else if (Math.max(aboveSpace, belowSpace) >= 44) {
      const height = Math.max(aboveSpace, belowSpace);
      menu.style.maxHeight = `${height}px`;
      y = aboveSpace >= belowSpace ? upperEdge - height : lowerEdge;
    } else {
      menu.hidden = true;
      const more = actions.querySelector<HTMLButtonElement>('[data-action="selection-more"]');
      more?.setAttribute('aria-expanded', 'false');
      more?.focus({ preventScroll: true });
      return;
    }
    menu.style.left = `${x - left}px`;
    menu.style.top = `${y - top}px`;
  }
}

function updateSelectionActions(layer?: Layer) {
  const actions = workspace.querySelector<HTMLElement>('#selection-actions');
  if (!actions) return;
  const photo = layer?.kind === 'frame' ? layer.photoId : undefined;
  const key = layer ? JSON.stringify([layer.id, photo, photo && missing.has(photo)]) : '';
  if (actions.dataset.target !== key) {
    if (actions.contains(document.activeElement)) {
      workspace.querySelector<HTMLElement>('#canvas-host')?.focus({ preventScroll: true });
    }
    actions.innerHTML = layer ? `
      ${primarySelectionCommand(layer)}
      ${project()?.composition.layers.includes(layer) ? editorButton('remove-layer', 'Delete layer', 'trash', { compact: true }) : ''}
      ${editorButton('selection-more', 'More', 'more', { controls: 'selection-menu', expanded: false })}
      <div id="selection-menu" role="group" aria-label="More selection actions" hidden>${secondarySelectionCommands(layer, true)}</div>
    ` : '';
    actions.dataset.target = key;
  }
  positionSelectionActions();
}

function updateSelectionContext(layer = selectedLayer()) {
  const host = workspace.querySelector('#canvas-host');
  if (!host) return;
  workspace.querySelector('#editing-target')!.textContent = layer ? editingTargetLabel(layer) : '';
  const description = formatDraft ? 'format-preview-label' : layer ? 'editing-target' : undefined;
  if (description) host.setAttribute('aria-describedby', description);
  else host.removeAttribute('aria-describedby');
  host.classList.toggle('adjusting', Boolean(mediaAdjustment));
  updateSelectionActions(layer);
}

function focusInsertedLayer() {
  const control = workspace.querySelector<HTMLButtonElement>('#selection-actions:not([hidden]) > button:first-child:not(:disabled)');
  (control ?? workspace.querySelector<HTMLElement>('#canvas-host'))?.focus({ preventScroll: true });
}

function updateCaptionLabel(text: string) {
  const title = text.split('\n')[0] || 'Caption';
  const item = workspace.querySelector<HTMLButtonElement>('.layer-item[aria-pressed=true]');
  if (item) {
    item.title = title;
    item.querySelector('.layer-name')!.textContent = title;
  }
  const heading = workspace.querySelector<HTMLElement>('.properties-target');
  const layer = selectedLayer();
  if (heading && layer?.kind === 'text') {
    heading.textContent = editingTargetLabel(layer);
    const height = workspace.querySelector<HTMLInputElement>('#geometry-h');
    if (height && document.activeElement !== height) height.value = String(Math.round(layer.h));
  }
  updateSelectionContext(layer);
}

function textAppearance(layer: Extract<Layer, { kind: 'text' }>) {
  const face = layer.font ?? (layer.serif ? 'serif' : 'sans');
  return `
    <label class="property-field">Typeface <select id="text-face">
      ${option('serif', 'Serif', face)}${option('sans', 'Sans serif', face)}${option('handwritten', 'Handwritten', face)}
    </select></label>
    <label class="property-field">Alignment <select id="text-align">
      ${option('left', 'Left', layer.align ?? 'left')}${option('center', 'Center', layer.align)}${option('right', 'Right', layer.align)}
    </select></label>
    <label class="property-field">Text color <input id="text-color" type="color" value="${escape(layer.color)}"></label>`;
}

function layerProperties(layer: Layer) {
  const standalone = project()!.composition.layers.includes(layer);
  const geometry = standalone ? `<div class="geometry-fields" role="group" aria-label="Geometry">${(['x', 'y', 'w', 'h'] as const).map((field, index) =>
    `<label class="property-field" for="geometry-${field}">${['X', 'Y', 'Width', 'Height'][index]}<input id="geometry-${field}" type="number" data-geometry="${field}" value="${Math.round(layer[field])}"></label>`).join('')}</div>` : '';
  return `<div class="layer-properties" role="group" aria-label="Layer properties">
    ${geometry}
    ${layer.kind === 'frame' ? `<div class="property-fields">
      ${!layer.artworkId && !decorativeParent(project()!.composition, layer.id) ? `<label class="property-field">Border style <select id="paper-edge">
        ${option('', 'Straight', layer.paperEdge ?? '')}
        ${Object.entries(paperEdgeStyles).map(([style, name]) => option(style, name, layer.paperEdge)).join('')}
      </select></label>` : ''}
      <label class="property-field">Border <input id="border-color" type="color" value="${escape(layer.border ?? '#f9f4e8')}"></label>
      <label class="property-field">Border width <input id="border-width" type="range" min="0" max="25" value="${layer.borderWidth ?? 0}"></label>
      ${standalone ? editorAction('rotate-layer', 'Rotate frame') : ''}
    </div>` : layer.kind === 'text' ? `<div class="property-fields">
      <textarea id="caption" aria-label="Caption text" rows="2">${escape(layer.text)}</textarea>
      <div class="text-styles" role="group" aria-label="Text styles">
        ${editorAction('text-style:handwritten', 'Handwritten')}${editorAction('text-style:sans', 'Label')}${editorAction('text-style:serif', 'Title')}
      </div>
      ${textAppearance(layer)}
      <label class="property-field">Text size <input id="text-size" type="range" min="8" max="90" value="${layer.size}"></label>
      <label class="property-field">Opacity <input id="text-opacity" type="range" min="0" max="1" step="0.01" value="${layer.opacity ?? 1}"></label>
    </div>` : layer.kind === 'grid' ? `<div class="property-fields">
      <label class="property-field">Layout <select id="grid-layout">
        ${gridPresets.map(([id, name]) => option(id, name, layer.layout)).join('')}
      </select></label>
      <label class="property-field">Gap <input id="grid-gap" type="range" min="0" max="40" value="${layer.gap}"></label>
    </div>` : ''}
  </div>`;
}

function cropPresetControls(adjustment: MediaAdjustment) {
  const ratios = cropRatios.map(label => {
    const [width, height] = label.split(':').map(Number);
    return { label, ratio: width / height };
  });
  const active = ratios.find(({ ratio }) => ratio === adjustment.crop.ratio)?.label ??
    (adjustment.crop.bounds || adjustment.crop.ratio ? 'Custom' : 'Original');
  return `<div class="crop-options">
    <span id="crop-aspect">Aspect ${active}</span>
    <div class="crop-presets" role="group" aria-label="Crop presets">
      <button type="button" class="photo-control" data-action="crop-ratio:original" aria-pressed="${active === 'Original'}">Original</button>
      ${ratios.map(({ label, ratio }) => `<button type="button" class="photo-control" data-action="crop-ratio:${ratio}"
        aria-pressed="${active === label}"><span class="crop-preset-shape" aria-hidden="true" style="--crop-ratio:${ratio}"></span>${label}</button>`).join('')}
    </div>
  </div>`;
}

function focusAdjustmentAction(action: string) {
  workspace.querySelector<HTMLButtonElement>(`#inspector [data-action="${CSS.escape(action)}"]`)?.focus({ preventScroll: true });
}

function adjustmentControls(adjustment: MediaAdjustment) {
  return `
    <div class="media-adjustment" role="group" aria-label="Adjust media">
      <div class="adjustment-modes" role="group" aria-label="Media adjustment mode">
        <button type="button" class="photo-control" data-action="adjust-mode:reframe" aria-pressed="${adjustment.mode === 'reframe'}">Reframe</button>
        <button type="button" class="photo-control" data-action="adjust-mode:crop" aria-pressed="${adjustment.mode === 'crop'}">Crop</button>
      </div>
      ${adjustment.mode === 'reframe'
        ? `<label class="adjustment-field">Zoom <input id="crop-zoom" type="range" min="1" max="4" step="0.01" value="${adjustment.crop.zoom}"></label>`
        : cropPresetControls(adjustment)}
      <div class="adjustment-actions">
        ${editorAction('reset-adjustment', 'Reset')}${editorAction('cancel-adjustment', 'Cancel')}${editorAction('apply-adjustment', 'Done', 'primary')}
      </div>
    </div>`;
}

function restoreAdjustmentPanels() {
  if (!adjustmentReturn) return;
  inspectorMode = adjustmentReturn.inspector;
  lastEditorPanel = adjustmentReturn.lastPanel;
  adjustmentReturn = undefined;
}

function finishMediaAdjustment(apply: boolean) {
  const adjustment = mediaAdjustment;
  if (!adjustment) return;
  const frame = selectedLayer();
  const returnFocus = adjustmentReturn?.focus;
  mediaAdjustment = undefined;
  restoreAdjustmentPanels();
  if (apply && frame?.kind === 'frame' && frame.id === adjustment.id &&
      JSON.stringify(frame.crop) !== JSON.stringify(adjustment.crop)) {
    frame.crop = adjustment.crop;
    persist(true);
  }
  editor?.adjust();
  syncEditorPanels();
  updateHistoryButtons();
  const surface = returnFocus === 'floating' ? '#selection-actions' : returnFocus === 'properties' ? '#inspector' : undefined;
  const opener = surface && workspace.querySelector<HTMLButtonElement>(`${surface}:not([hidden]) [data-action="adjust-media"]`);
  (opener || workspace.querySelector<HTMLElement>('#canvas-host'))?.focus({ preventScroll: true });
}

function updateInspector(rememberScroll = true) {
  updateSelectionContext();
  const panel = workspace.querySelector<HTMLElement>('#inspector');
  const current = project();
  if (!panel || panel.hidden || !current || !inspectorMode) return;
  if (rememberScroll && !mediaAdjustment) rememberInspectorScroll();
  const layer = selectedLayer();
  const parent = decorativeParent(current.composition, layer?.id);
  if ((layer?.kind !== 'frame' || parent) && fillScope === 'slot') fillScope = 'carousel';
  const title = { layers: 'Layers', fill: 'Fill', properties: 'Properties' }[inspectorMode];
  panel.setAttribute('aria-label', title);
  const scroll = !mediaAdjustment ? inspectorScroll.get(inspectorMode) : undefined;
  panel.dataset.mode = inspectorMode;
  const focused = document.activeElement instanceof HTMLElement && panel.contains(document.activeElement)
    ? document.activeElement : undefined;
  panel.innerHTML = `
    <div class="panel-heading"><h2>${title}</h2>
      ${mediaAdjustment ? '' : editorButton('close-inspector', 'Close inspector', 'close', { compact: true })}</div>
    <div class="inspector-content">
    ${inspectorMode === 'layers' ? `<section>
      <div class="layer-list" role="group" aria-label="Select layer">${current.composition.layers.map((item, index) => {
        const photo = item.kind === 'frame' && item.photoId ? photoIndex.get(item.photoId) : undefined;
        const title = item.kind === 'text' ? item.text.split('\n')[0] || 'Caption'
          : item.kind === 'paper-tape' ? stickerStyles[item.style ?? 'tape']
          : item.kind === 'frame' ? cameraFrame(item.artworkId)?.name ?? photo?.name ?? `Frame ${index + 1}` : editingTarget(item);
        const slide = layerStartSlide(item.x, current.composition.count) + 1;
        return `<button type="button" class="layer-item" data-layer-id="${escape(item.id)}" data-action="select-layer:${escape(item.id)}" aria-pressed="${activeLayer === item.id || parent?.id === item.id}" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Delete"
          title="${escape(title)}"><span class="layer-sample" aria-hidden="true">
            ${icon(item.kind === 'text' ? 'caption' : photo ? 'photos' : 'frame')}
            ${item.kind === 'frame' && (photo || item.fill || item.artworkId) ? `<canvas width="80" height="56" data-layer-sample="${escape(item.id)}" hidden></canvas>` : ''}
          </span><span class="layer-name">${escape(title)}</span>
          <span class="layer-slide"><span class="sr-only">Slide </span><span>${slide}</span></span>
          <span class="layer-grip" aria-hidden="true">${icon('grip')}</span></button>`;
      }).reverse().join('') || '<p class="hint">Add a frame or caption to start layering.</p>'}</div>
    </section>
    ` : inspectorMode === 'fill' ? `
      ${editorSelect('fill-scope', 'Fill target', option('carousel', 'Whole carousel', fillScope) +
        option('slide', `Slide ${activeSlide + 1}`, fillScope) + (layer?.kind === 'frame' && !parent ? option('slot', 'Selected frame', fillScope) : ''))}
      <div id="fill-controls"></div>
    ` : propertiesContent(layer)}
    ${missing.size && !mediaAdjustment ? editorAction('relink', 'Relink missing photos', 'warning') : ''}
    </div>
  `;
  if (scroll) {
    panel.querySelector('.layer-list')?.scrollTo({ top: scroll.list });
    panel.querySelector('.inspector-content')?.scrollTo({ top: scroll.content });
  }
  const replacement = focused?.id ? `#${CSS.escape(focused.id)}`
    : focused?.dataset.action ? `[data-action="${CSS.escape(focused.dataset.action)}"]` : undefined;
  paintFillControls();
  if (replacement) {
    (panel.querySelector<HTMLElement>(replacement) ?? panel.querySelector<HTMLButtonElement>('[data-action="close-inspector"]'))
      ?.focus({ preventScroll: true });
  }
  paintLayerSamples();
}

function gridSelectionControls(layer: Layer) {
  const grid = layer.kind === 'grid' ? layer
    : layer.kind === 'frame' ? containingGrid(project()!.composition, layer) : undefined;
  if (grid?.kind !== 'grid') return '';
  const choices = [{ layer: grid, label: 'Grid', name: 'Whole grid' }, ...gridCells(grid).map(({ frame, number }) =>
    ({ layer: frame, label: String(number), name: `Grid cell ${number}` }))];
  return `<div class="grid-selection" role="group" aria-label="Grid selection">
    ${choices.map(choice => `<button type="button" class="photo-control" data-action="select-layer:${escape(choice.layer.id)}"
      aria-label="${choice.name}" aria-pressed="${choice.layer === layer}">${choice.label}</button>`).join('')}
  </div>`;
}

function decorativeSelectionControls(layer: Layer) {
  const frame = layer.kind === 'decorative-frame' ? layer : decorativeParent(project()!.composition, layer.id);
  if (!frame) return '';
  return `<div class="asset-slots" role="group" aria-label="Media slots">${decorativeSlots(frame).map(({ frame: slot }, index) => {
    const photo = slot.photoId && photoIndex.get(slot.photoId);
    const description = !slot.photoId ? 'Empty' : !photo ? 'Missing original' :
      missing.has(photo.id) ? `Missing: ${photo.name}` : photo.name;
    return `<button type="button" data-action="select-layer:${escape(slot.id)}" aria-pressed="${slot === layer}">
      <span>Media slot ${index + 1}</span><small>${escape(description)}</small></button>`;
  }).join('')}</div>`;
}

function propertiesContent(layer?: Layer) {
  if (!layer) return '<p class="hint">Select a layer to edit its properties.</p>';
  return `<h3 class="properties-target">${escape(editingTargetLabel(layer))}</h3>
    ${mediaAdjustment ? adjustmentControls(mediaAdjustment) : `
      ${gridSelectionControls(layer)}
      ${decorativeSelectionControls(layer)}
      <div class="properties-actions" role="group" aria-label="Selection commands">
        ${layer.kind !== 'grid' ? primarySelectionCommand(layer) : ''}${secondarySelectionCommands(layer, false)}
      </div>
      ${layerProperties(layer)}`}
  `;
}

function paintLayerSamples() {
  if (view !== 'editor' || inspectorMode !== 'layers') return;
  const layers = new Map(project()?.composition.layers.map((layer) => [layer.id, layer]));
  for (const canvas of workspace.querySelectorAll<HTMLCanvasElement>('[data-layer-sample]')) {
    const layer = layers.get(canvas.dataset.layerSample ?? '');
    if (layer?.kind !== 'frame') continue;
    const image = layer.photoId ? images.get(layer.photoId) : undefined;
    canvas.hidden = !image && !layer.fill && !layer.artworkId;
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
    drawFrame(ctx, layer, image);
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
  const control = workspace.querySelector<HTMLElement>('#fill-controls');
  if (!control) return;
  const fill = currentFill();
  const focused = document.activeElement;
  const restoreFocus = focused instanceof HTMLElement && control.contains(focused) ? focused : undefined;
  const color = fillStyle(fill);
  const intensity = fill?.intensity ?? 0.65;
  control.innerHTML = `
    <section class="fill-section" aria-labelledby="fill-colors-heading">
      <h3 id="fill-colors-heading">Color</h3>
      <div class="palette">${palette.map((color) =>
        `<button type="button" data-action="fill:${color}" style="--chip:${color}" aria-label="Color ${color}" title="${color}"
          aria-pressed="${fill?.color === color}">${fill?.color === color ? icon('check') : ''}</button>`).join('')}</div>
      <label class="fill-custom"><span>Custom color</span><span class="fill-color-value" aria-hidden="true">${escape(color.toUpperCase())}</span>
        <input id="fill-color" type="color" value="${escape(color)}">
      </label>
    </section>
    <section class="fill-section" aria-labelledby="fill-texture-heading">
      <h3 id="fill-texture-heading">Material</h3>
      ${editorSelect('texture', 'Texture', option('', 'None', fill?.texture ?? '') + Object.entries(textureNames).map(
        ([key, name]) => option(key, name, fill?.texture)).join(''))}
      ${fill?.texture ? `<canvas class="texture-sample" data-fill-sample="texture" width="320" height="88" aria-hidden="true"></canvas>
        <div class="fill-intensity">
          <label for="intensity">Intensity</label><span id="intensity-value" aria-hidden="true">${Math.round(intensity * 100)}%</span>
          <input id="intensity" type="range" min="0" max="1" step="0.01" value="${intensity}" aria-valuetext="${Math.round(intensity * 100)}%">
        </div>` : ''}
    </section>
    ${fillScope !== 'slot' && (fill?.imageId || hasArtwork('background')) ? `<section class="fill-section" aria-labelledby="fill-image-heading">
      <h3 id="fill-image-heading">Background image</h3>
      ${fill?.imageId ? `<canvas class="texture-sample" data-fill-sample="image" width="320" height="88" aria-hidden="true"></canvas>
        <span class="fill-image-name">${escape(findAsset(fill.imageId)?.name ?? 'Image background')}</span>
        ${findAsset(fill.imageId)?.seamless ? `<label class="fill-repeat"><input id="background-repeat" type="checkbox" ${fill.repeat ? 'checked' : ''}> Repeat seamless image</label>` : ''}` : ''}
      ${hasArtwork('background') ? editorAction('background-picker', fill?.imageId ? 'Change background' : 'Choose background') : ''}
      ${fill?.imageId ? editorAction('clear-background-image', 'Remove image') : ''}
    </section>` : ''}
    ${fill && fillScope !== 'carousel' ? editorAction('clear-fill', 'Clear fill') : ''}
  `;
  paintTextureSample();
  if (restoreFocus) {
    const selector = restoreFocus.id ? `#${CSS.escape(restoreFocus.id)}` : `[data-action="${CSS.escape(restoreFocus.dataset.action ?? '')}"]`;
    (control.querySelector<HTMLElement>(selector) ?? workspace.querySelector<HTMLElement>('#fill-scope'))?.focus({ preventScroll: true });
  }
}

function paintTextureSample() {
  const fill = currentFill();
  if (!fill) return;
  for (const sample of workspace.querySelectorAll<HTMLCanvasElement>('[data-fill-sample]')) {
    const material = sample.dataset.fillSample === 'texture' ? { color: fill.color, texture: fill.texture, intensity: fill.intensity } : fill;
    drawFill(sample.getContext('2d')!, material, { x: 0, y: 0, w: sample.width, h: sample.height });
  }
}

function openModal(contents: string, name: string, className = '', descriptionId?: string) {
  photoReview?.dispose();
  photoReview = undefined;
  rememberPickerScroll();
  placementPicker = undefined;
  disposePickerThumbnails?.();
  disposePickerThumbnails = undefined;
  modal.className = className;
  modal.setAttribute('aria-label', name);
  if (descriptionId) modal.setAttribute('aria-describedby', descriptionId);
  else modal.removeAttribute('aria-describedby');
  modal.innerHTML = contents;
  if (!modal.open) modal.showModal();
  else modal.querySelector<HTMLButtonElement>('button')?.focus();
}

function modalHeading(title: string, subtitle = '', closeButton = true, actions = '') {
  const controls = !closeButton ? actions : view === 'editor'
    ? editorButton('close', 'Close', 'close', { compact: true, soft: true }) : button('close', 'Close');
  return `<div class="modal-heading"><div><h2>${escape(title)}</h2>${subtitle ? `<p>${escape(subtitle)}</p>` : ''}</div>
    ${controls}</div>`;
}

const assetPickerTitles: Record<AssetType, string> = {
  sticker: 'Stickers', frame: 'Decorative Frames', background: 'Backgrounds',
};

function visualChoice(action: string, label: string, preview: string) {
  return `<button type="button" class="visual-choice" data-action="${escape(action)}" aria-label="${escape(label)}" title="${escape(label)}">${preview}</button>`;
}

const insertedGridSize = { w: 264, h: 294, gap: 6 };
const insertedStickerSize = { w: 80, h: 24 };

function showGridPicker() {
  const choices = gridPresets.map(([layout, label]) => {
    const grid: Grid = { id: '', kind: 'grid', layout, dividers: {}, cells: [], x: 0, y: 0, ...insertedGridSize };
    const cells = gridFrames(grid).map(({ x, y, w, h }) => `<span style="left:${x / grid.w * 100}%;top:${y / grid.h * 100}%;width:${w / grid.w * 100}%;height:${h / grid.h * 100}%"></span>`);
    return visualChoice(`insert-grid:${layout}`, label, `<span class="grid-sample" aria-hidden="true">${cells.join('')}</span>`);
  });
  openModal(`${modalHeading('Grid layouts')}<div class="visual-choices grid-choices">${choices.join('')}</div>`, 'Grid layouts', 'picker-dialog');
}

function paperStickerChoices() {
  return `<div class="visual-choices paper-sticker-choices">${Object.entries(stickerStyles).map(([style, label]) =>
    visualChoice(`insert-sticker:${style}`, label, '<canvas width="240" height="96" aria-hidden="true"></canvas>')).join('')}</div>`;
}

function paintPaperStickerChoices() {
  for (const style of Object.keys(stickerStyles) as (keyof typeof stickerStyles)[]) {
    const sample = modal.querySelector<HTMLCanvasElement>(`[data-action="insert-sticker:${style}"] canvas`)!;
    const ctx = sample.getContext('2d')!;
    ctx.scale(2, 2);
    const { w, h } = insertedStickerSize;
    drawPaperSticker(ctx, style, { x: (sample.width / 2 - w) / 2, y: (sample.height / 2 - h) / 2, w, h });
  }
}

function cameraFrameChoices() {
  return `<section class="asset-built-ins"><h3>Retro cameras</h3>
    <div class="picker-grid frame-picker">${cameraFrames.map(({ id, name }) => `
      <button type="button" class="picker-card" data-action="add-frame:${escape(id)}">
        <img src="${escape(frameArtworkUrl(id))}" alt="">
        <span class="picker-filename">${escape(name)}</span>
      </button>`).join('')}</div></section>`;
}

function showAssetPicker(type: AssetType) {
  const title = assetPickerTitles[type];
  const paperStickers = type === 'sticker' ? paperStickerChoices() : '';
  openModal(`${modalHeading(title)}
    ${paperStickers ? `<section class="asset-built-ins"><h3>Paper stickers</h3>${paperStickers}</section>` : ''}
    <div class="library-tools asset-filters">
      <label class="photo-search"><span class="sr-only">Search assets</span><input type="search" id="asset-query" placeholder="Search name, tag, or color" ${paperStickers ? '' : 'autofocus'}></label>
      <label>Collection <select id="asset-collection">${option('', 'All collections')}
        ${artworkCatalog.collections.map(({ id, name }) => option(id, name)).join('')}</select></label>
      <label>Sort <select id="asset-sort">${option('name', 'Name A–Z')}${option('reverse', 'Name Z–A')}</select></label>
      <label class="asset-favorites"><input type="checkbox" id="asset-favorites"> Favorites</label>
    </div>
    <div id="asset-results" class="picker-grid" aria-label="${title}" data-asset-type="${type}"></div>
    ${type === 'frame' ? `${cameraFrameChoices()}<div class="modal-actions">${photoButton('add-frame', 'Add plain frame', 'frame', 'photo-control-soft')}</div>` : ''}
  `, title, 'picker-dialog asset-picker');
  if (paperStickers) paintPaperStickerChoices();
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
      <button type="button" class="picker-card" data-action="place-asset:${escape(asset.id)}" aria-label="${escape(asset.name)}" ${asset.type === 'sticker' ? `title="${escape(asset.name)}"` : ''}>
        <span class="asset-artwork" aria-hidden="true"></span>
        ${asset.type === 'sticker' ? '' : `<span class="picker-filename" title="${escape(asset.name)}">${escape(asset.name)}</span>`}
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
    inspectorMode = 'properties';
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

function openPhotoReview(
  title: string,
  options: PhotoReviewOptions,
  onClose?: () => void,
  completion?: { instructions: string; actions: string },
) {
  if (!options.photos.length) return;
  const actions = completion?.actions ?? `<button type="button" class="photo-control photo-icon-button"
    data-action="close" aria-label="Close">${icon('close')}</button>`;
  const heading = modalHeading(title, completion?.instructions, false, actions);
  const className = completion ? 'photo-review-dialog import-photo-review' : 'photo-review-dialog';
  openModal(`${heading}<div class="photo-review"></div>`, title, className);
  const close = modal.querySelector<HTMLButtonElement>('[data-action="close"]')!;
  close.setAttribute('aria-keyshortcuts', 'Escape');
  close.title = `${completion ? 'Cancel' : 'Close'} (Esc)`;
  photoReview = { ...mountPhotoReview(modal, options), onClose };
  modal.scrollTop = 0;
}

function reviewAlbum() {
  const album = library.albums.find((item) => item.id === filter);
  if (!album) return;
  const candidates = photos(new Set(album.photos)).filter((photo) => !isClip(photo));
  if (!candidates.length) return;
  const ids = candidates.map(({ id }) => id);
  if (!album.review) {
    album.review = { currentPhotoId: ids[0], knownPhotoIds: ids };
    void persist();
  }
  const known = new Set(album.review.knownPhotoIds);
  openPhotoReview(`Review ${album.name}`, {
    photos: candidates,
    shortlisted: album.shortlist ?? [],
    initialPhotoId: album.review.currentPhotoId,
    newPhotoIds: ids.filter((id) => !known.has(id)),
    isUnavailable: (id) => missing.has(id),
    onChange: ({ currentPhotoId, shortlisted, reviewedPhotoIds }) => {
      reviewedPhotoIds.forEach((id) => known.add(id));
      album.review = { currentPhotoId, knownPhotoIds: [...known] };
      album.shortlist = shortlisted;
      void persist();
    },
  }, () => {
    if (view === 'library' && filter === album.id) {
      if (libraryPhotoOptions().albumView === 'shortlist') drawLibrary();
      workspace.querySelector<HTMLElement>('[data-action="review-album"]')?.focus({ preventScroll: true });
    }
  });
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
  const favorite = library.favorites.includes(photo.id);
  const close = `<button type="button" class="photo-control photo-icon-button photo-control-soft" data-action="close"
    aria-label="Close" title="Close (Esc)">${icon('close')}</button>`;
  openModal(`${modalHeading(photo.name, `${previewIndex + 1} of ${previewIds.length}`, false, close)}
    <div id="photo-large" class="photo-large">${missing.has(photo.id) ? 'Original unavailable' : 'Opening photo…'}</div>
    <div class="modal-actions photo-preview-actions">
      ${photoButton('photo-prev', 'Previous', 'back', '', previewIndex === 0)}
      ${photoButton('photo-next', 'Next', 'forward', '', previewIndex === previewIds.length - 1)}
      <button type="button" class="photo-control favorite" data-action="favorite:${escape(photo.id)}" aria-pressed="${favorite}">
        ${icon('favorite')} ${favorite ? 'Remove favorite' : 'Favorite'}
      </button>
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
  } else if (!missing.has(photo.id)) void mountablePhotoImage(photo, 1600).then((image) => {
    if (!container.isConnected) return;
    image.alt = photo.name;
    container.replaceChildren(image);
  }).catch(() => {
    if (container.isConnected) container.textContent = 'Could not open this photo.';
  });
}

function pickerOpener() {
  const opener = document.activeElement;
  if (opener?.matches('#selection-actions [data-action="selection-more"]')) return '#selection-actions:not([hidden]) [data-action="selection-more"]';
  if (opener?.matches('#selection-actions [data-action="pick-active"]')) return '#selection-actions:not([hidden]) > button:first-child:not(:disabled)';
  if (opener?.matches('#inspector [data-action="batch-active"]')) return '#inspector:not([hidden]) .properties-actions [data-action="batch-active"]';
  if (opener?.matches('#inspector [data-action="pick-active"]')) return '#inspector:not([hidden]) .properties-actions [data-action="pick-active"]';
  if (opener?.matches('[data-action="add"]')) return '[data-action="add"]';
}

function batchDestinations({ cells, targets }: BatchFill['plan']) {
  const diagram = cells.map((cell) => {
    const order = targets.indexOf(cell) + 1;
    return `<span class="batch-cell${order ? ' batch-target' : ''}" style="left:${cell.x}%;top:${cell.y}%;width:${cell.width}%;height:${cell.height}%">${order || ''}</span>`;
  }).join('');
  return `<aside class="batch-destinations" aria-labelledby="batch-destinations-heading" tabindex="0">
    <h3 id="batch-destinations-heading">Destinations</h3>
    <div class="batch-diagram" aria-hidden="true">${diagram}</div>
    <ol aria-label="Batch destinations">${targets.map(({ number }) =>
      `<li>Grid cell ${number}<span class="batch-assignment"></span></li>`).join('')}</ol>
  </aside>`;
}

function openPicker(layerId?: string, importedIds: string[] = [], opener = pickerOpener(), batch?: BatchFill) {
  const current = project();
  const layer = current && findLayer(current.composition, layerId);
  if (!current || (layerId && layer?.kind !== 'frame')) return;
  const title = batch ? 'Batch Fill' : layer?.kind === 'frame' && layer.photoId ? 'Replace media' : 'Choose media';
  const zoom = placementBrowser.pickerZoom;
  const singlePhoto = zoom === singlePhotoZoom;
  const results = `<div class="picker-media${singlePhoto ? ' single-photo' : ''}" style="--picker-thumbnail-scale:${zoom / 100}">
    <section class="picker-import-results" aria-labelledby="picker-import-heading" hidden>
      <h3 id="picker-import-heading">From this import</h3>
      <div class="picker-grid"></div>
    </section>
    <div class="picker-grid" id="placement-results" role="region" aria-label="Library results"></div>
  </div>`;
  const description = batch ? 'Choose photos and clips in the order you want to place them.' : layer ? editingTarget(layer) : '';
  openModal(`<header class="modal-heading picker-heading">
      <div><h2>${title}</h2>${description ? `<p id="picker-target">${escape(description)}</p>` : ''}</div>
      ${batch ? '' : editorButton('close', 'Close', 'close', { compact: true, soft: true })}
    </header>
    ${placementControls('picker')}
    <div class="picker-results-heading">
      <span id="picker-result-count" aria-live="polite"></span>
      <label class="picker-zoom">Thumbnail size
        <input id="placement-picker-zoom" type="range" min="60" max="${singlePhotoZoom}" step="10" value="${zoom}"
          aria-valuetext="${singlePhoto ? 'One at a time' : `${zoom}%`}">
      </label>
    </div>
    ${batch ? `<p class="batch-notice warning" role="alert"></p>
      <div class="batch-body">${batchDestinations(batch.plan)}${results}</div>` : results}
    <div class="modal-actions picker-actions">
      <div class="button-row picker-import-actions">
        ${photoButton('import-folder', 'Import folder', 'folder')}${photoButton('import-photos', 'Import', 'add', 'photo-control-soft')}
      </div>
      ${batch ? `<p class="batch-count" role="status">0 of ${batch.plan.targets.length} selected</p>
        <div class="button-row">${editorAction('close', 'Cancel')}${editorAction('confirm-batch', 'Fill cells', 'primary', true)}</div>`
        : layer?.kind === 'frame' && !layer.photoId && containingGrid(current.composition, layer)
          ? editorAction('batch-active', 'Batch Fill') : ''}
    </div>`,
  'Photo Library picker', `picker-dialog placement-picker${batch ? ' batch-picker' : ''}`, description ? 'picker-target' : undefined);
  placementPicker = { layerId, importedIds, opener, batch };
  drawPlacementResults('picker');
  modal.querySelector<HTMLElement>(batch ? '#placement-picker-album' : '#placement-picker-query')?.focus();
  void refreshMissing().catch(report);
}

function resizePickerThumbnails(input: HTMLInputElement) {
  const media = modal.querySelector<HTMLElement>('.picker-media');
  if (!media) return;
  const anchors = Array.from(media.querySelectorAll<HTMLElement>('.picker-grid')).flatMap(grid => {
    const scroll = grid.scrollTop;
    if (!scroll) return [];
    const tile = Array.from(grid.querySelectorAll<HTMLElement>('.placement-tile'))
      .find(item => item.offsetTop + item.offsetHeight > scroll);
    if (!tile) return [];
    return [{ tile, action: tile.querySelector('button')?.dataset.action, inset: tile.offsetTop - scroll }];
  });
  const zoom = input.valueAsNumber;
  const singlePhoto = zoom === singlePhotoZoom;
  const changedMode = singlePhoto !== (placementBrowser.pickerZoom === singlePhotoZoom);
  placementBrowser.pickerZoom = zoom;
  media.style.setProperty('--picker-thumbnail-scale', String(zoom / 100));
  media.classList.toggle('single-photo', singlePhoto);
  input.setAttribute('aria-valuetext', singlePhoto ? 'One at a time' : `${zoom}%`);
  if (changedMode) drawPlacementResults('picker', true);
  for (const { tile, action, inset } of anchors) {
    const current = tile.isConnected ? tile : action && media.querySelector(
      `[data-action="${CSS.escape(action)}"]`)?.closest<HTMLElement>('.placement-tile');
    if (!current) continue;
    const grid = current.closest<HTMLElement>('.picker-grid')!;
    grid.scrollTop = singlePhoto ? current.offsetTop : current.offsetTop - inset;
  }
  rememberPickerScroll();
}

function drawBatchSelection(batch: BatchFill) {
  const capacity = batch.plan.targets.length;
  modal.querySelector('.batch-count')!.textContent = `${batch.selected.length} of ${capacity} selected`;
  modal.querySelector<HTMLButtonElement>('[data-action="confirm-batch"]')!.disabled = !batch.selected.length;
  for (const card of modal.querySelectorAll<HTMLButtonElement>('[data-batch-photo]')) {
    const order = batch.selected.indexOf(card.dataset.batchPhoto!) + 1;
    card.setAttribute('aria-pressed', String(order > 0));
    card.disabled = !order && batch.selected.length === capacity;
    const badge = card.querySelector<HTMLElement>('.batch-order')!;
    badge.hidden = !order;
    badge.textContent = order ? String(order) : '';
  }
  modal.querySelectorAll<HTMLElement>('.batch-assignment').forEach((assignment, index) => {
    const name = photoIndex.get(batch.selected[index])?.name ?? '';
    assignment.textContent = name;
    assignment.title = name;
  });
}

async function confirmBatch() {
  const current = project();
  const picker = placementPicker;
  const batch = picker?.batch;
  if (!current || !picker || !batch?.selected.length) return;
  const selected = batch.selected;
  await refreshMissing();
  if (!modal.open || placementPicker !== picker || project() !== current || batch.selected !== selected) return;
  const active = findLayer(current.composition, picker.layerId);
  const next = active?.kind === 'frame' ? batchFillPlan(current.composition, active) : undefined;
  if (!next) {
    modal.querySelector('.batch-notice')!.textContent = 'The starting cell is no longer available. Close Batch Fill and choose an empty cell.';
    modal.querySelector<HTMLButtonElement>('[data-action="confirm-batch"]')!.disabled = true;
    modal.querySelector<HTMLButtonElement>('[data-action="close"]')?.focus();
    return;
  }
  if (!sameBatchDestinations(batch.plan, next)) {
    const available = reconcileBatchSelection(batch, photoIndex, missing, next.targets.length);
    const reduced = available.length < batch.selected.length;
    batch.plan = next;
    batch.selected = available;
    const destinations = modal.querySelector<HTMLElement>('.batch-destinations')!;
    destinations.outerHTML = batchDestinations(next);
    drawBatchSelection(batch);
    modal.querySelector('.batch-notice')!.textContent = reduced
      ? 'Destinations changed and some selections no longer fit. Review the updated selection.'
      : 'Destinations changed. Review the updated cells before confirming.';
    modal.querySelector<HTMLElement>('.batch-destinations')?.focus();
    return;
  }
  selected.forEach((id, index) => assignPhoto(next.targets[index].frame, id));
  updateInspector();
  editor?.select(activeLayer);
  loadEditorImages();
  drawHeader();
  persist(true);
  rememberPickerScroll();
  modal.close();
}

function openFormat(composition: Composition) {
  const host = workspace.querySelector<HTMLElement>('#canvas-host')!;
  const panel = workspace.querySelector<HTMLFormElement>('#format-panel')!;
  host.querySelector<HTMLTextAreaElement>('.canvas-caption')?.blur();
  formatDraft = {
    slide: activeSlide,
    offset: fitEntire ? undefined : host.scrollLeft / Number(host.dataset.slideWidth),
    overview: fitEntire,
    cuts: true,
  };
  panel.innerHTML = `
    <h2>Slide format</h2>
    <span id="format-preview-label" class="sr-only">Slide format draft</span>
    <div class="format-options" role="radiogroup" aria-label="Aspect ratio">
      ${projectRatios.map(ratio => {
        const [width, height] = ratio.split(':').map(Number);
        const scale = 24 / Math.max(width, height);
        return `<label class="format-option">
          <input class="sr-only" type="radio" name="ratio" value="${ratio}" ${ratio === composition.ratio ? 'checked' : ''}>
          <span class="format-sample" aria-hidden="true">${ratio === 'custom' ? icon('settings') :
            `<span class="format-rectangle" style="width:${width * scale}px;height:${height * scale}px"></span>`}</span>
          <span>${ratio === 'custom' ? 'Custom' : ratio}</span>
        </label>`;
      }).join('')}
    </div>
    <div id="custom-format" hidden>
      <label>Width <input type="number" name="width" min="1" aria-describedby="format-error" value="${composition.customRatio?.width ?? 4}"></label>
      <label>Height <input type="number" name="height" min="1" aria-describedby="format-error" value="${composition.customRatio?.height ?? 5}"></label>
      <p class="warning" id="format-error" role="alert"></p>
    </div>
    <div class="format-actions">
      ${editorAction('cancel-format', 'Cancel')}
      <button type="submit" class="photo-control primary" disabled>Apply format</button>
    </div>`;
  syncFormatMode();
  updateFormatPreview();
  panel.querySelector<HTMLInputElement>('input:checked')?.focus({ preventScroll: true });
}

function setFitEntire(enabled: boolean) {
  fitEntire = enabled;
  workspace.querySelector('#canvas-host')?.classList.toggle('fit-entire', enabled);
  workspace.querySelector('[data-action="fit"]')?.setAttribute('aria-pressed', String(enabled));
}

function syncFormatMode() {
  const open = Boolean(formatDraft);
  workspace.querySelector<HTMLElement>('#format-panel')!.hidden = !open;
  workspace.querySelector('.project-format')!.setAttribute('aria-expanded', String(open));
  for (const id of ['editor-tray', 'inspector']) {
    workspace.querySelector(`#${id}`)!.toggleAttribute('inert', open);
  }
  workspace.querySelector('[data-action="cuts"]')!.setAttribute('aria-pressed', String(formatDraft?.cuts ?? showCuts));
  updateSelectionContext();
  updateHistoryButtons();
}

function updateFormatPreview() {
  const current = project()?.composition;
  const panel = workspace.querySelector<HTMLFormElement>('#format-panel');
  if (!formatDraft || !current || !panel) return;
  const values = new FormData(panel);
  const ratio = projectRatios.find(candidate => candidate === values.get('ratio'));
  if (!ratio) return;
  const custom = ratio === 'custom';
  const width = Number(values.get('width'));
  const height = Number(values.get('height'));
  const valid = !custom || validCustomRatio(width, height);
  const changed = ratio !== current.ratio || (custom && (width !== current.customRatio?.width || height !== current.customRatio?.height));
  const selection = { ratio, customRatio: custom ? { width, height } : current.customRatio };
  const format = valid && changed
    ? { ...selection, pageHeight: formatPageHeight(current, selection) }
    : undefined;
  const previous = formatDraft.format;
  formatDraft.format = format;
  panel.querySelector<HTMLElement>('#custom-format')!.hidden = !custom;
  const error = panel.querySelector('#format-error')!;
  const message = valid ? '' : 'Use positive whole numbers. Height must be 10% to 400% of width.';
  if (error.textContent !== message) error.textContent = message;
  panel.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled = !format;
  if (JSON.stringify(previous) !== JSON.stringify(format) || !workspace.querySelector('.canvas-host.format-preview')) buildEditor();
}

function finishFormat(apply: boolean, restoreFocus = true) {
  const draft = formatDraft;
  const current = project();
  if (!draft || !current || (apply && !draft.format)) return;
  if (apply) {
    Object.assign(current.composition, draft.format);
    current.editorSlide = activeSlide;
  } else {
    activeSlide = draft.slide;
    setFitEntire(draft.overview);
  }
  formatDraft = undefined;
  syncFormatMode();
  buildEditor();
  const host = workspace.querySelector<HTMLElement>('#canvas-host')!;
  if (!apply && !fitEntire && draft.offset !== undefined) {
    host.scrollLeft = draft.offset * Number(host.dataset.slideWidth);
  }
  if (apply) {
    persist(true);
    drawHeader();
  }
  if (restoreFocus) workspace.querySelector<HTMLButtonElement>('.project-format')?.focus({ preventScroll: true });
}

function showPreview(template?: Template, opener = 'preview') {
  const sample = template && example(template);
  const composition = sample?.composition ?? project()?.composition;
  if (!composition) return;
  previewReturnFocus = workspace.querySelector<HTMLButtonElement>(`[data-action="${CSS.escape(opener)}"]`) ?? undefined;
  const title = template?.name ?? 'Carousel preview';
  const templateAction = view === 'change-template' ? 'confirm-template' : 'create-from';
  openModal(`${modalHeading(title, template ? templateMetadata(template) : '')}
    <div id="swipe" class="swipe" role="region" tabindex="0" aria-label="Swipe through slides" aria-keyshortcuts="ArrowLeft ArrowRight"></div>
    <div class="modal-actions preview-actions">${editorButton('preview-prev', 'Previous', 'back')}<span id="preview-counter" aria-live="polite"></span>${editorButton('preview-next', 'Next', 'forward')}
    ${template ? button(`${templateAction}:${template.id}`, 'Use this template', 'primary') : ''}</div>`,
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

function showStoriesPreview(composition: Composition) {
  if (composition.ratio !== '9:16' || exporting || modal.open) return;
  const snapshot = storiesComposition = structuredClone(composition);
  const count = snapshot.count;
  const hasClips = mediaFrames(snapshot).some(frame => {
    const source = frame.photoId && photoIndex.get(frame.photoId);
    return source && isClip(source) && !missing.has(source.id);
  });
  const summary = `${count} ${count === 1 ? 'MP4' : 'MP4s'} · 1080 × 1920 · 4 s each`;
  previewReturnFocus = workspace.querySelector<HTMLButtonElement>('[data-action="export-options"]') ?? undefined;
  const title = 'Export for Stories';
  openModal(`${modalHeading(title, summary)}
    <div class="stories-stage">
      <canvas width="540" height="960" aria-label="Story composition"></canvas>
      <p class="stories-status" role="status" hidden></p>
    </div>
    <div class="stories-transport" role="group" aria-label="Story playback">
      ${editorButton('story-previous', 'Previous story', 'back', { compact: true })}
      ${editorButton('story-playback', 'Play', 'play')}
      ${editorButton('story-next', 'Next story', 'forward', { compact: true })}
      <span class="stories-counter" aria-live="polite"></span>
    </div>
    <div class="modal-actions stories-actions">
      ${hasClips ? '<p>Uses the first frame of placed videos.</p>' : ''}
      ${photoButton('story-export', 'Choose folder…', 'folder', 'primary', true)}
    </div>`, title, 'stories-dialog');
  const canvas = modal.querySelector('canvas')!;
  const previous = modal.querySelector<HTMLButtonElement>('[data-action="story-previous"]')!;
  const playbackButton = modal.querySelector<HTMLButtonElement>('[data-action="story-playback"]')!;
  const next = modal.querySelector<HTMLButtonElement>('[data-action="story-next"]')!;
  const exportButton = modal.querySelector<HTMLButtonElement>('[data-action="story-export"]')!;
  const counter = modal.querySelector('.stories-counter')!;
  const status = modal.querySelector<HTMLElement>('.stories-status')!;
  modal.querySelector<HTMLButtonElement>('[data-action="close"]')?.focus({ preventScroll: true });
  const production = slideProduction(snapshot, { photos: photoIndex, missing, refreshMissing });
  let readyToExport = false;
  storiesPreview = storyPreview(canvas, count, slide => production.previewStill(slide, canvas),
    ({ index, playing, loading, error }) => {
      const position = `${index + 1} / ${count}`;
      if (counter.textContent !== position) counter.textContent = position;
      previous.disabled = index === 0;
      next.disabled = index === count - 1;
      playbackButton.disabled = Boolean(error) || (!readyToExport && loading);
      playbackButton.querySelector('span')!.textContent = playing ? 'Pause' : 'Play';
      playbackButton.querySelector('svg')!.innerHTML = playing ? '<path d="M9 5v14m6-14v14"/>' : icons.play;
      if (!loading && !error) readyToExport = true;
      exportButton.disabled = exporting || loading || !readyToExport || Boolean(error);
      status.hidden = !error && !(loading && !readyToExport);
      if (!status.hidden) status.textContent = error ? `Could not load the story. ${errorText(error)}` : 'Loading preview…';
      if ((previous.disabled && document.activeElement === previous) || (next.disabled && document.activeElement === next)) {
        playbackButton.focus({ preventScroll: true });
      }
    });
  canvas.addEventListener('click', event => {
    const bounds = canvas.getBoundingClientRect();
    storiesPreview?.step(event.clientX < bounds.left + bounds.width / 2 ? -1 : 1);
  });
}

function placePhoto(id: string, layer = selectedLayer()) {
  const current = project();
  if (!current || !photoIndex.has(id) || missing.has(id)) return;
  if (layer?.kind !== 'frame') {
    announce('Select a frame before placing a photo.');
    return;
  }
  finishMediaAdjustment(false);
  const existingImage = layer.photoId === id;
  if (!existingImage) assignPhoto(layer, id);
  activeLayer = layer.id;
  updateInspector();
  editor?.select(activeLayer);
  loadEditorImages();
  drawHeader();
  persist(true);
  if (modal.open) {
    rememberPickerScroll();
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
      ${count ? '<button type="button" data-action="review-import-photos" hidden>Review photos</button>' : ''}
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
  const { candidates, selected: checked } = importReview!;
  const count = checked.size;
  const { album, newName } = importDestination();
  const valid = newName !== '';
  modal.querySelector('#import-count')!.textContent = `${count.toLocaleString()} selected`;
  const selected = modal.querySelector<HTMLButtonElement>('[data-action="register-import:selected"]')!;
  const all = modal.querySelector<HTMLButtonElement>('[data-action="register-import:all"]')!;
  selected.disabled = !count || !valid;
  all.disabled = !valid;
  selected.classList.toggle('primary', !!count);
  all.classList.toggle('primary', !count);
  const reviewPhotos = modal.querySelector<HTMLButtonElement>('[data-action="review-import-photos"]')!;
  reviewPhotos.hidden = (!album && newName === undefined) ||
    !candidates.some((photo) => (!count || checked.has(photo)) && !isClip(photo));
  reviewPhotos.disabled = !valid;
}

async function importPaths(paths: string[]) {
  if (!paths.length || importReview || !ready) return;
  const opener = document.activeElement;
  const picker = modal.open ? placementPicker : undefined;
  const current = project();
  const action = opener instanceof HTMLButtonElement && modal.contains(opener) ? opener.dataset.action : undefined;
  const onClose = picker && ((entries?: Photo[]) => {
    if (view !== 'editor' || project() !== current) return;
    openPicker(picker.layerId, entries?.map(({ id }) => id) ?? picker.importedIds, picker.opener, picker.batch);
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

function reviewImportPhotos() {
  const review = importReview;
  if (!review) return;
  const destination = importDestination();
  const name = destination.album?.name ?? destination.newName;
  if (!name) return;
  const candidates = review.selected.size ? review.candidates.filter((photo) => review.selected.has(photo)) : review.candidates;
  const photos = candidates.filter((photo) => !isClip(photo));
  if (!photos.length) return;
  let shortlisted: readonly string[] = [];
  openPhotoReview(`Review photos for ${name}`, {
    photos,
    shortlisted: [],
    isUnavailable: () => false,
    onChange: (state) => { shortlisted = state.shortlisted; },
  }, undefined, {
    instructions: candidates.length > photos.length
      ? 'The full batch goes to the Library. Your Shortlist choices and the videos join the album.'
      : 'The full batch goes to the Library. Your Shortlist choices join the album.',
    actions: `<div class="modal-actions import-photo-actions">
      ${button('close', 'Cancel', 'photo-control')}
      <button type="button" class="photo-control primary" data-action="finish-photo-import"
        aria-keyshortcuts="Meta+Enter Control+Enter" title="Command or Ctrl + Enter">${icon('check')} Finish import</button>
    </div>`,
  });
  review.finishPhotoSelection = () => finishImport(review, candidates, destination, new Set(shortlisted));
}

function importWithoutPhotoSelection(scope: string) {
  const review = importReview;
  if (!review || !modal.open) return;
  const candidates = scope === 'all' ? review.candidates : review.candidates.filter((photo) => review.selected.has(photo));
  finishImport(review, candidates, importDestination());
}

function finishImport(
  review: ImportReview,
  candidates: Photo[],
  { album: destination, newName }: ReturnType<typeof importDestination>,
  shortlisted?: ReadonlySet<string>,
) {
  if (!modal.open || importReview !== review || !candidates.length || newName === '') return;
  const { album, added, memberships, reused, albumEntries, placementEntries, changed } =
    commitPhotoImport(library, candidates, { album: destination, newName }, shortlisted);
  for (const photo of added) photoIndex.set(photo.id, photo);
  if (changed) persist();
  review.placementEntries = placementEntries;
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
  const libraryResult = added.length
    ? `Imported ${added.length} ${added.length === 1 ? 'photo' : 'photos'}.${reused ? ` ${reused} already in the Library.` : ''}`
    : `${reused === 1 ? 'This original is' : 'These originals are'} already in the Library.`;
  const albumResult = album && albumEntries ? memberships
    ? ` Added ${memberships} to ${album.name}.`
    : ` ${albumEntries} already in ${album.name}.` : '';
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

async function exportProject(stories?: Composition) {
  const current = project();
  if (!current || exporting) return;
  const composition = stories ?? structuredClone(current.composition);
  const previewOpener = stories ? previewReturnFocus : undefined;
  exporting = true;
  drawHeader();
  storiesPreview?.pause();
  try {
    const folder = await files.pickFolder();
    if (typeof folder !== 'string') return;
    if (stories && modal.classList.contains('stories-dialog')) modal.close();
    const item = stories ? 'story' : 'slide';
    const production = slideProduction(composition, { photos: photoIndex, missing, refreshMissing });
    const slides = await production.encode(stories ? 'stories' : 'carousel', index => {
      announce(`Rendering ${item} ${index + 1} of ${composition.count}…`);
    });
    await files.export(folder, slides);
    const label = slides.length === 1 ? item : stories ? 'stories' : 'slides';
    announce(`Exported ${slides.length} ${label} to ${folder}`, { folder });
  } catch (error) {
    if (stories && modal.classList.contains('stories-dialog')) modal.close();
    announce(`Could not export. ${errorText(error)}`, { warning: true });
  } finally {
    exporting = false;
    drawHeader();
    if (storiesPreview) storiesPreview.pause();
    else if (!modal.open && document.activeElement === document.body) previewOpener?.focus({ preventScroll: true });
  }
}

const blank = (square: boolean): Template => ({
  id: square ? 'blank-square' : 'blank-portrait', name: 'Blank',
  ratio: square ? '1:1' : '4:5', count: 1, layers: [], background: { color: '#efebe1' },
});
const catalog = () => [...templates, ...library.customTemplates ?? [], blank(false), blank(true)];

function activate(item: Project, destination: View, keepPanels = false) {
  restoreAdjustmentPanels();
  if (!keepPanels) {
    fitEntire = false;
    showCuts = false;
    showPhotos = false;
    inspectorMode = undefined;
    lastEditorPanel = 'photos';
  }
  library.active = item.id;
  placementBrowser = placementBrowsers.get(item.id) ?? {
    ...defaultPhotoBrowseOptions, albumId: '', albumView: 'full', trayScroll: 0, pickerScroll: 0, pickerZoom: 100,
  };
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

function setCollectionSelection(enabled: boolean) {
  collectionSelection = enabled ? new Set() : undefined;
  if (view === 'library') drawLibrary();
  else drawProjects();
  const action = enabled ? 'select-all-items' : 'start-item-selection';
  (workspace.querySelector<HTMLElement>(`[data-action="${action}"]:not(:disabled)`) ??
    workspace.querySelector<HTMLElement>('[data-action="finish-item-selection"]') ?? workspace).focus();
}

async function copyLibraryPhotos(selectedOnly: boolean) {
  if (view !== 'library' || copyingPhotos) return;
  const album = currentAlbum();
  const inShortlist = album && libraryPhotoOptions().albumView === 'shortlist';
  const originals = selectedOnly ? selectedLibraryPhotos() : inShortlist ? shortlistPhotos(album) : [];
  if (!originals.length) return;
  const folderName = album ? `${album.name} - ${inShortlist ? 'Shortlist' : 'Photos'}` : 'Selected Photos';

  const opener = document.activeElement;
  copyingPhotos = true;
  refreshPhotoCopyButtons();
  try {
    const destination = await files.pickFolder();
    if (typeof destination !== 'string') return;
    announce(`Copying ${selectionLabel(originals.length)}…`);
    const { folder, copied, skipped } = await files.copyPhotos(destination, folderName, originals);
    const unavailable = skipped ? ` ${skipped} unavailable ${skipped === 1 ? 'original was' : 'originals were'} skipped.` : '';
    if (!folder) {
      announce(`No photos copied.${unavailable}`, { warning: true });
      return;
    }
    const message = `Copied ${copied} ${copied === 1 ? 'photo' : 'photos'} to ${folder}.${unavailable}`;
    announce(message, { warning: !!skipped, folder });
    try {
      await files.revealExportFolder(folder);
    } catch {
      announce(`${message} Could not open the folder.`, { warning: true, folder });
    }
  } catch (error) {
    announce(`Could not copy photos. ${errorText(error)}`, { warning: true });
  } finally {
    copyingPhotos = false;
    refreshPhotoCopyButtons();
    if (opener instanceof HTMLElement && document.activeElement === document.body) opener.focus({ preventScroll: true });
  }
}

function confirmCollectionDeletion(ids: Set<string>) {
  if (!ids.size || (view !== 'library' && view !== 'projects')) return;
  const items = view === 'library' ? library.photos : library.projects;
  const item = ids.size === 1 ? items.find(({ id }) => ids.has(id)) : undefined;
  const label = selectionLabel(ids.size);
  const title = item ? `Delete “${item.name}”?` : `Delete ${label}?`;
  const message = view === 'library'
    ? 'This removes the selected media from the Library, albums, favorites, and any project frames that use it. Original files stay on disk.'
    : `This permanently deletes ${ids.size === 1 ? 'this saved carousel' : 'these saved carousels'} from Ritagli. Library media stays available.`;
  deletion = { view, ids: new Set(ids), label };
  openModal(`<div class="modal-heading"><div><h2>${escape(title)}</h2><p id="delete-description">${escape(message)}</p></div></div>
    <div class="modal-actions">
      <button type="button" data-action="close" autofocus>Cancel</button>
      ${button('confirm-delete-items', view === 'library' ? 'Delete from Library' : ids.size === 1 ? 'Delete project' : 'Delete projects', 'destructive')}
    </div>`, title, 'collection-delete-dialog', 'delete-description');
}

async function deleteCollectionItems() {
  if (!deletion || deletion.view !== view || !modal.open || !modal.matches('.collection-delete-dialog')) return;
  const { ids, label } = deletion;
  deletion = undefined;
  modal.close();
  collectionSelection = undefined;

  if (view === 'library') {
    removeLibraryPhotos(library, ids);
    for (const history of histories.values()) {
      for (const entry of [...history.past, history.present, ...history.future]) removePhotoReferences(entry, ids);
    }
    for (const id of ids) {
      missing.delete(id);
      removeMedia(id);
    }
    updateIndex();
    drawLibrary();
    void refreshMissing().catch(report);
  } else {
    library.projects = library.projects.filter(item => !ids.has(item.id));
    if (library.active && ids.has(library.active)) delete library.active;
    for (const id of ids) {
      histories.delete(id);
      placementBrowsers.delete(id);
    }
    drawProjects();
  }

  (workspace.querySelector<HTMLElement>('[data-action="start-item-selection"]:not(:disabled)') ?? workspace).focus();
  await persist();
  if (!dirty) announce(`Deleted ${label}.`);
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
  if (command === 'dismiss-notice') {
    if (document.activeElement?.matches('.notice-dismiss')) workspace.focus({ preventScroll: true });
    announce('');
    return;
  }
  if (formatDraft && !['format', 'cancel-format', 'prev-slide', 'next-slide', 'fit', 'cuts', 'panel'].includes(command)) {
    finishFormat(false, false);
  }
  if (['add-frame', 'add-text', 'insert-sticker', 'insert-grid', 'remove-layer', 'add-slide', 'remove-slide'].includes(command)) {
    finishMediaAdjustment(false);
  }
  switch (command) {
    case 'example': {
      const template = featuredTemplates.find(item => item.id === arg);
      if (template) showPreview(template, action);
      break;
    }
    case 'preview-template': {
      const template = templates.find(item => item.id === arg);
      if ((view === 'templates' || view === 'change-template') && template) showPreview(template, action);
      break;
    }
    case 'view': show(arg as View); break;
    case 'filter':
      if (filter !== arg) collectionSelection?.clear();
      filter = arg;
      drawLibrary();
      workspace.querySelector('.library-scroll')!.scrollTop = 0;
      break;
    case 'album-view':
      if (view !== 'library' || !currentAlbum() || (arg !== 'full' && arg !== 'shortlist')) break;
      if (libraryPhotoOptions().albumView === arg) break;
      libraryPhotoOptions().albumView = arg;
      collectionSelection = undefined;
      drawLibrary();
      workspace.querySelector('.library-scroll')!.scrollTop = 0;
      workspace.querySelector<HTMLElement>(`[data-action="album-view:${arg}"]`)?.focus({ preventScroll: true });
      break;
    case 'copy-shortlist':
    case 'copy-selected-photos':
      await copyLibraryPhotos(command === 'copy-selected-photos');
      break;
    case 'start-item-selection':
    case 'finish-item-selection':
      if (view === 'library' || view === 'projects') setCollectionSelection(command === 'start-item-selection');
      break;
    case 'select-item':
    case 'select-all-items': {
      if (!collectionSelection || (view !== 'library' && view !== 'projects')) break;
      const controls = workspace.querySelectorAll<HTMLButtonElement>('[data-select-item]');
      if (command === 'select-item') {
        const control = workspace.querySelector<HTMLButtonElement>(`[data-action="${CSS.escape(action)}"]`);
        if (!control) break;
        if (!collectionSelection.delete(arg)) collectionSelection.add(arg);
        control.setAttribute('aria-pressed', String(collectionSelection.has(arg)));
      } else {
        const allSelected = collectionSelection.size === controls.length;
        collectionSelection.clear();
        for (const control of controls) {
          if (!allSelected) collectionSelection.add(control.dataset.action!.slice('select-item:'.length));
          control.setAttribute('aria-pressed', String(!allSelected));
        }
      }
      updateSelectionBar(controls.length);
      break;
    }
    case 'delete-item': confirmCollectionDeletion(new Set([arg])); break;
    case 'delete-selected-items':
      if (collectionSelection) confirmCollectionDeletion(collectionSelection);
      break;
    case 'confirm-delete-items': await deleteCollectionItems(); break;
    case 'close':
      rememberPickerScroll();
      modal.close();
      break;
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
    case 'review-album': reviewAlbum(); break;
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
      swiping?.dispose();
      swiping = undefined;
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
      workspace.querySelector<HTMLElement>('#canvas-host')?.focus({ preventScroll: true });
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
    case 'register-import': importWithoutPhotoSelection(arg); break;
    case 'review-import-photos': reviewImportPhotos(); break;
    case 'finish-photo-import': importReview?.finishPhotoSelection?.(); break;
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
      if (mediaAdjustment) break;
      const expanded = workspace.querySelector(`[data-action="panel:${arg}"]`)?.getAttribute('aria-expanded') === 'true';
      if (arg === 'photos') {
        showPhotos = !expanded;
        if (showPhotos) {
          lastEditorPanel = 'photos';
          void refreshMissing().catch(report);
        }
      } else if (arg === 'layers' || arg === 'fill' || arg === 'properties') {
        inspectorMode = expanded ? undefined : arg;
        if (inspectorMode) lastEditorPanel = 'inspector';
      }
      syncEditorPanels();
      break;
    }
    case 'selection-more':
      setSelectionMenu(Boolean(workspace.querySelector<HTMLElement>('#selection-menu')?.hidden));
      break;
    case 'open-properties': {
      inspectorMode = 'properties';
      lastEditorPanel = 'inspector';
      syncEditorPanels();
      const control = arg ? `#${CSS.escape(arg)}` : '[data-action="close-inspector"]';
      workspace.querySelector<HTMLElement>(`#inspector ${control}`)?.focus({ preventScroll: true });
      break;
    }
    case 'close-photos':
    case 'close-inspector': {
      if (mediaAdjustment) break;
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
      setFitEntire(!fitEntire);
      buildEditor();
      break;
    case 'cuts': {
      const visible = !(formatDraft?.cuts ?? showCuts);
      if (formatDraft) formatDraft.cuts = visible;
      else showCuts = visible;
      workspace.querySelector('#canvas-host')?.classList.toggle('show-cuts', visible);
      workspace.querySelector('[data-action="cuts"]')?.setAttribute('aria-pressed', String(visible));
      break;
    }
    case 'deselect':
      selectEditorLayer();
      mediaAdjustment = undefined;
      updateInspector();
      buildEditor();
      break;
    case 'add': setAddMenu(workspace.querySelector('#add-menu')!.hasAttribute('hidden'), true); break;
    case 'media': openPicker(); break;
    case 'insert-photo':
      if (current && photoIndex.has(arg) && !missing.has(arg)) {
        placePhoto(arg, addLayer(current.composition, activeSlide, 'frame'));
        focusInsertedLayer();
      }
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
      else {
        openModal(`${modalHeading('Stickers')}${paperStickerChoices()}`, 'Stickers', 'picker-dialog');
        paintPaperStickerChoices();
      }
      break;
    case 'frame-picker':
      if (hasArtwork('frame')) showAssetPicker('frame');
      else openModal(`${modalHeading('Frames')}${photoButton('add-frame', 'Add plain frame', 'frame', 'photo-control-soft')}${cameraFrameChoices()}`, 'Frames', 'picker-dialog');
      break;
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
      inspectorMode = 'properties';
      lastEditorPanel = 'inspector';
      syncEditorPanels();
      workspace.querySelector<HTMLButtonElement>('.asset-slots button')?.focus();
      break;
    case 'rotate-layer':
      if (layer && current?.composition.layers.includes(layer)) {
        layer.rotation = ((layer.rotation ?? 0) + Math.PI / 12) % (Math.PI * 2);
        editor?.redraw();
        positionSelectionActions();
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
        const tape = { id: crypto.randomUUID(), kind: 'paper-tape' as const, style: arg as keyof typeof stickerStyles,
          x: activeSlide * compositionSlideWidth(current.composition) + 55, y: 80, ...insertedStickerSize };
        current.composition.layers.push(tape);
        activeLayer = tape.id;
        updateInspector();
        buildEditor();
        focusInsertedLayer();
        persist(true);
      }
      break;
    case 'grid':
      showGridPicker();
      break;
    case 'insert-grid':
    case 'grid-layout':
      if (current && gridPresets.some(([id]) => id === arg)) {
        const grid = command === 'grid-layout' && layer?.kind === 'grid' ? layer : {
          id: crypto.randomUUID(), kind: 'grid' as const, layout: arg, dividers: {}, cells: [],
          x: activeSlide * compositionSlideWidth(current.composition) + 48, y: 72, ...insertedGridSize,
        };
        if (layer !== grid) current.composition.layers.push(grid);
        if (grid.layout !== arg) grid.dividers = {};
        grid.layout = arg;
        gridFrames(grid);
        activeLayer = grid.id;
        modal.close();
        updateInspector();
        buildEditor();
        loadEditorImages();
        if (command === 'insert-grid') focusInsertedLayer();
        persist(true);
      }
      break;
    case 'pick-active': if (layer) openPicker(layer.id); break;
    case 'batch-active': {
      if (current && layer?.kind === 'frame') {
        const plan = batchFillPlan(current.composition, layer);
        if (plan) openPicker(layer.id, placementPicker?.importedIds, placementPicker?.opener ?? pickerOpener(), { plan, selected: [] });
      }
      break;
    }
    case 'toggle-batch-photo': {
      const batch = placementPicker?.batch;
      const selection = batch && toggleBatchPhoto(batch, arg, photoIndex, missing);
      if (batch && selection) {
        batch.selected = selection;
        modal.querySelector('.batch-notice')!.textContent = '';
        drawBatchSelection(batch);
      }
      break;
    }
    case 'confirm-batch': await confirmBatch(); break;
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
      finishMediaAdjustment(false);
      if (formatDraft) finishFormat(false);
      else if (current) openFormat(current.composition);
      break;
    case 'cancel-format': finishFormat(false); break;
    case 'preview':
      await refreshMissing();
      if (view === 'editor' && project() === current && !modal.open) showPreview();
      break;
    case 'preview-prev': swiping?.step(-1); break;
    case 'preview-next': swiping?.step(1); break;
    case 'export-options':
      setExportOptions(Boolean(workspace.querySelector('#export-options[hidden]')));
      break;
    case 'stories-preview':
      if (current) showStoriesPreview(current.composition);
      break;
    case 'story-previous': storiesPreview?.step(-1); break;
    case 'story-next': storiesPreview?.step(1); break;
    case 'story-playback': storiesPreview?.toggle(); break;
    case 'story-export':
      if (storiesComposition) await exportProject(storiesComposition);
      break;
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
        const composition = current.composition;
        const inserted = addLayer(composition, activeSlide, command === 'add-frame' ? 'frame' : 'text');
        const artwork = inserted.kind === 'frame' ? cameraFrame(arg) : undefined;
        if (inserted.kind === 'frame' && artwork) {
          const width = compositionSlideWidth(composition);
          const height = slideHeight(composition);
          const scale = Math.min(width * 0.76 / artwork.width, height * 0.76 / artwork.height);
          inserted.artworkId = artwork.id;
          inserted.w = artwork.width * scale;
          inserted.h = artwork.height * scale;
          inserted.x = activeSlide * width + (width - inserted.w) / 2;
          inserted.y = (height - inserted.h) / 2;
        }
        activeLayer = inserted.id;
        mediaAdjustment = undefined;
        updateInspector();
        buildEditor();
        if (command === 'add-text') editCanvasText();
        else focusInsertedLayer();
        persist(true);
      }
      break;
    case 'remove-layer':
    case 'remove-photo': {
      if (!layer || !current) break;
      const layers = current.composition.layers;
      const index = layers.indexOf(layer);
      const fromProperties = document.activeElement?.closest('#inspector');
      if (command === 'remove-layer' && index >= 0) {
        layers.splice(index, 1);
        activeLayer = undefined;
      } else if (layer.kind === 'frame' && layer.photoId) {
        delete layer.photoId;
        layer.crop = defaultCrop();
      } else {
        break;
      }
      updateInspector();
      editor?.select(activeLayer);
      loadEditorImages();
      persist(true);
      const choose = activeLayer && workspace.querySelector<HTMLButtonElement>(fromProperties
        ? '#inspector:not([hidden]) .properties-actions [data-action="pick-active"]'
        : '#selection-actions:not([hidden]) > [data-action="pick-active"]');
      (choose || workspace.querySelector<HTMLElement>('#canvas-host'))?.focus({ preventScroll: true });
      break;
    }
    case 'adjust-media': {
      if (mediaAdjustment || layer?.kind !== 'frame' || !layer.photoId || missing.has(layer.photoId)) break;
      const opener = document.activeElement;
      adjustmentReturn = {
        inspector: inspectorMode,
        lastPanel: lastEditorPanel,
        focus: opener?.closest('#selection-actions') ? 'floating' : opener?.closest('#inspector') ? 'properties' : undefined,
      };
      inspectorMode = 'properties';
      lastEditorPanel = 'inspector';
      mediaAdjustment = { id: layer.id, crop: structuredClone(layer.crop), mode: 'reframe' };
      editor?.adjust(mediaAdjustment);
      syncEditorPanels();
      updateHistoryButtons();
      focusAdjustmentAction('apply-adjustment');
      break;
    }
    case 'adjust-mode':
      if (mediaAdjustment && (arg === 'crop' || arg === 'reframe')) {
        mediaAdjustment.mode = arg;
        updateInspector();
        focusAdjustmentAction(action);
        editor?.redraw();
      }
      break;
    case 'crop-ratio':
      if (mediaAdjustment?.mode === 'crop') {
        delete mediaAdjustment.crop.bounds;
        if (arg === 'original') delete mediaAdjustment.crop.ratio;
        else mediaAdjustment.crop.ratio = Number(arg);
        updateInspector();
        focusAdjustmentAction(action);
        editor?.redraw();
      }
      break;
    case 'reset-adjustment':
      if (mediaAdjustment) {
        mediaAdjustment.crop = defaultCrop();
        updateInspector();
        focusAdjustmentAction(action);
        editor?.redraw();
      }
      break;
    case 'apply-adjustment': finishMediaAdjustment(true); break;
    case 'cancel-adjustment': finishMediaAdjustment(false); break;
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
  const exportOptions = workspace.querySelector('#export-options:not([hidden])');
  if (exportOptions && target?.dataset.action !== 'export-options') {
    setExportOptions(false, exportOptions.contains(target));
  }
  for (const menu of workspace.querySelectorAll<HTMLDetailsElement>('.project-menu[open]')) {
    if (target || !menu.contains(event.target as Node)) {
      menu.open = false;
    }
  }
  const addMenu = workspace.querySelector('#add-menu:not([hidden])');
  if (addMenu && target?.dataset.action !== 'add') {
    setAddMenu(false, addMenu.contains(document.activeElement) || addMenu.contains(target));
  }
  const selectionMenu = workspace.querySelector('#selection-menu:not([hidden])');
  const fromSelectionMenu = selectionMenu?.contains(event.target as Node);
  if (selectionMenu && target?.dataset.action !== 'selection-more' && (target || !fromSelectionMenu)) {
    setSelectionMenu(false, Boolean(target && fromSelectionMenu));
  }
  if (target?.dataset.action) {
    const action = target.dataset.action;
    if (action.startsWith('delete-item:') || ['delete-selected-items', 'import-photos', 'import-folder', 'adjust-media', 'selection-more', 'edit-text', 'confirm-batch'].includes(action) ||
        (['pick-active', 'batch-active', 'remove-photo'].includes(action) && !fromSelectionMenu)) {
      target.focus({ preventScroll: true });
    }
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
    finishFormat(true);
  } else if (form.dataset.form.startsWith('new:') && name && (view === 'templates' || view === 'home')) {
    const templateId = form.dataset.form.slice(4);
    const template = catalog().find((item) => item.id === templateId);
    if (!template) return;
    const item = newProject(template, name);
    library.projects.push(item);
    activate(item, 'editor');

  } else if (form.dataset.form === 'album' && name) {
    filter = createAlbum(library, name).id;
    persist();
    modal.close();
    drawLibrary();
  } else if (form.dataset.form === 'album-photos') {
    const album = library.albums.find((item) => item.id === filter);
    if (album) setAlbumPhotos(album, values.getAll('photo').map(String));
    persist();
    modal.close();
    drawLibrary();
  }
});

root.addEventListener('input', (event) => {
  const input = event.target as HTMLInputElement;
  const layer = selectedLayer();
  const value = input.value;
  if (input.form?.id === 'format-panel') {
    updateFormatPreview();
    return;
  }
  if (input.id === 'project-name') {
    input.closest<HTMLElement>('.project-name-field')!.dataset.name = value;
  } else if (input.id === 'import-album-name') {
    updateImportActions();
  } else if (input.id === 'asset-query') {
    drawAssetResults();
  } else if (input.id === 'photo-query') {
    libraryPhotoOptions().query = value;
    workspace.querySelector('.library-scroll')!.scrollTop = 0;
    drawLibraryResults();
  } else if (input.id.startsWith('placement-') && input.type === 'search') {
    changePlacementScope(input);
  } else if (input.id === 'placement-picker-zoom') {
    resizePickerThumbnails(input);
  } else if (input.id === 'thumbnail-size') {
    library.zoom = Number(value);
    workspace.querySelector<HTMLElement>('.photo-grid')?.style.setProperty('--thumb-size', `${value}px`);
  } else if (input.id === 'intensity') {
    const fill = currentFill();
    if (fill) {
      fill.intensity = Number(value);
      const percentage = `${Math.round(fill.intensity * 100)}%`;
      input.setAttribute('aria-valuetext', percentage);
      workspace.querySelector('#intensity-value')!.textContent = percentage;
      paintTextureSample();
      editor?.redraw();
    }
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
      updateCaptionLabel(value);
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
    input.closest<HTMLElement>('.project-name-field')!.dataset.name = current.name;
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
    positionSelectionActions();
  } else if (layer?.kind === 'frame' && input.id === 'paper-edge') {
    if (Object.hasOwn(paperEdgeStyles, value)) {
      layer.paperEdge = value as Frame['paperEdge'];
      if (!layer.borderWidth) {
        layer.borderWidth = 7;
        workspace.querySelector<HTMLInputElement>('#border-width')!.value = String(layer.borderWidth);
      }
    } else {
      delete layer.paperEdge;
    }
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
  if (event.key === 'Escape' && collectionSelection && !modal.open &&
      !(event.target instanceof HTMLInputElement)) {
    event.preventDefault();
    setCollectionSelection(false);
    return;
  }
  if (event.key === 'Escape' && view === 'editor' && !modal.open) {
    const menu = workspace.querySelector<HTMLDetailsElement>('.project-menu[open]');
    if (workspace.querySelector('#add-menu:not([hidden])')) {
      event.preventDefault();
      setAddMenu(false, true);
    } else if (workspace.querySelector('#export-options:not([hidden])')) {
      event.preventDefault();
      setExportOptions(false, true);
    } else if (workspace.querySelector('#selection-menu:not([hidden])')) {
      event.preventDefault();
      setSelectionMenu(false, true);
    } else if (menu) {
      menu.open = false;
      menu.querySelector('summary')?.focus();
    } else if (formatDraft) {
      event.preventDefault();
      finishFormat(false);
    } else if (mediaAdjustment) {
      event.preventDefault();
      finishMediaAdjustment(false);
    } else if (workspace.querySelector('#inspector:not([hidden])')) {
      void act('close-inspector');
    } else if (workspace.querySelector('#editor-tray:not([hidden])')) {
      void act('close-photos');
    } else if (selectedLayer()) {
      void act('deselect');
      workspace.querySelector<HTMLElement>('#canvas-host')?.focus({ preventScroll: true });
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
    if (!mediaAdjustment && !formatDraft && selectedLayer() && (event.key === 'Delete' || event.key === 'Backspace') &&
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
  else if (modal.open && storiesPreview) storiesPreview.step(direction);
  else if (modal.open && modal.classList.contains('photo-dialog')) void act(next ? 'photo-next' : 'photo-prev');
  else if (!modal.open && view === 'editor') editor?.go(activeSlide + direction);
  else return;
  event.preventDefault();
});

modal.addEventListener('cancel', rememberPickerScroll);

modal.addEventListener('close', () => {
  if (modal.open) return;
  const review = importReview;
  const picker = placementPicker;
  deletion = undefined;
  importReview = undefined;
  const closedPhotoReview = photoReview;
  photoReview = undefined;
  closedPhotoReview?.dispose();
  if (libraryVideo) disposeVideo(libraryVideo);
  libraryVideo = undefined;
  placementPicker = undefined;
  disposePickerThumbnails?.();
  swiping?.dispose();
  swiping = undefined;
  storiesPreview?.dispose();
  storiesPreview = undefined;
  storiesComposition = undefined;
  previewReturnFocus?.focus({ preventScroll: true });
  previewReturnFocus = undefined;
  if (review?.onClose) review.onClose(review.placementEntries);
  else if (picker && view === 'editor') {
    const opener = picker.opener ? workspace.querySelector<HTMLButtonElement>(picker.opener) : undefined;
    const fallback = picker.layerId && picker.layerId === activeLayer
      ? workspace.querySelector<HTMLButtonElement>('#inspector:not([hidden]) .properties-actions [data-action="adjust-media"]:not(:disabled)')
      : undefined;
    (opener ?? fallback ?? workspace.querySelector<HTMLElement>('#canvas-host'))?.focus({ preventScroll: true });
  } else if (review?.opener) {
    const action = review.opener.dataset.action;
    const opener = review.opener.isConnected
      ? review.opener
      : action && workspace.querySelector<HTMLElement>(`[data-action="${CSS.escape(action)}"]`);
    if (opener) opener.focus({ preventScroll: true });
  }
  closedPhotoReview?.onClose?.();
});

async function start() {
  try {
    const [saved] = await Promise.all([files.load(), loadPilotCatalog(), loadFrameArtwork()]);
    library = saved ?? emptyLibrary();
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
