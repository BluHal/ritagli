import { mediaDimensions } from './video';
import type { Media } from './video';
import { gridGeometry } from './grid';
import { containingGrid, decorativeParent, decorativeSlots, defaultCrop, editGeometry, findLayer, gridFrames, layerAspectRatio, layerWidth, loadCompositionAssets, rotatePoint, slideHeight, compositionSlideWidth } from './project';
import type { Composition, Fill, Layer, Rect } from './project';
import { cropEditor, drawEditorSelection, frameMediaBox, frameMediaRotation, mediaCrop, mediaSlotPath, rectHandles, renderSlide, rotationHandle } from './render';
import type { Guides, MediaAdjustment } from './render';
import { slideSnapping } from './slide-snap';
import type { SlideAlignments } from './slide-snap';

interface FilmOptions {
  composition: Composition;
  images: ReadonlyMap<string, Media>;
  slide: number;
  size: number;
  slideChanged: (index: number) => void;
}

interface StudioActions extends FilmOptions {
  overview: boolean;
  readOnly: boolean;
  missing: Set<string>;
  active?: string;
  adjustment?: MediaAdjustment;
  cropBoundsChanged: () => void;
  viewportChanged: () => void;
  dragChanged: (dragging: boolean) => void;
  select: (layer?: Layer) => void;
  pick: (id: string) => void;
  commit: () => void;
}

export function gallery(composition: Composition) {
  const strip = document.createElement('div');
  strip.className = 'gallery-strip';
  for (let index = 0; index < Math.min(composition.count, 4); index++) {
    const canvas = document.createElement('canvas');
    canvas.width = 120;
    canvas.height = Math.max(1, Math.round(120 * slideHeight(composition) / compositionSlideWidth(composition)));
    canvas.setAttribute('aria-hidden', 'true');
    renderSlide(canvas, composition, index, () => undefined, { missing: new Set(), gallery: true });
    strip.append(canvas);
  }
  void loadCompositionAssets(composition).then(() => {
    if (!strip.isConnected) return;
    [...strip.querySelectorAll('canvas')].forEach((canvas, index) =>
      renderSlide(canvas, composition, index, () => undefined, { missing: new Set(), gallery: true }));
  });
  return strip;
}

export function fillStyle(fill: Fill | undefined) {
  return fill?.color ?? '#efebe1';
}

function mountFilm(host: HTMLElement, { composition, images, size: width, slide }: FilmOptions, guides?: () => Guides) {
  const height = slideHeight(composition);
  const scale = width / compositionSlideWidth(composition);
  const track = document.createElement('div');
  track.className = 'film';
  track.style.setProperty('--slide-width', `${width}px`);
  host.replaceChildren(track);
  host.dataset.slideWidth = String(width);
  const canvases = new Map<HTMLCanvasElement, number>();
  const visible = new Set<HTMLCanvasElement>();

  function paintCanvas(canvas: HTMLCanvasElement) {
    renderSlide(canvas, composition, canvases.get(canvas)!, id => images.get(id), guides?.());
  }

  let animation = 0;
  function redraw() {
    if (animation) return;
    animation = requestAnimationFrame(() => {
      animation = 0;
      for (const canvas of visible) paintCanvas(canvas);
    });
  }

  const observation = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const canvas = entry.target as HTMLCanvasElement;
      if (entry.isIntersecting) {
        visible.add(canvas);
        paintCanvas(canvas);
      } else {
        visible.delete(canvas);
        canvas.width = canvas.width;
      }
    }
  }, { root: host, rootMargin: guides ? '40px' : '0px 100%' });

  const pixelRatio = Math.min(2, devicePixelRatio || 1);
  for (let index = 0; index < composition.count; index++) {
    const panel = document.createElement('section');
    panel.className = 'slide-panel';
    panel.setAttribute('aria-label', `Slide ${index + 1}`);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * scale * pixelRatio);
    canvas.style.height = `${height * scale}px`;
    panel.append(canvas);
    track.append(panel);
    canvases.set(canvas, index);
    if (!guides && Math.abs(index - slide) <= 1) paintCanvas(canvas);
    observation.observe(canvas);
  }

  function dispose() {
    cancelAnimationFrame(animation);
    observation.disconnect();
  }

  return { track, scale, redraw, dispose };
}

export function preview(host: HTMLElement, options: FilmOptions) {
  // Rendering grid cells updates their derived geometry. Give Preview its own Composition.
  const composition = structuredClone(options.composition);
  const film = mountFilm(host, { ...options, composition });
  const { size: width, slideChanged } = options;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const threshold = Math.min(32, width / 4);
  let slide = options.slide;
  let pointer: { id: number; x: number; left: number } | undefined;
  let settle: ReturnType<typeof setTimeout> | undefined;
  let wheelDelta = 0;
  const events = new AbortController();
  const listener = { signal: events.signal };
  const clampOffset = (offset: number) => Math.max(-width, Math.min(width, offset));

  function go(index: number, smooth = true) {
    clearTimeout(settle);
    settle = undefined;
    wheelDelta = 0;
    slide = Math.max(0, Math.min(composition.count - 1, index));
    host.scrollTo({ left: slide * width, behavior: smooth && !reducedMotion.matches ? 'smooth' : 'instant' });
    slideChanged(slide);
  }

  host.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || pointer) return;
    clearTimeout(settle);
    settle = undefined;
    wheelDelta = 0;
    pointer = { id: event.pointerId, x: event.clientX, left: host.scrollLeft };
    host.scrollTo({ left: pointer.left, behavior: 'instant' });
    host.setPointerCapture(event.pointerId);
    host.classList.add('dragging');
  }, listener);

  host.addEventListener('pointermove', (event) => {
    if (pointer?.id !== event.pointerId) return;
    host.scrollLeft = pointer.left + clampOffset(pointer.x - event.clientX);
  }, listener);

  function finishDrag(event: PointerEvent) {
    if (pointer?.id !== event.pointerId) return;
    const distance = pointer.x - event.clientX;
    pointer = undefined;
    host.classList.remove('dragging');
    go(slide + (event.type === 'pointerup' && Math.abs(distance) >= threshold ? Math.sign(distance) : 0));
  }

  host.addEventListener('pointerup', finishDrag, listener);
  host.addEventListener('pointercancel', finishDrag, listener);
  host.addEventListener('lostpointercapture', finishDrag, listener);

  host.addEventListener('wheel', (event) => {
    if (event.ctrlKey) return;
    const delta = Math.abs(event.deltaX) >= Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (!delta) return;
    event.preventDefault();
    if (pointer) return;
    let distance = delta;
    if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) distance *= 16;
    if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) distance *= width;
    wheelDelta = clampOffset(wheelDelta + distance);
    host.scrollLeft = slide * width + wheelDelta;
    clearTimeout(settle);
    settle = setTimeout(() => go(slide + (Math.abs(wheelDelta) >= threshold ? Math.sign(wheelDelta) : 0)), 130);
  }, { ...listener, passive: false });

  go(slide, false);
  return {
    redraw: film.redraw,
    step: (direction: number) => { if (!pointer) go(slide + direction); },
    dispose: () => {
      clearTimeout(settle);
      events.abort();
      film.dispose();
    },
  };
}

function resizeCursor(dx: number, dy: number, rotation = 0) {
  const axis = Math.round((Math.atan2(dy, dx) + rotation) / (Math.PI / 4));
  return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][(axis % 4 + 4) % 4];
}

function resizedLayer(composition: Composition, original: Layer, handle: { dx: number; dy: number }, size: Partial<Rect>) {
  const width = layerWidth(original);
  const anchorX = 0.5 - handle.dx;
  const anchorY = 0.5 - handle.dy;
  const angle = original.rotation ?? 0;
  const anchor = rotatePoint(original, original.x + width * anchorX, original.y + original.h * anchorY, angle);
  const resized = { ...original };
  editGeometry(composition, resized, size);
  const displaced = rotatePoint(resized, resized.x + layerWidth(resized) * anchorX, resized.y + resized.h * anchorY, angle);
  editGeometry(composition, resized, { x: resized.x + anchor.x - displaced.x, y: resized.y + anchor.y - displaced.y });
  return resized;
}

function visibleBox(layer: Layer): Rect {
  return { x: layer.x, y: layer.y, w: layerWidth(layer), h: layer.h };
}

function drawSnapGuides(ctx: CanvasRenderingContext2D, guides: SlideAlignments, width: number, height: number, unit: number) {
  const path = new Path2D();
  if (guides.x) {
    path.moveTo(guides.x.position, 0);
    path.lineTo(guides.x.position, height);
  }
  if (guides.y) {
    path.moveTo(0, guides.y.position);
    path.lineTo(width, guides.y.position);
  }
  ctx.strokeStyle = '#173831';
  ctx.lineWidth = 3 * unit;
  ctx.stroke(path);
  ctx.strokeStyle = '#bcddd0';
  ctx.lineWidth = unit;
  ctx.stroke(path);
}

export function studio(host: HTMLElement, actions: StudioActions) {
  const { composition, images, missing, size: width } = actions;
  const slideWidth = compositionSlideWidth(composition);
  const height = slideHeight(composition);
  let snapGuides: SlideAlignments = {};
  const { track, scale, redraw: redrawFilm, dispose } = mountFilm(host, actions, actions.readOnly ? undefined : () => ({
    missing, active: actions.active, adjustment: actions.adjustment, scale: width / compositionSlideWidth(composition),
  }));
  const overlay = actions.readOnly ? undefined : document.createElement('canvas');
  if (overlay) {
    overlay.className = 'selection-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    host.after(overlay);
  }

  function paintSelection() {
    if (!overlay) return;
    const ctx = overlay.getContext('2d')!;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const width = Math.round(host.clientWidth * dpr);
    const height = Math.round(host.clientHeight * dpr);
    if (overlay.width !== width || overlay.height !== height) {
      overlay.width = width;
      overlay.height = height;
    }
    overlay.style.width = `${host.clientWidth}px`;
    overlay.style.height = `${host.clientHeight}px`;
    ctx.resetTransform();
    ctx.clearRect(0, 0, width, height);
    const selected = findLayer(composition, actions.active);
    if (!selected || actions.adjustment || host.querySelector('.canvas-caption')) return;
    const artboard = track.querySelector('canvas')!.getBoundingClientRect();
    const viewport = host.getBoundingClientRect();
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, (artboard.left - viewport.left) * dpr, (artboard.top - viewport.top) * dpr);
    const standalone = composition.layers.includes(selected);
    const pivot = selected.kind === 'frame' ? containingGrid(composition, selected) : undefined;
    if (!standalone && !pivot) return;
    const transform = pivot ?? selected;
    const cx = transform.x + transform.w / 2;
    const cy = transform.y + transform.h / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(transform.rotation ?? 0);
    ctx.translate(-cx, -cy);
    drawEditorSelection(ctx, { ...selected, w: layerWidth(selected) }, 1 / scale, standalone);
    ctx.restore();
    if (snapGuides.x || snapGuides.y) {
      drawSnapGuides(ctx, snapGuides, slideWidth * composition.count, height, 1 / scale);
    }
  }

  function redraw() {
    redrawFilm();
    paintSelection();
  }

  function point(clientX: number, clientY: number) {
    const bounds = track.querySelector('canvas')?.getBoundingClientRect();
    return bounds ? { x: (clientX - bounds.left) / scale, y: (clientY - bounds.top) / scale } : { x: -1, y: -1 };
  }

  const hitContext = document.createElement('canvas').getContext('2d')!;

  function hit(clientX: number, clientY: number, cells = true): Layer | undefined {
    if (actions.readOnly) return;
    const { x, y } = point(clientX, clientY);
    const layer = composition.layers.findLast(layer => {
      const local = rotatePoint(layer, x, y, -(layer.rotation ?? 0));
      return local.x >= layer.x && local.y >= layer.y && local.x <= layer.x + layerWidth(layer) && local.y <= layer.y + layer.h;
    });
    if (layer?.kind === 'decorative-frame' && cells) {
      const local = rotatePoint(layer, x, y, -(layer.rotation ?? 0));
      return decorativeSlots(layer).find(({ frame, slot }) =>
        hitContext.isPointInPath(mediaSlotPath(slot, frame), local.x, local.y))?.frame ?? layer;
    }
    if (layer?.kind !== 'grid' || !cells) return layer;
    const local = rotatePoint(layer, x, y, -(layer.rotation ?? 0));
    return gridFrames(layer).find(cell => local.x >= cell.x && local.y >= cell.y &&
      local.x <= cell.x + layerWidth(cell) && local.y <= cell.y + cell.h) ?? layer;
  }

  function go(index: number, smooth = true) {
    const slide = Math.max(0, Math.min(composition.count - 1, index));
    const animate = !actions.overview && smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    host.scrollTo({ left: actions.overview ? 0 : width * slide, behavior: animate ? 'smooth' : 'instant' });
    actions.slideChanged(slide);
  }

  let slide = actions.slide;
  host.onscroll = () => {
    paintSelection();
    actions.viewportChanged();
    if (actions.overview) return;
    const index = Math.max(0, Math.min(composition.count - 1, Math.round(host.scrollLeft / width)));
    if (slide !== index) {
      slide = index;
      actions.slideChanged(index);
    }
  };

  function canvasInteraction(event: PointerEvent) {
    const start = point(event.clientX, event.clientY);
    const selected = findLayer(composition, actions.active);
    const adjustment = actions.adjustment;
    const draft = adjustment && selected?.kind === 'frame' && selected.id === adjustment.id
      ? { ...selected, crop: adjustment.crop }
      : undefined;
    const selectedMedia = draft?.photoId ? images.get(draft.photoId) : undefined;
    const cropView = adjustment?.mode === 'crop' && draft && selectedMedia ? cropEditor(draft, selectedMedia) : undefined;
    const cropParent = selected?.kind === 'frame'
      ? decorativeParent(composition, selected.id) ?? containingGrid(composition, selected) ?? selected : selected;
    const cropPoint = cropParent ? rotatePoint(cropParent, start.x, start.y, -(cropParent.rotation ?? 0)) : start;
    const handle = cropView && rectHandles(cropView.selection)
      .find(handle => Math.hypot(cropPoint.x - handle.x, cropPoint.y - handle.y) <= 11);
    const grid = selected?.kind === 'grid' ? selected : undefined;
    const box = selected && !adjustment && composition.layers.includes(selected) ? { ...selected, w: layerWidth(selected) } : undefined;
    const near = ({ x, y }: Pick<Rect, 'x' | 'y'>) => Math.hypot(cropPoint.x - x, cropPoint.y - y);
    const resize = box && rectHandles(box).reduce<ReturnType<typeof rectHandles>[number] | undefined>(
      (nearest, handle) => near(handle) <= 6 / scale && (!nearest || near(handle) < near(nearest)) ? handle : nearest, undefined);
    const rotate = box && near(rotationHandle(box, 1 / scale)) <= 6 / scale && !resize;
    const divider = grid && gridGeometry(grid.layout, grid.dividers).dividers.find(divider => {
      const x = grid.x + divider.x * grid.w / 100;
      const y = grid.y + divider.y * grid.h / 100;
      return divider.axis === 'x'
        ? Math.abs(cropPoint.x - x) < 7 && cropPoint.y >= y && cropPoint.y <= y + divider.height * grid.h / 100
        : Math.abs(cropPoint.y - y) < 7 && cropPoint.x >= x && cropPoint.x <= x + divider.width * grid.w / 100;
    });
    if (adjustment && (!draft || !selectedMedia || (!handle && (
      cropPoint.x < draft.x || cropPoint.x > draft.x + layerWidth(draft) ||
      cropPoint.y < draft.y || cropPoint.y > draft.y + draft.h
    )))) return;
    const target = draft ?? (divider || resize || rotate ? selected : hit(event.clientX, event.clientY, !event.shiftKey));
    const layer = draft ?? decorativeParent(composition, target?.id) ?? target;
    const movable = layer && (layer.kind !== 'frame' || composition.layers.includes(layer));
    const cursor = rotate ? 'grab'
      : resize ? resizeCursor(resize.dx, resize.dy, selected?.rotation)
      : divider ? resizeCursor(divider.axis === 'x' ? 1 : 0, divider.axis === 'y' ? 1 : 0, grid?.rotation)
      : handle ? resizeCursor(handle.dx, handle.dy, cropParent?.rotation)
      : adjustment ? 'grab'
      : target?.kind === 'frame' && (!target.photoId || !movable) ? 'pointer'
      : movable ? 'move' : 'default';
    return { start, adjustment, selectedMedia, cropView, cropParent, cropPoint, handle, grid, divider, target, layer, resize, rotate, cursor };
  }

  function updateCursor(event: PointerEvent) {
    const interaction = actions.readOnly ? undefined : canvasInteraction(event);
    host.style.cursor = event.target instanceof HTMLCanvasElement || interaction?.resize || interaction?.rotate
      ? interaction?.cursor ?? '' : '';
  }
  host.onpointermove = updateCursor;
  host.onpointerleave = () => { if (!host.onpointerup) host.style.cursor = ''; };

  host.onpointerdown = (down) => {
    if (actions.readOnly || down.button !== 0 || host.onpointerup || host.querySelector('.canvas-caption')) return;
    const interaction = canvasInteraction(down);
    if (!interaction || (!(down.target instanceof HTMLCanvasElement) && !interaction.resize && !interaction.rotate)) return;
    down.preventDefault();
    const { start, adjustment, selectedMedia, cropView, cropParent, cropPoint, handle, grid, divider,
      target, layer, resize, rotate, cursor } = interaction;
    const old = layer ? structuredClone(layer) : undefined;
    const snap = old && !adjustment && !rotate && (!divider || resize)
      && (old.kind === 'frame' || old.kind === 'grid' || old.kind === 'decorative-frame')
      && (old.rotation ?? 0) % (2 * Math.PI) === 0
      ? slideSnapping(slideWidth, height, composition.count, scale, resize)
      : undefined;
    const proportional = Boolean(snap && resize && old && layerAspectRatio(old) !== undefined);
    const rotationAngle = (x: number, y: number, box: Rect) => Math.atan2(y - box.y - box.h / 2, x - box.x - box.w / 2);
    const initialSelection = actions.active;
    let moved = false;
    host.setPointerCapture(down.pointerId);
    host.onpointermove = (event) => {
      if (event.pointerId !== down.pointerId || adjustment !== actions.adjustment) return;
      const dx = (event.clientX - down.clientX) / scale;
      const dy = (event.clientY - down.clientY) / scale;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      if (!moved && layer) {
        actions.dragChanged(true);
        host.style.cursor = rotate || (adjustment && !handle) ? 'grabbing' : cursor === 'pointer' ? 'move' : cursor;
      }
      moved = true;
      if (!layer || !old) return;
      if (divider && grid && !resize && !rotate) {
        const local = rotatePoint(grid, start.x + dx, start.y + dy, -(grid.rotation ?? 0));
        const step = divider.axis === 'x' ? (local.x - cropPoint.x) * 100 / grid.w : (local.y - cropPoint.y) * 100 / grid.h;
        grid.dividers[divider.id] = Math.max(divider.min, Math.min(divider.max, divider.value + step / divider.length));
        redraw();
        return;
      }
      if (layer.kind === 'frame' && !composition.layers.includes(layer) && !adjustment) return;
      actions.active = layer.id;
      if (adjustment && old.kind === 'frame') {
        const image = selectedMedia;
        if (image) {
          const { width, height } = mediaDimensions(image);
          const { source, destination } = mediaCrop(old, width, height);
          const pivot = cropParent ?? old;
          const local = rotatePoint(pivot, start.x + dx, start.y + dy, -(pivot.rotation ?? 0));
          const deltaX = local.x - cropPoint.x;
          const deltaY = local.y - cropPoint.y;
          const limit = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
          if (handle && cropView) {
            const x1 = source.x / width;
            const y1 = source.y / height;
            const x2 = x1 + source.w / width;
            const y2 = y1 + source.h / height;
            const min = Math.min(0.025, (x2 - x1) / 2, (y2 - y1) / 2);
            const left = handle.dx < 0 ? limit(x1 + deltaX / cropView.image.w, 0, x2 - min) : x1;
            const right = handle.dx > 0 ? limit(x2 + deltaX / cropView.image.w, x1 + min, 1) : x2;
            const top = handle.dy < 0 ? limit(y1 + deltaY / cropView.image.h, 0, y2 - min) : y1;
            const bottom = handle.dy > 0 ? limit(y2 + deltaY / cropView.image.h, y1 + min, 1) : y2;
            adjustment.crop.bounds = { x: left, y: top, w: right - left, h: bottom - top };
            delete adjustment.crop.ratio;
            redraw();
            return;
          }
          const box = frameMediaBox(old);
          const overflowX = destination.w * (old.crop.bounds?.w ?? 1) * width / source.w - box.w;
          const overflowY = destination.h * (old.crop.bounds?.h ?? 1) * height / source.h - box.h;
          const angle = adjustment.mode === 'reframe' ? frameMediaRotation(old) : 0;
          const dragX = deltaX * Math.cos(angle) + deltaY * Math.sin(angle);
          const dragY = deltaY * Math.cos(angle) - deltaX * Math.sin(angle);
          adjustment.crop.x = limit(old.crop.x - dragX / Math.max(1, overflowX), 0, 1);
          adjustment.crop.y = limit(old.crop.y - dragY / Math.max(1, overflowY), 0, 1);
        }
      } else if (resize) {
        const local = rotatePoint(old, start.x + dx, start.y + dy, -(old.rotation ?? 0));
        const directionX = Math.sign(resize.dx);
        const directionY = Math.sign(resize.dy);
        let resized = resizedLayer(composition, old, resize, {
          w: directionX ? layerWidth(old) + directionX * (local.x - cropPoint.x) : undefined,
          h: directionY ? old.h + directionY * (local.y - cropPoint.y) : undefined,
        });
        if (snap) {
          const raw = visibleBox(resized);
          snapGuides = snap(raw, ({ x, y }) => {
            if (x || y) {
              resized = resizedLayer(composition, old, resize, {
                w: directionX && (!proportional || x) ? raw.w + directionX * (x?.offset ?? 0) : undefined,
                h: directionY && (!proportional || y) ? raw.h + directionY * (y?.offset ?? 0) : undefined,
              });
            }
            return visibleBox(resized);
          }, proportional);
        }
        const { x, y, w, h, visibleWidth } = resized;
        Object.assign(layer, { x, y, w, h });
        if (visibleWidth === undefined) delete layer.visibleWidth;
        else layer.visibleWidth = visibleWidth;
      } else if (rotate) {
        const delta = rotationAngle(start.x + dx, start.y + dy, old) - rotationAngle(start.x, start.y, old);
        layer.rotation = ((old.rotation ?? 0) + delta) % (2 * Math.PI);
      } else {
        const position = { x: old.x + dx, y: old.y + dy };
        if (snap) {
          snapGuides = snap({ ...visibleBox(old), ...position }, ({ x, y }) => {
            editGeometry(composition, layer, { x: position.x + (x?.offset ?? 0), y: position.y + (y?.offset ?? 0) });
            return visibleBox(layer);
          });
        } else {
          editGeometry(composition, layer, position);
        }
      }
      redraw();
    };

    const release = (event: PointerEvent) => {
      if (event.pointerId !== down.pointerId) return;
      host.onpointerup = host.onpointercancel = host.onlostpointercapture = null;
      host.onpointermove = updateCursor;
      host.style.cursor = '';
      if (snapGuides.x || snapGuides.y) {
        snapGuides = {};
        paintSelection();
      }
      if (moved && layer) actions.dragChanged(false);
      if (host.hasPointerCapture(event.pointerId)) host.releasePointerCapture(event.pointerId);
      if (adjustment) {
        if (event.type !== 'pointerup' && old?.kind === 'frame') {
          adjustment.crop = old.crop;
          redraw();
        }
        if (handle && moved && adjustment === actions.adjustment) actions.cropBoundsChanged();
        return;
      }
      if (event.type !== 'pointerup') {
        if (moved && layer && old) {
          Object.assign(layer, old);
          if (old.rotation === undefined) delete layer.rotation;
          if (old.visibleWidth === undefined) delete layer.visibleWidth;
        }
        actions.active = initialSelection;
        redraw();
        return;
      }
      actions.select(moved ? layer : target);
      if (moved && layer) actions.commit();
      if (!moved && !resize && !rotate && target?.kind === 'frame' && !target.photoId) actions.pick(target.id);
    };
    host.onpointerup = host.onpointercancel = host.onlostpointercapture = release;
  };

  go(slide, false);
  paintSelection();
  return {
    redraw, go, hit,
    dispose: () => {
      host.onpointerdown = host.onpointermove = host.onpointerup = host.onpointercancel = host.onpointerleave = host.onlostpointercapture = null;
      host.style.cursor = '';
      overlay?.remove();
      dispose();
    },
    select: (id?: string) => { actions.active = id; redraw(); },
    adjust: (adjustment?: MediaAdjustment) => { actions.adjustment = adjustment; redraw(); },
  };
}

export function addLayer(composition: Composition, slide: number, kind: 'frame' | 'text') {
  const box = { id: crypto.randomUUID(), x: slide * compositionSlideWidth(composition) + 55, y: 80, w: 250, h: 250 };
  const layer: Layer = kind === 'frame' ? { ...box, kind, crop: defaultCrop() } :
    { ...box, kind, h: 56, text: 'New caption', size: 24, color: '#242a2f', serif: true };
  composition.layers.push(layer);
  return layer;
}
