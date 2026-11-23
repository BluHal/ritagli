import './style.css';
import {
  applyTemplate, assignPhoto, defaultCrop, emptyLibrary, exportIssues, layerWidth, makeTransfer, newProject,
  palette, projectPhotoIds, readTransfer, restoreComposition, setSlideCount, slideHeight, slideWidth, templates, textureNames,
} from './project';
import type { Fill, Photo, Project, Template } from './project';
import { files, photoImage } from './desktop';
import { jpegSlide } from './render';
import { addLayer, fillStyle, gallery, studio } from './studio';

type View = 'library' | 'projects' | 'templates' | 'editor';
const root = document.querySelector<HTMLElement>('#app')!;
const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const option = (value: string, name: string, active?: string) => `<option value="${escape(value)}" ${value === active ? 'selected' : ''}>${escape(name)}</option>`;
const button = (action: string, label: string, classes = '', disabled = false) =>
  `<button type="button" data-action="${escape(action)}" class="${classes}" ${disabled ? 'disabled' : ''}>${escape(label)}</button>`;

let library = emptyLibrary();
let view: View = 'library';
let filter = 'all';
let activeLayer: string | undefined;
let activeSlide = 0;
let crop = false;
let previewing = false;
let ready = false;
let loading = false;
let exporting = false;
let dirty = false;
let saving: Promise<void> | undefined;
let status = '';
let photoIndex = new Map<string, Photo>();
const missing = new Set<string>();
const images = new Map<string, HTMLImageElement>();
const pendingImages = new Map<string, string>();
let editor: ReturnType<typeof studio> | undefined;
let swiping: ReturnType<typeof studio> | undefined;
let thumbnails: IntersectionObserver | undefined;
let pickerThumbnails: IntersectionObserver | undefined;
let resizeObserver: ResizeObserver | undefined;
let renderLibraryTimer: ReturnType<typeof setTimeout> | undefined;
let missingRevision = 0;

const project = () => library.projects.find((item) => item.id === library.active);
const selectedLayer = () => project()?.composition.layers.find((layer) => layer.id === activeLayer);
const photos = (ids: Iterable<string>) => Array.from(ids, (id) => photoIndex.get(id)).filter((photo): photo is Photo => Boolean(photo));

root.innerHTML = `
  <header class="app-header">
    <button class="brand" data-action="view:library"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>Contact Sheet</button>
    <nav aria-label="Workspace">
      ${button('view:library', 'Library')}${button('view:projects', 'Projects')}${button('view:templates', 'Templates')}${button('view:editor', 'Editor')}
    </nav>
    <div id="header-actions"></div>
  </header>
  <main id="workspace" aria-busy="true"><p class="startup">Opening the library…</p></main>
  <footer class="status-bar"><span id="status" role="status"></span><span id="save-state"></span></footer>
  <dialog id="modal"></dialog>
`;

const workspace = root.querySelector<HTMLElement>('#workspace')!;
const modal = root.querySelector<HTMLDialogElement>('#modal')!;

function announce(message: string) {
  status = message;
  root.querySelector('#status')!.textContent = status;
}

function saveLabel(message: string) {
  root.querySelector('#save-state')!.textContent = message;
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function persist(touch = false) {
  if (!ready) return;
  const current = project();
  if (touch && current) current.updated = Date.now();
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

async function refreshMissing() {
  const revision = ++missingRevision;
  const unavailable = await files.missing(library.photos);
  if (revision !== missingRevision) return;
  const reported = new Set(unavailable);
  const changed = [...missing].some((id) => !reported.has(id)) || unavailable.some((id) => !missing.has(id));
  for (const id of unavailable) images.delete(id);
  missing.clear();
  unavailable.forEach((id) => missing.add(id));
  if (changed) {
    if (view === 'editor') { updateInspector(); editor?.redraw(); loadEditorImages(); }
    else if (view === 'library') drawLibrary();
    drawHeader();
  }
}

function report(error: unknown) {
  announce(errorText(error));
}

function loadEditorImages() {
  const current = project();
  if (!current) return;
  const used = new Set(current.composition.layers.flatMap((layer) => layer.kind === 'frame' && layer.photoId ? [layer.photoId] : []));
  for (const id of images.keys()) if (!used.has(id)) images.delete(id);
  for (const photo of photos(used)) {
    if (missing.has(photo.id) || images.has(photo.id) || pendingImages.get(photo.id) === photo.path) continue;
    pendingImages.set(photo.id, photo.path);
    void photoImage(photo, 1250).then((image) => {
      const stillUsed = project()?.composition.layers.some((layer) => layer.kind === 'frame' && layer.photoId === photo.id);
      if (stillUsed && !missing.has(photo.id) && photoIndex.get(photo.id)?.path === photo.path) {
        images.set(photo.id, image);
        editor?.redraw();
        swiping?.redraw();
      }
    }).catch((error) => { report(error); void refreshMissing().catch(report); }).finally(() => {
      if (pendingImages.get(photo.id) === photo.path) pendingImages.delete(photo.id);
    });
  }
}

function drawHeader() {
  for (const nav of root.querySelectorAll<HTMLButtonElement>('nav button')) {
    const active = nav.dataset.action === `view:${view}`;
    nav.toggleAttribute('aria-current', active);
    nav.disabled = !ready || (nav.dataset.action === 'view:editor' && !project());
  }
  root.querySelector('#header-actions')!.innerHTML = !ready ? '' : view === 'editor' ?
    `${button('preview', 'Preview')}${button('export', exporting ? 'Exporting…' : 'Export JPEGs', 'primary', exporting)}` :
    `${button('new', 'New carousel', 'primary')}`;
}

function show(viewName: View) {
  if (viewName === 'editor' && !project()) return;
  if (modal.open) modal.close();
  editor?.dispose();
  resizeObserver?.disconnect();
  editor = undefined;
  thumbnails?.disconnect();
  view = viewName;
  drawHeader();
  if (view === 'library') drawLibrary();
  if (view === 'projects') drawProjects();
  if (view === 'templates') drawTemplates();
  if (view === 'editor') drawEditor();
}

function mountThumbnails(container: Element, inModal = false) {
  const visible = new Set<Element>();
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const element = entry.target as HTMLElement;
      if (!entry.isIntersecting) {
        visible.delete(element);
        if (element.firstElementChild) element.replaceChildren();
        continue;
      }
      visible.add(element);
      if (element.firstElementChild) continue;
      const photo = photoIndex.get(element.dataset.thumbnail ?? '');
      if (!photo || missing.has(photo.id)) continue;
      void photoImage(photo, 320).then((image) => {
        if (!element.isConnected || !visible.has(element)) return;
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d')?.drawImage(image, 0, 0);
        element.replaceChildren(canvas);
      }).catch(() => { if (element.isConnected) element.textContent = 'Unavailable'; });
    }
  }, { root: null, rootMargin: '80px' });
  for (const element of container.querySelectorAll('[data-thumbnail]')) observer.observe(element);
  if (inModal) {
    pickerThumbnails?.disconnect();
    pickerThumbnails = observer;
  } else {
    thumbnails?.disconnect();
    thumbnails = observer;
  }
}

function thumb(photo: Photo) {
  return `<span class="thumbnail ${missing.has(photo.id) ? 'unavailable' : ''}" data-thumbnail="${escape(photo.id)}" aria-hidden="true">${missing.has(photo.id) ? 'Missing original' : ''}</span>`;
}

function libraryPhotos() {
  const album = library.albums.find((item) => item.id === filter);
  const ids = new Set(filter === 'favorites' ? library.favorites : album?.photos ?? []);
  return library.photos.filter((photo) => filter === 'all' || ids.has(photo.id))
    .sort((a, b) => b.modified - a.modified || a.name.localeCompare(b.name));
}

function drawLibrary() {
  const current = project();
  const selected = new Set(current?.selected);
  const favorites = new Set(library.favorites);
  const shown = libraryPhotos();
  const album = library.albums.find((item) => item.id === filter);
  const title = filter === 'favorites' ? 'Favorites' : album?.name ?? 'All photos';
  const scroll = workspace.querySelector('.library-scroll')?.scrollTop ?? 0;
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
        <div><h1>${escape(title)}</h1><p>${shown.length.toLocaleString()} ${shown.length === 1 ? 'photo' : 'photos'}</p></div>
        <div class="heading-actions">
          ${button('import-folder', 'Import folder', '', loading)}
          ${button('import-photos', 'Import photos', 'light', loading)}
        </div>
      </div>
      ${shown.length ? `<div class="library-tools">
        <label>Thumbnail size <input id="thumbnail-size" type="range" min="110" max="320" value="${library.zoom}"></label>
        ${album ? button('album-photos', 'Edit album photos') : ''}
      </div>
      <div class="photo-grid" style="--thumb-size:${library.zoom}px">${shown.map((photo, index) => `
        <article class="photo-tile">
          <button type="button" class="photo-preview" data-action="photo:${index}" aria-label="Preview ${escape(photo.name)}">
            ${thumb(photo)}
          </button>
          <div class="photo-meta">
            <span title="${escape(photo.name)}">${escape(photo.name)}</span>
            <button type="button" class="icon-button favorite" data-action="favorite:${escape(photo.id)}" aria-label="Favorite ${escape(photo.name)}" aria-pressed="${favorites.has(photo.id)}">${favorites.has(photo.id) ? '★' : '☆'}</button>
            <button type="button" class="icon-button selection" data-action="select:${escape(photo.id)}" aria-label="Select ${escape(photo.name)} for project" aria-pressed="${selected.has(photo.id)}">${selected.has(photo.id) ? '✓' : '+'}</button>
          </div>
        </article>`).join('')}</div>` :
        `<div class="empty-state"><div class="empty-mark" aria-hidden="true"><i></i><i></i><i></i></div>
          <h2>${filter === 'all' ? 'Bring in a shoot' : `No photos in ${escape(title.toLowerCase())}`}</h2>
          ${filter === 'all' ? '<p>Drop JPEGs, PNGs or folders here.</p>' : ''}
          ${filter === 'all' ? button('import-folder', 'Choose a folder', 'primary', loading) : album ? button('album-photos', 'Add photos', 'light') : ''}
        </div>`}
    </section>
    ${current ? `<aside class="selection-dock"><div><strong>${escape(current.name)}</strong><span>${current.selected.length} selected</span></div>${button('view:templates', 'Choose a template')}${button('view:editor', 'Open editor', 'primary')}</aside>` : ''}
  `;
  workspace.querySelector('.library-scroll')!.scrollTop = scroll;
  mountThumbnails(workspace);
}

function drawProjects() {
  const projects = [...library.projects].sort((a, b) => b.updated - a.updated);
  workspace.className = 'page';
  workspace.innerHTML = `
    <div class="page-heading"><div><h1>Projects</h1><p>${projects.length} saved ${projects.length === 1 ? 'carousel' : 'carousels'}</p></div>
    <div class="heading-actions">${button('import-project', 'Open project file')}</div></div>
    <div class="project-grid"></div>
    ${projects.length ? '' : `<div class="empty-state"><h2>Start a carousel</h2>${button('new', 'New carousel', 'primary')}</div>`}
  `;
  const grid = workspace.querySelector('.project-grid')!;
  for (const item of projects) {
    const card = document.createElement('article');
    card.className = 'project-card';
    card.append(gallery({ ...item.composition, count: Math.min(4, item.composition.count) }));
    const details = document.createElement('div');
    details.className = 'card-details';
    details.innerHTML = `<h2>${escape(item.name)}</h2><p>${item.composition.count} slides · ${item.selected.length} selected</p>
      <div class="card-actions">${button(`open:${item.id}`, 'Open', 'light')}${button(`duplicate:${item.id}`, 'Duplicate')}
      ${button(`share:${item.id}`, 'Save project file')}</div>`;
    card.append(details);
    grid.append(card);
  }
}

const slotCount = (template: Template) => template.layers.filter((layer) => layer.kind === 'frame').length;

function drawTemplates() {
  const selected = project()?.selected.length ?? 0;
  const cards = [...templates].sort((a, b) => Number(slotCount(b) >= selected) - Number(slotCount(a) >= selected));
  workspace.className = 'page';
  workspace.innerHTML = `
    <div class="page-heading">
      <div><h1>Templates</h1><p>${selected ? `${selected} selected photos` : 'Choose a layout or start with a blank slide.'}</p></div>
      <div class="heading-actions">${button('apply:blank-portrait', 'Blank 4:5')}${button('apply:blank-square', 'Blank 1:1')}</div>
    </div>
    <div class="template-grid"></div>
  `;
  const grid = workspace.querySelector('.template-grid')!;
  for (const item of cards) {
    const choice = document.createElement('button');
    choice.className = 'template-card';
    choice.dataset.action = `apply:${item.id}`;
    choice.append(gallery({ template: item.id, ratio: item.ratio, count: Math.min(item.count, 4), background: item.background, slides: {}, layers: item.layers }));
    const details = document.createElement('div');
    details.className = 'card-details';
    details.innerHTML = `<h2>${escape(item.name)}</h2><p>${item.ratio} · ${item.count} slides · ${slotCount(item)} photo slots</p>`;
    choice.append(details);
    grid.append(choice);
  }
}

function setActiveSlide(slide: number) {
  activeSlide = slide;
  const current = project();
  if (!current) return;
  if (current.editorSlide !== slide) { current.editorSlide = slide; persist(); }
  const counter = workspace.querySelector<HTMLElement>('#slide-counter');
  if (counter) counter.textContent = `Slide ${slide + 1} of ${current.composition.count}`;
  const previewCount = modal.querySelector<HTMLElement>('#preview-counter');
  if (previewCount) previewCount.textContent = `${slide + 1} / ${current.composition.count}`;
  const slideOption = workspace.querySelector<HTMLOptionElement>('#fill-scope option[value=slide]');
  if (slideOption) slideOption.textContent = `Slide ${slide + 1}`;
  if (workspace.querySelector<HTMLSelectElement>('#fill-scope')?.value === 'slide') paintFillControls();
}

function drawEditor() {
  const current = project();
  if (!current) return;
  workspace.className = 'editor-workspace';
  workspace.innerHTML = `
    <aside class="editor-tray">
      <div class="side-heading"><h2>Project photos</h2><span>${current.selected.length}</span></div>
      ${button('view:library', 'Edit selection')}
      <div class="tray-photos">${photos(current.selected).map((photo) =>
        `<button class="tray-photo" data-tray-photo="${escape(photo.id)}" title="${escape(photo.name)}" type="button"
          data-action="assign-active:${escape(photo.id)}" aria-label="Place ${escape(photo.name)}">${thumb(photo)}</button>`).join('') ||
        '<p class="hint">Select photos in the library to place them here.</p>'}</div>
    </aside>
    <section class="editor-center">
      <div class="editor-heading"><label><span class="sr-only">Project name</span><input id="project-name" value="${escape(current.name)}"></label>
        ${button('view:templates', 'Change template')}${button('restore', 'Restore layout', '', !current.previous)}</div>
      <div class="canvas-host" id="canvas-host" tabindex="0" aria-label="Continuous canvas"></div>
      <div class="editor-controls">
        <div>${button('prev-slide', '‹', 'icon-button')}${button('next-slide', '›', 'icon-button')}<span id="slide-counter"></span></div>
        <div>${button('add-slide', 'Add slide')}${button('remove-slide', 'Remove last', '', current.composition.count <= 1)}</div>
      </div>
    </section>
    <aside class="inspector" id="inspector" aria-label="Inspector"></aside>
  `;
  updateInspector();
  buildEditor();
  mountThumbnails(workspace);
  loadEditorImages();
  const host = workspace.querySelector<HTMLElement>('#canvas-host')!;
  resizeObserver = new ResizeObserver(() => {
    const width = editorWidth(host);
    if (width !== Number(host.dataset.slideWidth)) buildEditor();
  });
  resizeObserver.observe(host);
}

function editorWidth(host: HTMLElement) {
  const isSquare = project()?.composition.ratio === '1:1';
  return Math.max(145, Math.round(Math.min(isSquare ? 500 : 430, host.clientWidth - 52, (host.clientHeight - 105) * (isSquare ? 1 : 0.8))));
}

function buildEditor() {
  const current = project();
  const host = workspace.querySelector<HTMLElement>('#canvas-host');
  if (!current || !host) return;
  editor?.dispose();
  editor = studio(host, {
    composition: current.composition, missing, images, active: activeLayer, slide: activeSlide, size: editorWidth(host), crop,
    select: (layer) => {
      if (activeLayer !== layer?.id && crop) { crop = false; queueMicrotask(buildEditor); }
      activeLayer = layer?.id;
      updateInspector();
      editor?.select(activeLayer);
    },
    pick: openPicker,
    commit: () => persist(true),
    slideChanged: setActiveSlide,
  });
}

let fillScope = 'carousel';

function updateInspector() {
  const panel = workspace.querySelector<HTMLElement>('#inspector');
  const current = project();
  if (!panel || !current) return;
  const layer = selectedLayer();
  if (layer?.kind !== 'frame' && fillScope === 'slot') fillScope = 'carousel';
  const fields = ['x', 'y', 'w', 'h'] as const;
  panel.innerHTML = `
    <section><div class="side-heading"><h2>Layers</h2></div>
      <div class="button-row">${button('add-frame', '+ Frame')}${button('add-text', '+ Caption')}</div>
      <label class="layer-control"><span class="sr-only">Select layer</span><select id="active-layer">
        ${option('', 'Select a layer', activeLayer ?? '')}
        ${current.composition.layers.map((item, index) => option(item.id,
        item.kind === 'text' ? item.text.split('\n')[0] || 'Caption' : `Frame ${index + 1}${item.photoId ? ` · ${photoIndex.get(item.photoId)?.name ?? 'Missing original'}` : ''}`, activeLayer)).join('')}
      </select></label>
      ${layer ? `<div class="button-row">${button('lower', 'Back')}${button('raise', 'Front')}${button('remove-layer', 'Delete', 'warning')}</div>
        <div class="geometry">${fields.map((field, index) => `<label>${['X', 'Y', 'Width', 'Height'][index]}<input type="number" data-geometry="${field}" value="${Math.round(layer[field])}"></label>`).join('')}</div>` : ''}
    </section>
    ${layer?.kind === 'frame' ? `<section><h2>Photo</h2>
      ${layer.photoId && missing.has(layer.photoId) ? '<p class="warning">Missing original</p>' : ''}
      <div class="button-row">${button('pick-active', layer.photoId ? 'Replace photo' : 'Add photo')}${button('remove-photo', 'Clear photo', '', !layer.photoId)}</div>
      ${layer.photoId ? `<div class="button-row">${button('crop', crop ? 'Done cropping' : 'Crop photo', crop ? 'current' : '')}${button('reset-crop', 'Reset')}</div>
        <label class="field-row">Zoom <input id="crop-zoom" type="range" min="1" max="4" step="0.01" value="${layer.crop.zoom}"></label>
        ${crop ? '<p class="hint">Drag the photo inside its frame.</p>' : ''}` : ''}
      <label class="field-row">Border <input id="border-color" type="color" value="${escape(layer.border ?? '#f9f4e8')}"></label>
      <label class="field-row">Border width <input id="border-width" type="range" min="0" max="25" value="${layer.borderWidth ?? 0}"></label>
    </section>` : layer?.kind === 'text' ? `<section><h2>Caption</h2>
      <textarea id="caption" aria-label="Caption text" rows="3">${escape(layer.text)}</textarea>
      <label class="field-row">Text color <input id="text-color" type="color" value="${escape(layer.color)}"></label>
      <label class="field-row">Text size <input id="text-size" type="range" min="8" max="90" value="${layer.size}"></label>
      <label class="field-row">Typeface <select id="text-face">${option('serif', 'Serif', layer.serif ? 'serif' : 'sans')}${option('sans', 'Sans serif', layer.serif ? 'serif' : 'sans')}</select></label>
    </section>` : ''}
    <section><h2>Fill</h2>
      <label><span class="sr-only">Fill target</span><select id="fill-scope">${option('carousel', 'Whole carousel', fillScope)}
        ${option('slide', `Slide ${activeSlide + 1}`, fillScope)}${layer?.kind === 'frame' ? option('slot', 'Selected frame', fillScope) : ''}
      </select></label><div id="fill-controls"></div>
    </section>
    ${missing.size ? button('relink', 'Relink missing photos', 'warning') : ''}
  `;
  paintFillControls();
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
  persist(true);
}

function paintFillControls() {
  const control = workspace.querySelector('#fill-controls');
  if (!control) return;
  const fill = currentFill();
  control.innerHTML = `
    <div class="palette">${palette.map((color) =>
      `<button type="button" data-action="fill:${color}" style="--chip:${color}" aria-label="Color ${color}" aria-pressed="${fill?.color === color}"></button>`).join('')}</div>
    <label class="field-row">Custom color <input id="fill-color" type="color" value="${escape(fillStyle(fill))}"></label>
    <label class="field-row">Texture <select id="texture">${option('', 'None', fill?.texture ?? '')}${Object.entries(textureNames).map(
      ([key, name]) => option(key, name, fill?.texture)).join('')}</select></label>
    ${fill?.texture ? `<label class="field-row">Intensity <input id="intensity" type="range" min="0" max="1" step="0.01" value="${fill.intensity ?? 0.65}"></label>` : ''}
    ${fill && fillScope !== 'carousel' ? button('clear-fill', 'Clear fill') : ''}
  `;
}

function openModal(contents: string, name: string, className = '') {
  modal.className = className;
  modal.setAttribute('aria-label', name);
  modal.innerHTML = contents;
  if (!modal.open) modal.showModal();
}

function modalHeading(title: string, subtitle = '') {
  return `<div class="modal-heading"><div><h2>${escape(title)}</h2>${subtitle ? `<p>${escape(subtitle)}</p>` : ''}</div>
    ${button('close', 'Close')}</div>`;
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

function drawPhotoPreview() {
  const photo = photoIndex.get(previewIds[previewIndex]);
  if (!photo) return;
  openModal(`${modalHeading(photo.name, `${previewIndex + 1} of ${previewIds.length}`)}
    <div id="photo-large" class="photo-large">${missing.has(photo.id) ? 'Original unavailable' : 'Opening photo…'}</div>
    <div class="modal-actions">
      ${button('photo-prev', 'Previous', '', previewIndex === 0)}
      ${button('photo-next', 'Next', '', previewIndex === previewIds.length - 1)}
      ${button(`favorite:${photo.id}`, library.favorites.includes(photo.id) ? 'Remove favorite' : 'Favorite')}
      ${button(`select:${photo.id}`, project()?.selected.includes(photo.id) ? 'Remove from selection' : 'Select for project', 'primary')}
    </div>`, 'Photo preview', 'photo-dialog');
  const container = modal.querySelector('#photo-large')!;
  if (!missing.has(photo.id)) void photoImage(photo, 1600).then((image) => {
    if (!container.isConnected) return;
    image.alt = photo.name;
    container.replaceChildren(image);
  }).catch(() => {
    if (container.isConnected) container.textContent = 'Could not open this photo.';
  });
}

function openPicker(layerId: string) {
  const current = project();
  const layer = current?.composition.layers.find((item) => item.id === layerId);
  if (layer?.kind !== 'frame' || !current) return;
  const selected = photos(current.selected);
  openModal(`${modalHeading(layer.photoId ? 'Replace photo' : 'Add photo', 'Choose from the project selection.')}
    ${selected.length ? `<div class="picker-grid">${selected.map((photo) =>
      `<button type="button" data-action="pick:${escape(photo.id)}" ${missing.has(photo.id) ? 'disabled' : ''}
        aria-label="Use ${escape(photo.name)}">${thumb(photo)}<span>${escape(photo.name)}</span></button>`).join('')}</div>` :
      `<div class="modal-actions">${button('view:library', 'Select photos in the library', 'primary')}</div>`}`, 'Project photo picker');
  mountThumbnails(modal, true);
}

function showPreview() {
  const composition = project()?.composition;
  if (!composition) return;
  previewing = true;
  openModal(`${modalHeading('Carousel preview')}
    <div id="swipe" class="swipe" tabindex="0" aria-label="Swipe through slides"></div>
    <div class="modal-actions preview-actions">${button('preview-prev', 'Previous')}<span id="preview-counter" aria-live="polite"></span>${button('preview-next', 'Next')}</div>`,
  'Carousel preview', 'swipe-dialog');
  const host = modal.querySelector<HTMLElement>('#swipe')!;
  const width = Math.max(180, Math.floor(Math.min(host.clientWidth - 60, (window.innerHeight - 245) * (composition.ratio === '4:5' ? 0.8 : 1), 480)));
  swiping = studio(host, {
    composition, missing, images, slide: activeSlide, size: width, crop: false,
    select: () => {}, pick: () => {}, commit: () => {}, slideChanged: setActiveSlide,
  }, true);
  host.focus({ preventScroll: true });
}

function placePhoto(id: string, layer = selectedLayer()) {
  const current = project();
  if (!current?.selected.includes(id) || missing.has(id)) return;
  if (layer?.kind !== 'frame') {
    announce('Select a frame before placing a photo.');
    return;
  }
  const existingImage = layer.photoId === id;
  if (!existingImage) assignPhoto(layer, id);
  activeLayer = layer.id;
  crop = false;
  updateInspector();
  buildEditor();
  loadEditorImages();
  persist(true);
  if (modal.open) modal.close();
}

async function importPaths(paths: string[]) {
  if (!paths.length || loading || !ready) return;
  loading = true;
  let added = 0;
  const known = new Set(library.photos.map((photo) => photo.path));
  announce('Importing photos…');
  if (view === 'library') drawLibrary();
  try {
    await files.import(paths, (batch) => {
      for (const photo of batch) {
        if (known.has(photo.path) || photoIndex.has(photo.id)) continue;
        known.add(photo.path);
        photoIndex.set(photo.id, photo);
        library.photos.push(photo);
        added++;
      }
      if (view === 'library' && !renderLibraryTimer) {
        renderLibraryTimer = setTimeout(() => {
          renderLibraryTimer = undefined;
          if (view === 'library') drawLibrary();
        }, 90);
      }
    });
  } finally {
    loading = false;
    clearTimeout(renderLibraryTimer);
    renderLibraryTimer = undefined;
    if (view === 'library') drawLibrary();
    if (added) persist();
    announce(added ? `Imported ${added} ${added === 1 ? 'photo' : 'photos'}.` : 'No new JPEG or PNG files found.');
    void refreshMissing().catch(report);
  }
}

async function relink() {
  await refreshMissing();
  const folder = await files.pickFolder();
  if (typeof folder !== 'string') return;
  const result = await files.relink(folder, photos(missing));
  const replacements = new Map(result.photos.map((photo) => [photo.id, photo]));
  library.photos = library.photos.map((photo) => replacements.get(photo.id) ?? photo);
  for (const photo of result.photos) images.delete(photo.id);
  updateIndex();
  await refreshMissing();
  persist();
  announce(`Relinked ${result.photos.length} photos.${result.ambiguous ? ` ${result.ambiguous} had multiple possible matches.` : ''}`);
}

async function exportProject() {
  const current = project();
  if (!current || exporting) return;
  const composition = structuredClone(current.composition);
  exporting = true;
  drawHeader();
  try {
    const refs = new Set(composition.layers.flatMap((layer) => layer.kind === 'frame' && layer.photoId ? [layer.photoId] : []));
    const unavailable = new Set([...await files.missing(photos(refs)), ...[...refs].filter((id) => !photoIndex.has(id))]);
    const issues = exportIssues(composition, unavailable);
    if (issues.missing.length) {
      await refreshMissing();
      openModal(`${modalHeading('Originals needed for export', 'Relink these photos before exporting the carousel.')}
        <ul class="missing-list">${issues.missing.map((id) => `<li>${escape(photoIndex.get(id)?.name ?? id)}</li>`).join('')}</ul>
        <div class="modal-actions">${button('relink', 'Choose replacement folder', 'primary')}</div>`, 'Missing originals');
      return;
    }
    if (issues.empty && !await files.confirmExport(issues.empty)) return;
    const folder = await files.pickFolder();
    if (typeof folder !== 'string') return;

    const originals = new Map<string, HTMLImageElement>();
    const slides: { filename: string; bytes: number[] }[] = [];
    for (let i = 0; i < composition.count; i++) {
      announce(`Rendering slide ${i + 1} of ${composition.count}…`);
      const used = new Set(composition.layers.flatMap((layer) => layer.kind === 'frame' && layer.photoId &&
        layer.x + layerWidth(layer) > i * slideWidth && layer.x < (i + 1) * slideWidth ? [layer.photoId] : []));
      for (const id of originals.keys()) if (!used.has(id)) originals.delete(id);
      for (const photo of photos(used)) {
        if (originals.has(photo.id)) continue;
        try { originals.set(photo.id, await photoImage(photo)); }
        catch (error) { throw new Error(`Could not export ${photo.name}. ${errorText(error)}`); }
      }
      const jpeg = await jpegSlide(composition, i, originals);
      const width = Math.max(2, String(composition.count).length);
      slides.push({ filename: `${String(i + 1).padStart(width, '0')}.jpg`, bytes: Array.from(new Uint8Array(await jpeg.arrayBuffer())) });
    }
    await files.export(folder, slides);
    announce(`Exported ${slides.length} JPEGs.`);
  } finally {
    exporting = false;
    drawHeader();
  }
}

const blank = (square: boolean): Template => ({
  id: square ? 'blank-square' : 'blank-portrait', name: 'Blank',
  ratio: square ? '1:1' : '4:5', count: 1, layers: [], background: { color: '#efebe1' },
});

function activate(item: Project, destination: View) {
  library.active = item.id;
  activeSlide = Math.min(item.composition.count - 1, Math.max(0, item.editorSlide ?? 0));
  activeLayer = undefined;
  crop = false;
  fillScope = 'carousel';
  persist();
  show(destination);
}

function updateChoice(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id];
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
  switch (command) {
    case 'view': show(arg as View); break;
    case 'filter': filter = arg; drawLibrary(); workspace.querySelector('.library-scroll')!.scrollTop = 0; break;
    case 'close': modal.close(); break;
    case 'new': askName('New carousel', 'new', 'Untitled carousel'); break;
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
      const transfer = readTransfer(await files.readProject(path));
      const aliases = new Map<string, string>();
      for (const photo of transfer.photos) {
        const existing = library.photos.find((item) => item.id === photo.id || item.path === photo.path);
        if (existing) aliases.set(photo.id, existing.id);
        else library.photos.push(photo);
      }
      const item = transfer.project;
      item.selected = [...new Set(item.selected.map((id) => aliases.get(id) ?? id))];
      for (const composition of [item.composition, item.previous]) {
        for (const layer of composition?.layers ?? []) {
          if (layer.kind === 'frame' && layer.photoId) layer.photoId = aliases.get(layer.photoId) ?? layer.photoId;
        }
      }
      item.id = crypto.randomUUID();
      item.updated = Date.now();
      library.projects.push(item);
      updateIndex();
      activate(item, 'editor');
      await refreshMissing();
      break;
    }
    case 'apply': {
      const template = templates.find((item) => item.id === arg) ?? blank(arg === 'blank-square');
      const item = current ?? newProject(template);
      if (current) { applyTemplate(item, template); item.editorSlide = 0; }
      else library.projects.push(item);
      item.updated = Date.now();
      activate(item, 'editor');
      break;
    }
    case 'restore':
      if (current) { restoreComposition(current); current.updated = Date.now(); activate(current, 'editor'); }
      break;
    case 'import-photos': {
      const paths = await files.pickPhotos();
      await importPaths(Array.isArray(paths) ? paths : paths ? [paths] : []);
      break;
    }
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
    case 'select': {
      const item = current ?? newProject(templates[0]);
      if (!current) {
        library.projects.push(item);
        library.active = item.id;
      }
      item.selected = updateChoice(item.selected, arg);
      persist(true);
      drawHeader();
      drawLibrary();
      if (modal.classList.contains('photo-dialog') && modal.open) drawPhotoPreview();
      break;
    }
    case 'pick-active': if (layer) openPicker(layer.id); break;
    case 'assign-active':
    case 'pick': placePhoto(arg); break;
    case 'preview': showPreview(); break;
    case 'preview-prev': swiping?.go(activeSlide - 1); break;
    case 'preview-next': swiping?.go(activeSlide + 1); break;
    case 'prev-slide': editor?.go(activeSlide - 1); break;
    case 'next-slide': editor?.go(activeSlide + 1); break;
    case 'export': await exportProject(); break;
    case 'add-slide':
    case 'remove-slide': {
      if (!current) break;
      const count = current.composition.count + (command === 'add-slide' ? 1 : -1);
      setSlideCount(current.composition, count);
      activeSlide = command === 'add-slide' ? count - 1 : Math.min(activeSlide, current.composition.count - 1);
      if (!selectedLayer()) { activeLayer = undefined; crop = false; }
      persist(true);
      show('editor');
      break;
    }
    case 'add-frame':
    case 'add-text':
      if (current) {
        activeLayer = addLayer(current.composition, activeSlide, command === 'add-frame' ? 'frame' : 'text').id;
        crop = false;
        updateInspector();
        buildEditor();
        persist(true);
      }
      break;
    case 'lower':
    case 'raise':
    case 'remove-layer': {
      if (!layer || !current) break;
      const layers = current.composition.layers;
      layers.splice(layers.indexOf(layer), 1);
      if (command === 'lower') layers.unshift(layer);
      if (command === 'raise') layers.push(layer);
      if (command === 'remove-layer') { activeLayer = undefined; crop = false; }
      updateInspector();
      buildEditor();
      loadEditorImages();
      persist(true);
      break;
    }
    case 'crop':
      crop = !crop;
      updateInspector();
      buildEditor();
      break;
    case 'remove-photo':
    case 'reset-crop':
      if (layer?.kind === 'frame') {
        if (command === 'remove-photo') { delete layer.photoId; crop = false; }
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
    case 'clear-fill':
      assignFill();
      paintFillControls();
      break;
  }
}

root.addEventListener('click', (event) => {
  const target = (event.target as Element).closest<HTMLButtonElement>('button[data-action]');
  if (target?.dataset.action) {
    const action = target.dataset.action;
    void act(action).then(() => {
      if (!target.isConnected && !modal.open && /^(favorite|select):/.test(action)) {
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
  if (form.dataset.form === 'new' && name) {
    const item = newProject(templates[0], name);
    library.projects.push(item);
    activate(item, 'library');
    announce('Select photos for your carousel.');
  } else if (form.dataset.form === 'album' && name) {
    const id = crypto.randomUUID();
    library.albums.push({ id, name, photos: [] });
    filter = id;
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
  if (input.id === 'thumbnail-size') {
    library.zoom = Number(value);
    workspace.querySelector<HTMLElement>('.photo-grid')?.style.setProperty('--thumb-size', `${value}px`);
  } else if (input.id === 'intensity') {
    const fill = currentFill();
    if (fill) { fill.intensity = Number(value); editor?.redraw(); }
  } else if (layer?.kind === 'frame') {
    if (input.id === 'crop-zoom') layer.crop.zoom = Number(value);
    if (input.id === 'border-width') layer.borderWidth = Number(value);
    if (input.id === 'border-color') layer.border = value;
    editor?.redraw();
  } else if (layer?.kind === 'text') {
    if (input.id === 'caption') {
      layer.text = value;
      layer.h = Math.max(layer.h, value.split('\n').length * layer.size * 1.25);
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
  const input = event.target as HTMLInputElement;
  const value = input.value;
  const current = project();
  const layer = selectedLayer();
  if (input.id === 'thumbnail-size') { persist(); return; }
  if (!current) return;
  if (input.id === 'project-name') {
    current.name = value.trim() || 'Untitled carousel';
    input.value = current.name;
  } else if (input.id === 'active-layer') {
    activeLayer = value || undefined;
    const selection = selectedLayer();
    crop = false;
    if (selection) activeSlide = Math.min(current.composition.count - 1, Math.max(0, Math.floor(selection.x / slideWidth)));
    updateInspector();
    buildEditor();
    return;
  } else if (input.id === 'fill-scope') {
    fillScope = value;
    paintFillControls();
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
    if (Number.isFinite(number) && value !== '') {
      const width = current.composition.count * slideWidth;
      const height = slideHeight(current.composition.ratio);
      if (field === 'x') layer.x = Math.min(width - 8, Math.max(8 - layer.w, number));
      if (field === 'y') layer.y = Math.min(height - 8, Math.max(8 - layer.h, number));
      if (field === 'w') { delete layer.visibleWidth; layer.w = Math.min(width * 2, Math.max(12, number)); }
      if (field === 'h') layer.h = Math.min(height * 2, Math.max(12, number));
    }
    input.value = String(Math.round(layer[field]));
  } else if (layer?.kind === 'text' && input.id === 'text-face') {
    layer.serif = value === 'serif';
  }
  editor?.redraw();
  persist(true);
});

let suppressTrayClick = false;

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
      suppressTrayClick = true;
      setTimeout(() => { suppressTrayClick = false; }, 0);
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
  if (suppressTrayClick && (event.target as Element).closest('[data-tray-photo]')) event.stopImmediatePropagation();
}, true);

document.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;
  const next = event.key === 'ArrowRight';
  if (!next && event.key !== 'ArrowLeft') return;
  const direction = next ? 1 : -1;
  if (previewing) swiping?.go(activeSlide + direction);
  else if (modal.open && modal.classList.contains('photo-dialog')) void act(next ? 'photo-next' : 'photo-prev');
  else if (!modal.open && view === 'editor') editor?.go(activeSlide + direction);
  else return;
  event.preventDefault();
});

modal.addEventListener('close', () => {
  if (modal.open) return;
  pickerThumbnails?.disconnect();
  swiping?.dispose();
  swiping = undefined;
  if (previewing) editor?.go(activeSlide, false);
  previewing = false;
});

async function start() {
  try {
    library = await files.load() ?? emptyLibrary();
    updateIndex();
    ready = true;
    workspace.removeAttribute('aria-busy');
    const current = project();
    if (current) activeSlide = Math.min(current.composition.count - 1, Math.max(0, current.editorSlide ?? 0));
    show(current ? 'editor' : 'library');
    await refreshMissing();
    void files.onDrop((paths) => { void importPaths(paths).catch(report); }).catch(report);
    void files.onFocus(() => { void refreshMissing().catch(report); }).catch(report);
    window.addEventListener('focus', () => { if (dirty && !saving) persist(); });
  } catch (error) {
    workspace.innerHTML = `<div class="empty-state"><h1>Could not open the library</h1><p>${escape(errorText(error))}</p></div>`;
  }
}

void start();
