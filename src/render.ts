import { cameraFrame, cameraFrames } from './camera-frames';
import { assetImage, findAsset } from './asset-library/catalog';
import type { MediaSlot } from './asset-library/catalog';
import { mediaDimensions } from './video';
import type { Media } from './video';
import { decorativeSlots, layerIntersectsSlide, layerWidth, loadCompositionAssets, rotatePoint, slideHeight, slideSize, compositionSlideWidth, gridFrames } from './project';
import type { Composition, DecorativeFrame, Fill, Frame, Grid, Layer, PaperEdge, Rect, Texture } from './project';

const artworkUrls = import.meta.glob<string>('../assets/frames/*.webp', { eager: true, import: 'default', query: '?url' });
const cameraArtwork = new Map<string, HTMLImageElement>();

export function frameArtworkUrl(id: string) {
  return artworkUrls[`../assets/frames/${id}.webp`];
}

export async function loadFrameArtwork() {
  await Promise.allSettled(cameraFrames.map(async ({ id }) => {
    const image = new Image();
    image.src = frameArtworkUrl(id);
    await image.decode();
    cameraArtwork.set(id, image);
  }));
}

function frameAperture(frame: Frame) {
  return cameraFrame(frame.artworkId)?.aperture.map(([x, y]) => [frame.x + x * frame.w, frame.y + y * frame.h] as const);
}

export function frameMediaRotation(frame: Frame) {
  return cameraFrame(frame.artworkId)?.screenRotation ?? 0;
}

export function frameMediaBox(frame: Frame, angle = -frameMediaRotation(frame)): Rect {
  const aperture = frameAperture(frame);
  if (!aperture) return frame;
  const vertices = aperture.map(([x, y]) => rotatePoint(frame, x, y, angle));
  const xs = vertices.map(({ x }) => x);
  const ys = vertices.map(({ y }) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

export function coverCrop(frame: Frame, width: number, height: number) {
  const box = frameMediaBox(frame);
  const scale = Math.max(box.w / width, box.h / height) * frame.crop.zoom;
  const w = width * scale;
  const h = height * scale;
  return {
    x: box.x - (w - box.w) * frame.crop.x,
    y: box.y - (h - box.h) * frame.crop.y,
    w, h,
  };
}

export function mediaCrop(frame: Frame, width: number, height: number) {
  const bounds = frame.crop.bounds ?? { x: 0, y: 0, w: 1, h: 1 };
  const availableWidth = bounds.w * width;
  const availableHeight = bounds.h * height;
  const ratio = frame.crop.ratio ?? availableWidth / availableHeight;
  const sourceWidth = Math.min(availableWidth, availableHeight * ratio);
  const sourceHeight = Math.min(availableHeight, availableWidth / ratio);
  return {
    source: { x: bounds.x * width + (availableWidth - sourceWidth) * frame.crop.x,
      y: bounds.y * height + (availableHeight - sourceHeight) * frame.crop.y, w: sourceWidth, h: sourceHeight },
    destination: coverCrop(frame, sourceWidth, sourceHeight),
  };
}

export function cropEditor(frame: Frame, media: Media) {
  const { width, height } = mediaDimensions(media);
  const scale = Math.min(layerWidth(frame) / width, frame.h / height);
  const image = { x: frame.x + (layerWidth(frame) - width * scale) / 2, y: frame.y + (frame.h - height * scale) / 2,
    w: width * scale, h: height * scale };
  const { source } = mediaCrop(frame, width, height);
  const selection = { x: image.x + source.x * scale, y: image.y + source.y * scale,
    w: source.w * scale, h: source.h * scale };
  return { image, selection };
}

function drawFrameImage(ctx: CanvasRenderingContext2D, frame: Frame, image: Media) {
  const { width, height } = mediaDimensions(image);
  const { source, destination } = mediaCrop(frame, width, height);
  ctx.save();
  const angle = frameMediaRotation(frame);
  if (angle) {
    const cx = frame.x + frame.w / 2;
    const cy = frame.y + frame.h / 2;
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.translate(-cx, -cy);
  }
  ctx.drawImage(image, source.x, source.y, source.w, source.h, destination.x, destination.y, destination.w, destination.h);
  ctx.restore();
}

export function rectHandles(frame: Rect) {
  return [[0, 0], [0.5, 0], [1, 0], [0, 0.5], [1, 0.5], [0, 1], [0.5, 1], [1, 1]]
    .map(([x, y]) => ({ x: frame.x + frame.w * x, y: frame.y + frame.h * y, dx: x - 0.5, dy: y - 0.5 }));
}

const textures = new Map<Texture, HTMLCanvasElement>();

function tile(texture: Texture) {
  const cached = textures.get(texture);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  let seed = 42;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const grain = ctx.createImageData(256, 256);
  const density = { cotton: 23, recycled: 40, linen: 18, grain: 77, plaster: 33, watercolor: 11, steel: 15, concrete: 56 };
  for (let y = 0; y < 256; y++) {
    const brush = rand();
    for (let x = 0; x < 256; x++) {
      const index = (y * 256 + x) * 4;
      const sample = rand();
      let value = (sample - 0.5) * density[texture];
      if (texture === 'linen') value += (x % 4 === 0 ? 15 : 0) - (y % 4 === 0 ? 19 : 0);
      if (texture === 'steel') value += (brush - 0.5) * 75;
      if (texture === 'concrete' && y % 86 < 2) value -= 42;
      grain.data[index] = grain.data[index + 1] = grain.data[index + 2] = value > 0 ? 255 : 0;
      grain.data[index + 3] = Math.abs(value);
    }
  }
  ctx.putImageData(grain, 0, 0);

  if (texture === 'cotton' || texture === 'recycled' || texture === 'concrete') {
    for (let i = 0; i < 950; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      ctx.fillStyle = texture === 'cotton' ? 'rgba(255,255,255,0.17)' : 'rgba(36,28,20,0.16)';
      ctx.beginPath();
      ctx.ellipse(x, y, (texture === 'cotton' ? 3 : 1.2) * rand() + 0.4, rand() * 0.8 + 0.3, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (texture === 'watercolor' || texture === 'plaster') {
    for (let i = 0; i < 24; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const radius = 20 + rand() * 50;
      const tint = texture === 'watercolor' ? (i % 2 ? '133,148,191' : '174,103,115') : (i % 2 ? '255,255,255' : '55,45,35');
      for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) {
        const cx = x + dx;
        const cy = y + dy;
        const wash = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
        wash.addColorStop(0, `rgba(${tint},0.22)`);
        wash.addColorStop(1, `rgba(${tint},0)`);
        ctx.fillStyle = wash;
        ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      }
    }
  }

  textures.set(texture, canvas);
  return canvas;
}

export function drawFill(ctx: CanvasRenderingContext2D, fill: Fill, box: Rect, imageBounds = box) {
  ctx.fillStyle = '#ffffff';
  ctx.fillStyle = fill.color;
  ctx.fillRect(box.x, box.y, box.w, box.h);
  const imageId = fill.imageId;
  const image = imageId && assetImage(imageId);
  if (imageId && image) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.clip();
    const pattern = fill.repeat && findAsset(imageId)?.seamless
      ? ctx.createPattern(image, 'repeat')
      : null;
    if (pattern) {
      const scale = Math.min(1, imageBounds.h / image.naturalHeight);
      pattern.setTransform(new DOMMatrix().translate(imageBounds.x, imageBounds.y).scale(scale));
      ctx.fillStyle = pattern;
      ctx.fillRect(box.x, box.y, box.w, box.h);
    } else {
      const scale = Math.max(imageBounds.w / image.naturalWidth, imageBounds.h / image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      ctx.drawImage(image, imageBounds.x + (imageBounds.w - width) / 2,
        imageBounds.y + (imageBounds.h - height) / 2, width, height);
    }
    ctx.restore();
  }
  if (!fill.texture) return;
  const pattern = ctx.createPattern(tile(fill.texture), 'repeat');
  if (!pattern) return;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, fill.intensity ?? 0.65));
  ctx.fillStyle = pattern;
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.restore();
}

export interface MediaAdjustment {
  id: string;
  mode: 'crop' | 'reframe';
  crop: Frame['crop'];
}

export interface Guides {
  active?: string;
  missing: ReadonlySet<string>;
  gallery?: boolean;
  adjustment?: MediaAdjustment;
  scale?: number;
}

const guideInk = '#373b34';
const guideLight = '#d9e9df';

function traceCorners(ctx: CanvasRenderingContext2D, { x, y, w, h }: Rect, length: number) {
  for (const dx of [0, 1]) {
    for (const dy of [0, 1]) {
      const cx = x + dx * w;
      const cy = y + dy * h;
      ctx.moveTo(cx + (1 - 2 * dx) * length, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + (1 - 2 * dy) * length);
    }
  }
}

export function rotationHandle(box: Rect, unit: number) {
  return { x: box.x + box.w / 2, y: box.y + box.h + 12 * unit };
}

export function drawEditorSelection(ctx: CanvasRenderingContext2D, box: Rect, unit: number, transform = false) {
  const outline = new Path2D();
  outline.rect(box.x, box.y, box.w, box.h);
  if (transform) {
    const rotation = rotationHandle(box, unit);
    outline.moveTo(rotation.x, box.y + box.h);
    outline.lineTo(rotation.x, rotation.y);
  }
  ctx.strokeStyle = guideInk;
  ctx.lineWidth = 2.5 * unit;
  ctx.stroke(outline);
  ctx.strokeStyle = guideLight;
  ctx.lineWidth = unit;
  ctx.stroke(outline);
  if (!transform) return;

  const handles = new Path2D();
  const radius = Math.min(3.5 * unit, box.w / 5, box.h / 5);
  for (const { x, y } of rectHandles(box)) {
    handles.rect(x - radius, y - radius, 2 * radius, 2 * radius);
  }
  const rotation = rotationHandle(box, unit);
  handles.moveTo(rotation.x + 4 * unit, rotation.y);
  handles.arc(rotation.x, rotation.y, 4 * unit, 0, 2 * Math.PI);
  ctx.fillStyle = guideLight;
  ctx.fill(handles);
  ctx.strokeStyle = guideInk;
  ctx.lineWidth = unit;
  ctx.stroke(handles);
}

function drawEmptyFrame(ctx: CanvasRenderingContext2D, box: Rect, unit: number) {
  const { x, y, w, h } = box;
  const size = Math.min(w, h);
  ctx.strokeStyle = '#777a6f';
  ctx.lineWidth = unit;
  const inset = Math.min(5 * unit, size / 8);
  ctx.beginPath();
  traceCorners(ctx, { x: x + inset, y: y + inset, w: w - 2 * inset, h: h - 2 * inset }, Math.min(10 * unit, size / 6));
  ctx.stroke();

  const arm = Math.min(6 * unit, size / 4);
  const cx = x + w / 2;
  const cy = y + h / 2;
  ctx.strokeStyle = guideInk;
  ctx.lineWidth = 1.5 * unit;
  ctx.beginPath();
  ctx.moveTo(cx - arm, cy);
  ctx.lineTo(cx + arm, cy);
  ctx.moveTo(cx, cy - arm);
  ctx.lineTo(cx, cy + arm);
  ctx.stroke();
}

export function mediaSlotPath(slot: MediaSlot, frame: Rect): Path2D {
  const path = new Path2D();
  const { x, y, w, h } = frame;
  switch (slot.shape) {
    case 'path':
      if (slot.path) {
        path.addPath(new Path2D(slot.path), new DOMMatrix().translate(x, y).scale(w, h));
        break;
      }
      path.rect(x, y, w, h);
      break;
    case 'rounded':
      path.roundRect(x, y, w, h, (slot.radius ?? .12) * Math.min(w, h));
      break;
    case 'ellipse':
      path.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 2 * Math.PI);
      break;
    default:
      path.rect(x, y, w, h);
  }
  return path;
}

function drawDecorativeFrame(
  ctx: CanvasRenderingContext2D, layer: DecorativeFrame, imageFor: (id: string) => Media | undefined, guides?: Guides,
) {
  const slots = decorativeSlots(layer);
  for (const { frame, slot } of slots) {
    const image = frame.photoId && imageFor(frame.photoId);
    if (!image && !frame.fill) continue;
    const adjustment = guides?.adjustment;
    const adjusted = adjustment?.id === frame.id ? { ...frame, crop: adjustment.crop } : frame;
    ctx.save();
    ctx.clip(mediaSlotPath(slot, frame));
    if (frame.fill) drawFill(ctx, frame.fill, frame);
    if (image) drawFrameImage(ctx, adjusted, image);
    ctx.restore();
  }

  const artwork = assetImage(layer.assetId);
  if (artwork) ctx.drawImage(artwork, layer.x, layer.y, layer.w, layer.h);
  if (!guides || guides.gallery) return;

  for (const { frame, slot } of slots) {
    const active = frame.id === guides.active;
    const missing = Boolean(frame.photoId && guides.missing.has(frame.photoId));
    if (!active && frame.photoId && !missing) continue;
    ctx.save();
    const unit = 1 / (guides.scale ?? 1);
    const path = mediaSlotPath(slot, frame);
    if (!frame.photoId) {
      ctx.save();
      ctx.clip(path);
      ctx.fillStyle = 'rgba(224, 222, 212, .84)';
      ctx.fillRect(frame.x, frame.y, frame.w, frame.h);
      drawEmptyFrame(ctx, frame, unit);
      ctx.restore();
    }
    ctx.strokeStyle = missing ? '#f5a18f' : guideInk;
    ctx.lineWidth = (active ? 2.5 : 1) * unit;
    ctx.stroke(path);
    if (active) {
      ctx.strokeStyle = guideLight;
      ctx.lineWidth = unit;
      ctx.stroke(path);
    }
    if (missing) {
      ctx.clip(path);
      const x = frame.x + frame.w / 2;
      const y = frame.y + frame.h / 2;
      const radius = Math.min(9, frame.w / 4, frame.h / 4);
      ctx.fillStyle = '#49362e';
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = '#fff3e8';
      ctx.fillRect(x - radius * .09, y - radius * .49, radius * .18, radius * .59);
      ctx.beginPath();
      ctx.arc(x, y + radius * .37, radius * .11, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.restore();
    if (active && guides.adjustment?.id === frame.id && guides.adjustment.mode === 'crop') {
      const image = frame.photoId && imageFor(frame.photoId);
      if (image) drawCropSelection(ctx, { ...frame, crop: guides.adjustment.crop }, image, unit);
    }
  }
}

function drawCropSelection(ctx: CanvasRenderingContext2D, frame: Frame, media: Media, unit: number) {
  const { image, selection } = cropEditor(frame, media);
  ctx.fillStyle = '#202420';
  ctx.fillRect(frame.x, frame.y, layerWidth(frame), frame.h);
  ctx.drawImage(media, image.x, image.y, image.w, image.h);
  drawEditorSelection(ctx, selection, unit, false);
  for (const handle of rectHandles(selection)) {
    ctx.fillStyle = guideLight;
    ctx.fillRect(handle.x - 4, handle.y - 4, 8, 8);
    ctx.strokeStyle = guideInk;
    ctx.strokeRect(handle.x - 4, handle.y - 4, 8, 8);
  }
}

const paperSides: Record<PaperEdge, readonly number[]> = {
  torn: [0, 1, 2, 3], 'torn-left': [3], 'torn-right': [1], 'torn-sides': [1, 3], stamp: [0, 1, 2, 3],
};

function paperOutline(box: Rect, style: PaperEdge, width: number, opening: boolean) {
  const sides = paperSides[style];
  const bounds = [
    sides.includes(0) ? width : 0, sides.includes(1) ? width : 0,
    sides.includes(2) ? width : 0, sides.includes(3) ? width : 0,
  ];
  const [top, right, bottom, left] = bounds.map(value => opening ? value : 0);
  const corners = [[box.x + left, box.y + top], [box.x + box.w - right, box.y + top],
    [box.x + box.w - right, box.y + box.h - bottom], [box.x + left, box.y + box.h - bottom]];
  const path = new Path2D();
  path.moveTo(corners[0][0], corners[0][1]);
  for (const [side, [x, y]] of corners.entries()) {
    const [endX, endY] = corners[(side + 1) % corners.length];
    const length = Math.hypot(endX - x, endY - y);
    const dx = (endX - x) / length;
    const dy = (endY - y) / length;
    if (sides.includes(side)) {
      if (style === 'stamp' && !opening) {
        const count = Math.max(1, Math.min(512, Math.round(length / 7)));
        const pitch = length / count;
        const depth = Math.min(width * 0.65, pitch * 0.72);
        for (let index = 0; index < count; index++) {
          const middle = (index + 0.5) * pitch;
          const end = (index + 1) * pitch;
          path.quadraticCurveTo(x + dx * middle - dy * depth, y + dy * middle + dx * depth,
            x + dx * end, y + dy * end);
        }
      } else if (style !== 'stamp') {
        const steps = Math.min(768, Math.ceil(length / 0.9));
        let seed = (side + 1) * 1297;
        for (let index = 1; index < steps; index++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          const distance = length * index / steps;
          const wave = Math.sin(distance * 0.17 + side) + 0.55 * Math.sin(distance * 0.53);
          const grain = (seed / 4294967296 - 0.5) * 0.2;
          const offset = width * ((opening ? 0.05 : 0.26) + wave * (opening ? 0.09 : 0.11) + grain);
          const depth = Math.max(opening ? -width * 0.2 : 0, offset) *
            Math.min(1, distance / 2, (length - distance) / 2);
          path.lineTo(x + dx * distance - dy * depth, y + dy * distance + dx * depth);
        }
      }
    }
    path.lineTo(endX, endY);
  }
  path.closePath();
  return path;
}

export function drawFrame(ctx: CanvasRenderingContext2D, layer: Frame, image?: Media, guides?: Guides, tone = '#84939c') {
  const box = frameMediaBox(layer, 0);
  const { x, y, w, h } = box;
  const aperture = frameAperture(layer);
  const paperWidth = Math.min(layer.borderWidth ?? 0, w / 4, h / 4);
  const paper = !aperture && paperWidth > 0 ? layer.paperEdge : undefined;
  ctx.save();
  if (paper) {
    const opening = paperOutline(box, paper, paperWidth, true);
    if (image || layer.fill || guides) {
      const border = paperOutline(box, paper, paperWidth, false);
      border.addPath(opening);
      ctx.save();
      ctx.clip(border, 'evenodd');
      ctx.translate(x, y);
      drawFill(ctx, { color: layer.border ?? '#f9f4e8', texture: 'cotton', intensity: 0.85 }, { x: 0, y: 0, w, h });
      ctx.restore();
    }
    ctx.clip(opening);
  } else {
    ctx.beginPath();
    if (aperture) {
      for (const [vertexX, vertexY] of aperture) ctx.lineTo(vertexX, vertexY);
      ctx.closePath();
    } else {
      ctx.rect(x, y, w, h);
    }
    ctx.clip();
  }
  if (layer.fill) drawFill(ctx, layer.fill, box);
  if (image) {
    drawFrameImage(ctx, layer, image);
  } else if (guides && (!layer.fill || layer.photoId)) {
    const missing = layer.photoId && guides.missing.has(layer.photoId);
    if (guides.gallery) {
      const gradient = ctx.createLinearGradient(x, y, x + w, y + h);
      gradient.addColorStop(0, tone);
      gradient.addColorStop(1, '#3f4a53');
      ctx.fillStyle = gradient;
    } else {
      ctx.fillStyle = missing ? '#e4c3b2' : '#dedbd1';
    }
    ctx.fillRect(x, y, w, h);
    const visible = Math.min(w, layer.x + layerWidth(layer) - x);
    if (!guides.gallery && visible > 0) {
      const unit = 1 / (guides.scale ?? 1);
      if (!layer.photoId) {
        const inset = aperture ? 0 : Math.min(layer.borderWidth ?? 0, visible / 4, h / 4);
        drawEmptyFrame(ctx, { x: x + inset, y: y + inset, w: visible - 2 * inset, h: h - 2 * inset }, unit);
      } else if (visible > 54 * unit && h > 34 * unit) {
        ctx.fillStyle = missing ? '#49362e' : guideInk;
        ctx.font = `${12 * unit}px -apple-system, "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(missing ? 'Missing original' : 'Loading…', x + visible / 2, y + h / 2, visible - 12);
      }
    }
  }
  ctx.restore();
  const artwork = layer.artworkId ? cameraArtwork.get(layer.artworkId) : undefined;
  if (artwork) ctx.drawImage(artwork, layer.x, layer.y, layer.w, layer.h);
  if (!paper && layer.borderWidth && layer.border) {
    const inset = Math.min(layer.borderWidth, layer.w / 2, layer.h / 2);
    ctx.strokeStyle = layer.border;
    ctx.lineWidth = inset;
    ctx.strokeRect(layer.x + inset / 2, layer.y + inset / 2, layer.w - inset, layer.h - inset);
  }
}

export function drawPaperSticker(ctx: CanvasRenderingContext2D, style: NonNullable<Extract<Layer, { kind: 'paper-tape' }>['style']>, { x, y, w, h }: Rect) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w, h);
  ctx.fillStyle = 'rgba(202, 167, 117, 0.84)';
  ctx.beginPath();
  ctx.moveTo(0.02, 0.2);
  ctx.lineTo(1, 0);
  ctx.lineTo(0.96, 0.35);
  ctx.lineTo(1, 0.68);
  ctx.lineTo(0.97, 0.83);
  ctx.lineTo(0, 1);
  ctx.lineTo(0.04, 0.65);
  ctx.closePath();
  if (style === 'mark') {
    ctx.beginPath();
    ctx.moveTo(0, 0.6);
    ctx.quadraticCurveTo(0.5, 0.95, 1, 0.35);
    ctx.lineWidth = 0.08;
    ctx.strokeStyle = '#7f4c41';
    ctx.stroke();
  } else if (style === 'corner') {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(1, 0);
    ctx.lineTo(0, 1);
    ctx.fill();
  } else {
    if (style === 'scrap' || style === 'label') ctx.fillStyle = style === 'scrap' ? '#e6d1ab' : '#b8816e';
    ctx.fill();
  }
  ctx.restore();
}

export function renderSlide(
  canvas: HTMLCanvasElement, composition: Composition, slide: number,
  imageFor: (id: string) => Media | undefined, guides?: Guides,
) {
  const ctx = canvas.getContext('2d')!;
  const height = slideHeight(composition);
  const slideWidth = compositionSlideWidth(composition);
  const start = slide * slideWidth;
  ctx.setTransform(canvas.width / slideWidth, 0, 0, canvas.height / height, -start * canvas.width / slideWidth, 0);
  ctx.imageSmoothingQuality = 'high';
  const slideBox = { x: start, y: 0, w: slideWidth, h: height };
  drawFill(ctx, composition.background, slideBox, { x: 0, y: 0, w: slideWidth * composition.count, h: height });
  const fill = composition.slides[slide];
  if (fill) drawFill(ctx, fill, slideBox);

  const galleryColors = ['#84939c', '#ac8776', '#7c8b80', '#b6a491', '#646f7b', '#a9afb2'];
  const placements = composition.layers.flatMap<{ layer: Exclude<Layer, Grid>; grid?: Grid }>(layer => layer.kind === 'grid'
    ? gridFrames(layer).map(frame => ({ layer: frame, grid: layer }))
    : [{ layer }]);
  for (const [index, { layer: original, grid }] of placements.entries()) {
    const adjustment = guides?.adjustment;
    const layer = original.kind === 'frame' && adjustment?.id === original.id
      ? { ...original, crop: adjustment.crop }
      : original;
    if (!layerIntersectsSlide(layer, slide, slideWidth, grid)) continue;
    const { x, y, w, h } = layer;
    ctx.save();
    if (grid?.rotation) {
      ctx.translate(grid.x + grid.w / 2, grid.y + grid.h / 2);
      ctx.rotate(grid.rotation);
      ctx.translate(-grid.x - grid.w / 2, -grid.y - grid.h / 2);
    }
    if (layer.rotation) {
      ctx.translate(x + w / 2, y + h / 2);
      ctx.rotate(layer.rotation);
      ctx.translate(-x - w / 2, -y - h / 2);
    }
    if (layer.visibleWidth !== undefined) {
      ctx.beginPath();
      ctx.rect(x, y, layerWidth(layer), h);
      ctx.clip();
    }
    if (layer.kind === 'paper-tape') {
      drawPaperSticker(ctx, layer.style ?? 'tape', layer);
    } else if (layer.kind === 'text') {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      if (layer.paperLabel) {
        ctx.fillStyle = '#d3b98c';
        ctx.fillRect(x, y, w, h);
        ctx.translate(5, 3);
      }
      ctx.globalAlpha = layer.opacity ?? 1;
      ctx.fillStyle = layer.color;
      const font = layer.font ?? (layer.serif ? 'serif' : 'sans');
      ctx.font = `${layer.size}px ${{ handwritten: 'cursive', serif: 'Georgia, serif', sans: 'Arial, sans-serif' }[font]}`;
      ctx.textAlign = layer.align ?? 'left';
      const anchor = ctx.textAlign === 'center' ? x + w / 2 : ctx.textAlign === 'right' ? x + w : x;
      ctx.textBaseline = 'top';
      const lines = layer.text.split('\n');
      for (const [line, value] of lines.entries()) ctx.fillText(value, anchor, y + line * layer.size * 1.12, w);
      ctx.restore();
    } else if (layer.kind === 'catalog-sticker') {
      const artwork = assetImage(layer.assetId);
      if (artwork) ctx.drawImage(artwork, x, y, w, h);
    } else if (layer.kind === 'decorative-frame') {
      drawDecorativeFrame(ctx, layer, imageFor, guides);
    } else {
      const image = layer.photoId ? imageFor(layer.photoId) : undefined;
      drawFrame(ctx, layer, image, guides, galleryColors[index % galleryColors.length]);
    }
    if (guides && guides.active === layer.id) {
      const unit = 1 / (guides.scale ?? 1);
      const media = layer.kind === 'frame' && layer.photoId ? imageFor(layer.photoId) : undefined;
      if (adjustment?.mode === 'crop' && layer.kind === 'frame' && media) {
        drawCropSelection(ctx, layer, media, unit);
      } else if (adjustment) drawEditorSelection(ctx, { x, y, w: layerWidth(layer), h }, unit);
    }
    ctx.restore();
  }
}

export async function jpegSlide(composition: Composition, slide: number, images: Map<string, Media>) {
  await loadCompositionAssets(composition);
  const canvas = document.createElement('canvas');
  const { width, height } = slideSize(composition);
  canvas.width = width;
  canvas.height = height;
  renderSlide(canvas, composition, slide, (id) => images.get(id));
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new Error('Could not encode the slide.')), 'image/jpeg', 0.94,
  ));
}
