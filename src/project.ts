import { cameraFrame } from './camera-frames.ts';
import { findAsset, loadAsset } from './asset-library/catalog.ts';
import { convertedLayouts } from './converted-layouts.ts';
import { gridGeometry, presets } from './grid.ts';

export const projectRatios = ['4:5', '3:4', '9:16', '1:1', 'custom'] as const;
export type Ratio = typeof projectRatios[number];
export type Texture = 'cotton' | 'recycled' | 'linen' | 'grain' | 'plaster' | 'watercolor' | 'steel' | 'concrete';

export interface Photo {
  id: string;
  path: string;
  name: string;
  modified: number;
}

export interface Fill {
  color: string;
  imageId?: string;
  repeat?: boolean;
  texture?: Texture;
  intensity?: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Placement extends Rect {
  visibleWidth?: number;
  rotation?: number;
}

export const paperEdgeStyles = {
  torn: 'Torn paper',
  'torn-left': 'Torn left edge',
  'torn-right': 'Torn right edge',
  'torn-sides': 'Torn side edges',
  stamp: 'Postage stamp',
} as const;
export type PaperEdge = keyof typeof paperEdgeStyles;

export interface Frame extends Placement {
  id: string;
  kind: 'frame';
  artworkId?: string;
  photoId?: string;
  fill?: Fill;
  border?: string;
  borderWidth?: number;
  paperEdge?: PaperEdge;
  crop: { x: number; y: number; zoom: number; ratio?: number; bounds?: Rect };
}

export interface Caption extends Placement {
  id: string;
  kind: 'text';
  text: string;
  color: string;
  size: number;
  serif: boolean;
  paperLabel?: boolean;
  font?: 'handwritten' | 'serif' | 'sans';
  align?: CanvasTextAlign;
  opacity?: number;
}

export const stickerStyles = { tape: 'Paper tape', corner: 'Photo corner', label: 'Date label', scrap: 'Paper scrap', mark: 'Pen mark' } as const;

interface PaperTape extends Placement {
  id: string;
  kind: 'paper-tape';
  style?: keyof typeof stickerStyles;
}

export interface Grid extends Placement {
  id: string;
  kind: 'grid';
  layout: string;
  gap: number;
  dividers: Record<string, number>;
  cells: Frame[];
}

export interface DecorativeFrame extends Placement {
  id: string;
  kind: 'decorative-frame';
  assetId: string;
  slots: Record<string, Frame>;
}

export interface CatalogSticker extends Placement {
  id: string;
  kind: 'catalog-sticker';
  assetId: string;
}

export type Layer = Frame | Caption | PaperTape | Grid | DecorativeFrame | CatalogSticker;

export function decorativeSlots(layer: DecorativeFrame) {
  return (findAsset(layer.assetId)?.mediaSlots ?? []).map(slot => {
    const geometry = { x: layer.x + slot.x * layer.w, y: layer.y + slot.y * layer.h,
      w: slot.width * layer.w, h: slot.height * layer.h };
    const frame = layer.slots[slot.id] ??= {
      ...geometry, kind: 'frame', id: `${layer.id}:${slot.id}`, crop: defaultCrop(),
    };
    Object.assign(frame, geometry);
    return { frame, slot };
  });
}

export function decorativeParent(composition: Composition, frameId?: string) {
  if (!frameId) return undefined;
  return composition.layers.find((layer): layer is DecorativeFrame =>
    layer.kind === 'decorative-frame' && Object.values(layer.slots).some(frame => frame.id === frameId));
}

export function containingGrid(composition: Composition, cell: Frame) {
  return composition.layers.find((layer): layer is Grid => layer.kind === 'grid' && layer.cells.includes(cell));
}

export function mediaIntersectsSlide(composition: Composition, frame: Frame, slide: number, width: number) {
  const parent = decorativeParent(composition, frame.id);
  if (!parent) return layerIntersectsSlide(frame, slide, width, containingGrid(composition, frame));
  if (!layerIntersectsSlide(parent, slide, width)) return false;
  const right = Math.min(frame.x + frame.w, parent.x + layerWidth(parent));
  if (right <= frame.x) return false;
  const corners = [[frame.x, frame.y], [right, frame.y], [frame.x, frame.y + frame.h], [right, frame.y + frame.h]];
  const rotated = corners.map(([x, y]) => rotatePoint(parent, x, y, parent.rotation ?? 0).x);
  return Math.max(...rotated) > slide * width && Math.min(...rotated) < (slide + 1) * width;
}

export async function loadCompositionAssets(composition: Composition) {
  const ids = [composition.background.imageId, ...Object.values(composition.slides).map(fill => fill.imageId),
    ...composition.layers.map(layer => 'assetId' in layer ? layer.assetId : undefined)];
  await Promise.allSettled([...new Set(ids.filter(id => id !== undefined))].map(loadAsset));
}

function storedFrames(layers: Layer[]) {
  return layers.flatMap(layer => {
    if (layer.kind === 'grid') return layer.cells;
    if (layer.kind === 'decorative-frame') return Object.values(layer.slots);
    return layer.kind === 'frame' ? [layer] : [];
  });
}

export function gridCells(grid: Grid) {
  const { cells } = gridGeometry(grid.layout, grid.dividers);
  return cells.flatMap((cell, index) => {
    const w = cell.width * grid.w / 100;
    const h = cell.height * grid.h / 100;
    const gap = Math.max(0, Math.min(grid.gap, w - 1, h - 1));
    const placement = { x: grid.x + cell.x * grid.w / 100 + gap / 2, y: grid.y + cell.y * grid.h / 100 + gap / 2,
      w: w - gap, h: h - gap };
    grid.cells[index] ??= { ...placement, id: `${grid.id}:${index}`, kind: 'frame', crop: defaultCrop() };
    const frame = grid.cells[index];
    Object.assign(frame, placement);
    const remaining = grid.visibleWidth === undefined ? w : grid.x + grid.visibleWidth - frame.x;
    if (remaining <= 0) return [];
    if (remaining < frame.w) frame.visibleWidth = remaining;
    else delete frame.visibleWidth;
    return [{ ...cell, frame, number: index + 1 }];
  });
}

export function gridFrames(grid: Grid) {
  return gridCells(grid).map(({ frame }) => frame);
}

export function visibleLayers(composition: Composition) {
  return composition.layers.flatMap(layer => layer.kind === 'grid' ? gridFrames(layer) : [layer]);
}

export function findLayer(composition: Composition, id?: string) {
  if (!id) return undefined;
  return composition.layers.find(layer => layer.id === id) ?? mediaFrames(composition).find(layer => layer.id === id);
}

export function mediaFrames(composition: Composition) {
  return visibleLayers(composition).flatMap(layer => {
    if (layer.kind === 'decorative-frame') return decorativeSlots(layer).map(({ frame }) => frame);
    return layer.kind === 'frame' ? [layer] : [];
  });
}

export interface Composition {
  template: string;
  ratio: Ratio;
  customRatio?: { width: number; height: number };
  pageHeight?: number;
  count: number;
  background: Fill;
  slides: Record<number, Fill>;
  layers: Layer[];
}

export interface Project {
  id: string;
  name: string;
  updated: number;
  selected: string[];
  composition: Composition;
  previous?: Composition;
  editorSlide?: number;
  editorLayer?: string;
}

export interface Album {
  id: string;
  name: string;
  photos: string[];
  shortlist?: string[];
  review?: { currentPhotoId?: string; knownPhotoIds: string[] };
}

export interface Library {
  version: 1;
  photos: Photo[];
  projects: Project[];
  favorites: string[];
  albums: Album[];
  active?: string;
  zoom: number;
  customTemplates?: Template[];
  assetFavorites?: string[];
}

export interface Template {
  id: string;
  name: string;
  ratio: Ratio;
  count: number;
  layers: Layer[];
  background: Fill;
  slides?: Composition['slides'];
  customRatio?: Composition['customRatio'];
  pageHeight?: number;
}

export const slideWidth = 360;
export function slideSize(composition: Composition) {
  const [width, height] = composition.ratio === 'custom'
    ? [composition.customRatio?.width ?? 4, composition.customRatio?.height ?? 5]
    : composition.ratio.split(':').map(Number);
  return { width: 1080, height: Math.round(1080 * height / width) };
}
export const slideHeight = (composition: Composition) => composition.pageHeight ?? slideSize(composition).height / 3;
export function compositionSlideWidth(composition: Composition) {
  const size = slideSize(composition);
  return slideHeight(composition) * size.width / size.height;
}

export function formatPageHeight(composition: Composition, format: Pick<Composition, 'ratio' | 'customRatio'>) {
  const size = slideSize({ ...composition, ...format });
  const width = compositionSlideWidth(composition);
  const heightForRetainedWidth = Math.max(width, slideWidth) * size.height / size.width;
  const currentHeight = slideHeight(composition);
  if (heightForRetainedWidth >= currentHeight) return heightForRetainedWidth;

  // When the new format is shorter, keep enough height for the visible artwork.
  let bottom = heightForRetainedWidth;
  for (const layer of composition.layers) {
    if (!layerIntersectsSlide(layer, 0, width * composition.count)) continue;
    const right = layer.x + layerWidth(layer);
    const layerBottom = layer.y + layer.h;
    const angle = layer.rotation ?? 0;
    bottom = Math.max(bottom,
      rotatePoint(layer, layer.x, layer.y, angle).y,
      rotatePoint(layer, right, layer.y, angle).y,
      rotatePoint(layer, layer.x, layerBottom, angle).y,
      rotatePoint(layer, right, layerBottom, angle).y,
    );
  }
  return Math.min(currentHeight, bottom);
}

export function validCustomRatio(width: number, height: number) {
  return Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0 &&
    height / width >= 0.1 && height / width <= 4;
}
export const defaultCrop = () => ({ x: 0.5, y: 0.5, zoom: 1 });
export const palette = ['#efebe1', '#fbfaf6', '#242a2f', '#afbdb2', '#c9ad91', '#b7c7d9', '#c68e7b', '#675c70'];
export const textureNames: Record<Texture, string> = {
  cotton: 'Cotton paper', recycled: 'Recycled paper', linen: 'Linen', grain: 'Film grain',
  plaster: 'Matte plaster', watercolor: 'Light watercolor', steel: 'Matte brushed steel', concrete: 'Brutalist concrete',
};

const frame = (slide: number, x: number, y: number, w: number, h: number, borderWidth = 0): Frame => ({
  id: '', kind: 'frame', x: slide * slideWidth + x, y, w, h, crop: defaultCrop(), borderWidth, border: '#f9f4e8',
});

const text = (slide: number, x: number, y: number, title: string, size: number, serif = false): Caption => ({
  id: '', kind: 'text', x: slide * slideWidth + x, y, w: 360 - x * 2, h: size * 1.25, text: title, size, serif, color: '#263235',
});

const repeat = (count: number, make: (slide: number) => Layer[]) => Array.from({ length: count }, (_, slide) => make(slide)).flat();

const template = (id: string, name: string, count: number, layers: Layer[], background: Fill, ratio: Ratio = '4:5'): Template => ({
  id, name, count, layers: layers.map((layer, index) => ({ ...layer, id: `${id}-${index}` })), background, ratio,
});

export const templates: Template[] = [
  template('portrait', 'Portrait', 4, repeat(4, (i) => [frame(i, i % 2 ? 46 : 24, 32, 290, 386)]), { color: '#efebe1' }),
  template('magazine', 'Magazine', 5, [
    text(0, 24, 25, 'Field notes', 48, true), frame(0, 24, 105, 312, 313),
    frame(1, 0, 32, 405, 310),
    frame(2, 58, 67, 133, 280), frame(2, 202, 120, 133, 280),
    frame(3, 24, 30, 312, 390),
    frame(4, 56, 74, 248, 270), text(4, 56, 365, 'The last frame', 25, true),
  ], { color: '#fbf6ed' }),
  template('diptychs', 'Diptychs', 4, repeat(4, (i) => i % 2 === 0
    ? [frame(i, 19, 32, 158, 296), frame(i, 183, 32, 158, 296)]
    : [frame(i, 32, 19, 296, 158), frame(i, 32, 183, 296, 158)]), { color: '#dce0da' }, '1:1'),
  template('travel', 'Travel Journal', 6, [
    text(0, 26, 24, 'Somewhere new', 36, true), text(0, 27, 74, 'Place / Date', 14), frame(0, 26, 115, 309, 310),
    frame(1, 0, 50, 423, 310),
    frame(2, 81, 42, 254, 173, 4), frame(2, 111, 230, 224, 170, 4),
    frame(3, 35, 22, 290, 406),
    frame(4, 28, 49, 187, 275), frame(4, 225, 185, 107, 205),
    frame(5, 28, 75, 304, 269), text(5, 28, 360, 'Until next time', 26, true),
  ], { color: '#e2e6db', texture: 'linen', intensity: 0.35 }),
  template('contact', 'Contact Sheet', 5, repeat(5, (i) => i % 2 === 0
    ? [frame(i, 23, 65, 151, 290, 7), frame(i, 186, 65, 151, 290, 7)]
    : [frame(i, 23, 39, 308, 234, 7), frame(i, 178, 286, 153, 133, 7)]), { color: '#c8cdc9', texture: 'grain', intensity: 0.4 }),
  template('paper', 'Paper Album', 5, [
    frame(0, 25, 43, 233, 292, 8), frame(0, 174, 212, 161, 166, 8), text(0, 25, 391, 'Lunar field notes', 21, true),
    frame(1, 42, 104, 382, 238, 9), text(1, 42, 356, 'Along the crater rim', 19, true),
    { id: '', kind: 'paper-tape', x: 36, y: 31, w: 77, h: 23 },
    { ...text(0, 183, 31, 'APOLLO 11', 13), w: 92, h: 23, paperLabel: true },
    frame(2, 24, 46, 234, 225, 8), frame(2, 142, 180, 195, 211, 8),
    frame(3, 48, 54, 243, 278, 8), frame(3, 189, 255, 139, 143, 8),
    frame(4, 25, 97, 180, 241, 8), frame(4, 166, 62, 169, 213, 8), { ...text(4, 32, 361, 'July 1969', 20, true), w: 112, h: 32, paperLabel: true },
  ], { color: '#e7dccc', texture: 'recycled', intensity: 0.65 }),
  template('wide', 'Wide to Detail', 5, [
    frame(0, 22, 90, 445, 276),
    frame(1, 124, 33, 213, 381),
    frame(2, 26, 44, 308, 362),
    frame(3, 26, 58, 242, 223), frame(3, 150, 292, 184, 113),
    frame(4, 46, 76, 268, 147), frame(4, 110, 235, 140, 140),
  ], { color: '#e1ddd4' }),
  template('dump', 'Photo Dump', 7, repeat(7, (i) => i % 3 === 0
    ? [frame(i, 17, 31, i < 6 ? 376 : 326, 229), frame(i, 80, 271, 255, 156, 4)]
    : i % 3 === 1
      ? [frame(i, 60, 56, 283, 202, 4), frame(i, 16, 268, 198, 162)]
      : [frame(i, 18, 24, 190, 340), frame(i, 217, 123, 136, 289, 4)]),
  { color: '#d6c4b6', texture: 'plaster', intensity: 0.55 }),
  template('monthly', 'Monthly', 8, repeat(4, (week) => {
    const first = week * 2;
    const top = week ? 21 : 78;
    return [
      ...(week ? [] : [text(first, 22, 16, 'The month', 42, true)]),
      text(first, 22, top, `Week ${String(week + 1).padStart(2, '0')}`, 16),
      frame(first, 22, top + 32, 154, 405 - top - 32),
      frame(first, 184, top + 48, 170, 423 - top - 48),
      frame(first + 1, 22, 23, 316, 195),
      frame(first + 1, 22, 227, 154, 201),
      frame(first + 1, 184, 227, 154, 201),
    ];
  }), { color: '#eae7e0', texture: 'cotton', intensity: 0.5 }),
  template('torn-postcards', 'Torn Postcards', 4, [
    frame(0, 266, 0, 574, 450),
    frame(2, 342, 0, 378, 450),
    { ...frame(0, 0, 0, 284, 450, 7), paperEdge: 'torn-right' },
    { ...frame(1, 102, 38, 180, 154, 5), paperEdge: 'torn', rotation: -0.045 },
    { ...frame(2, 72, 0, 331, 450, 8), paperEdge: 'torn-sides' },
    { ...frame(3, 109, 230, 151, 181, 10), paperEdge: 'stamp', rotation: 0.055 },
  ], { color: '#eee9df', texture: 'cotton', intensity: 0.55 }),
  ...convertedLayouts.map(([id, name, count, slots]) => template(id, name, count,
    slots.map(([x, y, w, h, borderWidth]) => {
      const slot = frame(0, x, y, w, h, borderWidth);
      if (borderWidth) slot.border = '#000000';
      return slot;
    }),
    { color: '#ffffff' })),
];

export function emptyLibrary(): Library {
  return { version: 1, photos: [], projects: [], favorites: [], albums: [], zoom: 170 };
}

function instantiate(template: Template): Composition {
  return {
    template: template.id, ratio: template.ratio, count: template.count,
    background: { ...template.background }, slides: structuredClone(template.slides ?? {}),
    ...(template.customRatio ? { customRatio: { ...template.customRatio } } : {}),
    ...(template.pageHeight ? { pageHeight: template.pageHeight } : {}), layers: structuredClone(template.layers),
  };
}

export function saveTemplate(composition: Composition, name: string): Template {
  const { ratio, count, background, slides, customRatio, pageHeight, layers } = structuredClone(composition);
  for (const frame of storedFrames(layers)) delete frame.photoId;
  for (const layer of layers) {
    if (layer.kind === 'decorative-frame') {
      for (const frame of Object.values(layer.slots)) frame.crop = defaultCrop();
    }
  }
  return { id: crypto.randomUUID(), name, ratio, count, background, slides, customRatio, pageHeight, layers };
}

export function newProject(template: Template, name = 'Untitled carousel'): Project {
  return { id: crypto.randomUUID(), name, updated: Date.now(), selected: [], composition: instantiate(template) };
}

export function applyTemplate(project: Project, template: Template) {
  project.previous = project.composition;
  project.composition = instantiate(template);
}

export function restoreComposition(project: Project) {
  if (!project.previous) return;
  [project.composition, project.previous] = [project.previous, project.composition];
}

export function setSlideCount(composition: Composition, count: number) {
  const previous = composition.count;
  composition.count = Math.max(1, Math.trunc(count));
  const edge = Math.min(previous, composition.count) * compositionSlideWidth(composition);
  composition.layers = composition.layers.filter((layer) => layer.x < edge);
  for (const layer of composition.layers) {
    if (layer.x + layerWidth(layer) > edge) layer.visibleWidth = edge - layer.x;
  }
  for (const index of Object.keys(composition.slides)) {
    if (Number(index) >= composition.count) delete composition.slides[Number(index)];
  }
}

export const layerWidth = (layer: Layer) => Math.min(layer.w, layer.visibleWidth ?? layer.w);

export function rotatePoint(layer: Rect, x: number, y: number, angle: number) {
  const cx = layer.x + layer.w / 2;
  const cy = layer.y + layer.h / 2;
  const dx = x - cx;
  const dy = y - cy;
  return { x: cx + dx * Math.cos(angle) - dy * Math.sin(angle), y: cy + dx * Math.sin(angle) + dy * Math.cos(angle) };
}

export function layerIntersectsSlide(layer: Layer, slide: number, width: number, parent?: Grid) {
  const edge = layer.x + layerWidth(layer);
  const bottom = layer.y + layer.h;
  const angle = layer.rotation ?? 0;
  const corners = [[layer.x, layer.y], [edge, layer.y], [layer.x, bottom], [edge, bottom]];
  const horizontal = corners.map(([x, y]) => {
    const point = rotatePoint(layer, x, y, angle);
    return parent?.rotation ? rotatePoint(parent, point.x, point.y, parent.rotation).x : point.x;
  });
  return Math.max(...horizontal) > slide * width && Math.min(...horizontal) < (slide + 1) * width;
}

export function layerAspectRatio(layer: Layer) {
  const catalogLayer = layer.kind === 'decorative-frame' || layer.kind === 'catalog-sticker';
  const artwork = catalogLayer ? findAsset(layer.assetId) : layer.kind === 'frame' ? cameraFrame(layer.artworkId) : undefined;
  if (artwork) return artwork.width / artwork.height;
  if (catalogLayer) return layer.w / layer.h;
}

export function editGeometry(composition: Composition, layer: Layer, edits: Partial<Rect>) {
  const width = composition.count * compositionSlideWidth(composition);
  const height = slideHeight(composition);
  const { w, h } = edits;
  const ratio = w !== undefined || h !== undefined ? layerAspectRatio(layer) : undefined;
  if (ratio !== undefined) {
    const diagonal = Math.hypot(ratio, 1);
    const horizontal = ratio / diagonal;
    const vertical = 1 / diagonal;
    const requested = w === undefined ? (h ?? layer.h) / vertical : h === undefined ? w / horizontal :
      w * horizontal + h * vertical;
    const maximum = Math.min(width * 2 / horizontal, height * 2 / vertical);
    const minimum = Math.max(12 / horizontal, 12 / vertical);
    const length = Math.min(maximum, Math.max(minimum, requested));
    layer.w = length * horizontal;
    layer.h = length * vertical;
    delete layer.visibleWidth;
  } else {
    if (w !== undefined) {
      layer.w = Math.min(width * 2, Math.max(12, w));
      delete layer.visibleWidth;
    }
    if (h !== undefined) layer.h = Math.min(height * 2, Math.max(12, h));
  }
  if (edits.x !== undefined) layer.x = Math.min(width - 8, Math.max(8 - layerWidth(layer), edits.x));
  if (edits.y !== undefined) layer.y = Math.min(height - 8, Math.max(8 - layer.h, edits.y));
}

export function assignPhoto(layer: Frame, photoId: string) {
  layer.photoId = photoId;
}

export function projectPhotoIds(project: Project): Set<string> {
  const ids = new Set(project.selected);
  const layers = [...project.composition.layers, ...project.previous?.layers ?? []];
  for (const layer of storedFrames(layers)) {
    if (layer.photoId) ids.add(layer.photoId);
  }
  return ids;
}

export function removePhotoReferences(project: Pick<Project, 'selected' | 'composition' | 'previous'>, ids: ReadonlySet<string>) {
  project.selected = project.selected.filter(id => !ids.has(id));
  for (const frame of storedFrames([...project.composition.layers, ...project.previous?.layers ?? []])) {
    if (frame.photoId && ids.has(frame.photoId)) delete frame.photoId;
  }
}

export function setAlbumPhotos(album: Album, photoIds: string[]) {
  album.photos = photoIds;
  const members = new Set(photoIds);
  if (album.shortlist) album.shortlist = album.shortlist.filter(id => members.has(id));
  if (!album.review) return;
  album.review.knownPhotoIds = album.review.knownPhotoIds.filter(id => members.has(id));
  if (album.review.currentPhotoId && !members.has(album.review.currentPhotoId)) delete album.review.currentPhotoId;
}

export function removeLibraryPhotos(library: Library, ids: ReadonlySet<string>) {
  library.photos = library.photos.filter(photo => !ids.has(photo.id));
  library.favorites = library.favorites.filter(id => !ids.has(id));
  for (const album of library.albums) setAlbumPhotos(album, album.photos.filter(id => !ids.has(id)));
  for (const project of library.projects) removePhotoReferences(project, ids);
}

export function makeTransfer(project: Project, photos: Photo[]) {
  const refs = projectPhotoIds(project);
  return { version: 1, project, photos: photos.filter((photo) => refs.has(photo.id)) };
}

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object';
const number = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const string = (value: unknown): value is string => typeof value === 'string';
const fill = (value: unknown): value is Fill => isObject(value) && string(value.color) &&
  (value.texture === undefined || (string(value.texture) && Object.hasOwn(textureNames, value.texture))) &&
  (value.intensity === undefined || number(value.intensity)) &&
  (value.imageId === undefined || string(value.imageId)) &&
  (value.repeat === undefined || typeof value.repeat === 'boolean');

function validComposition(value: unknown): value is Composition {
  return isObject(value) && string(value.template) && projectRatios.some(ratio => ratio === value.ratio) &&
    (value.ratio !== 'custom' || (isObject(value.customRatio) && number(value.customRatio.width) && number(value.customRatio.height) &&
      validCustomRatio(value.customRatio.width, value.customRatio.height))) &&
    (value.pageHeight === undefined || (number(value.pageHeight) && value.pageHeight > 0)) &&
    number(value.count) && Number.isInteger(value.count) && value.count > 0 && fill(value.background) &&
    isObject(value.slides) && Object.values(value.slides).every(fill) && Array.isArray(value.layers) &&
    value.layers.every(validLayer);
}

function validLayer(layer: unknown): layer is Layer {
      if (!isObject(layer) || !string(layer.id) || !number(layer.x) || !number(layer.y) ||
          !number(layer.w) || !number(layer.h) || layer.w <= 0 || layer.h <= 0 ||
          (layer.visibleWidth !== undefined && (!number(layer.visibleWidth) || layer.visibleWidth <= 0))) return false;
      if (layer.rotation !== undefined && !number(layer.rotation)) return false;
      if (layer.kind === 'grid') return presets.some(([id]) => id === layer.layout) &&
        number(layer.gap) && layer.gap >= 0 && isObject(layer.dividers) &&
        Object.values(layer.dividers).every(value => number(value) && value > 0 && value < 1) &&
        Array.isArray(layer.cells) && layer.cells.every(cell => isObject(cell) && cell.kind === 'frame' && validLayer(cell));
      if (layer.kind === 'catalog-sticker') return string(layer.assetId);
      if (layer.kind === 'decorative-frame') return string(layer.assetId) &&
        isObject(layer.slots) && !Array.isArray(layer.slots) && Object.entries(layer.slots).every(([slotId, frame]) =>
          isObject(frame) && frame.kind === 'frame' && frame.id === `${layer.id}:${slotId}` && validLayer(frame));
      if (layer.kind === 'paper-tape') return layer.style === undefined || (string(layer.style) && Object.hasOwn(stickerStyles, layer.style));
      if (layer.kind === 'text') return (layer.paperLabel === undefined || typeof layer.paperLabel === 'boolean') && string(layer.text) && string(layer.color) && number(layer.size) && typeof layer.serif === 'boolean';
      return layer.kind === 'frame' && (layer.artworkId === undefined || string(layer.artworkId)) && isObject(layer.crop) && number(layer.crop.x) && number(layer.crop.y) &&
        number(layer.crop.zoom) && layer.crop.zoom >= 1 &&
        (layer.crop.bounds === undefined || (isObject(layer.crop.bounds) &&
          number(layer.crop.bounds.x) && number(layer.crop.bounds.y) && number(layer.crop.bounds.w) && number(layer.crop.bounds.h) &&
          layer.crop.bounds.x >= 0 && layer.crop.bounds.y >= 0 && layer.crop.bounds.w > 0 && layer.crop.bounds.h > 0 &&
          layer.crop.bounds.x + layer.crop.bounds.w <= 1.000001 && layer.crop.bounds.y + layer.crop.bounds.h <= 1.000001)) &&
        (layer.crop.ratio === undefined || (number(layer.crop.ratio) && layer.crop.ratio > 0)) && (layer.photoId === undefined || string(layer.photoId)) &&
        (layer.fill === undefined || fill(layer.fill)) && (layer.border === undefined || string(layer.border)) &&
        (layer.borderWidth === undefined || number(layer.borderWidth)) &&
        (layer.paperEdge === undefined || (string(layer.paperEdge) && Object.hasOwn(paperEdgeStyles, layer.paperEdge)));
}

export function readTransfer(value: unknown): ReturnType<typeof makeTransfer> {
  if (!isObject(value) || value.version !== 1 || !isObject(value.project) ||
      !Array.isArray(value.photos) || !value.photos.every((photo) => isObject(photo) &&
        string(photo.id) && string(photo.name) && string(photo.path) && number(photo.modified))) {
    throw new Error('This is not a supported Ritagli project file.');
  }
  const project = value.project;
  if (!string(project.id) || !string(project.name) || !number(project.updated) ||
      !Array.isArray(project.selected) || !project.selected.every(string) ||
      !validComposition(project.composition) || (project.previous !== undefined && !validComposition(project.previous))) {
    throw new Error('The project file contains invalid edits.');
  }
  const transferable = { version: 1 as const, project: project as unknown as Project, photos: value.photos as Photo[] };
  const ids = new Set(transferable.photos.map((photo) => photo.id));
  if (ids.size !== transferable.photos.length || [...projectPhotoIds(transferable.project)].some((id) => !ids.has(id))) {
    throw new Error('The project file contains inconsistent photo references.');
  }
  return transferable;
}

export function importTransfer(library: Library, value: unknown): Project {
  const transfer = readTransfer(value);
  const byId = new Map(library.photos.map((photo) => [photo.id, photo]));
  const byPath = new Map(library.photos.map((photo) => [photo.path, photo]));
  const aliases = new Map<string, string>();
  for (const photo of transfer.photos) {
    const existing = byPath.get(photo.path);
    const local = existing ?? (byId.has(photo.id) ? { ...photo, id: crypto.randomUUID() } : photo);
    if (!existing) {
      library.photos.push(local);
      byId.set(local.id, local);
      byPath.set(local.path, local);
    }
    aliases.set(photo.id, local.id);
  }

  const imported = transfer.project;
  imported.selected = [...new Set(imported.selected.map((id) => aliases.get(id) ?? id))];
  for (const composition of [imported.composition, imported.previous]) {
    for (const layer of composition ? storedFrames(composition.layers) : []) {
      if (layer.photoId) layer.photoId = aliases.get(layer.photoId) ?? layer.photoId;
    }
  }

  imported.id = crypto.randomUUID();
  imported.updated = Date.now();
  library.projects.push(imported);
  return imported;
}
