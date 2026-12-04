import { compositionSlideWidth, editGeometry, layerAspectRatio, layerWidth, rotatePoint, slideHeight } from './project.ts';
import type { Composition, Layer, Rect } from './project.ts';
import { slideSnapping } from './slide-snap.ts';
import type { SlideAlignments } from './slide-snap.ts';

type Point = Pick<Rect, 'x' | 'y'>;
type ResizeHandle = { dx: number; dy: number };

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

export function compositionGesture(
  composition: Composition, original: Layer, start: Point, localStart: Point, scale: number, resize?: ResizeHandle,
) {
  const snap = (original.kind === 'frame' || original.kind === 'grid' || original.kind === 'decorative-frame')
    && (original.rotation ?? 0) % (2 * Math.PI) === 0
    ? slideSnapping(compositionSlideWidth(composition), slideHeight(composition), composition.count, scale, resize)
    : undefined;
  const proportional = !!(snap && resize && layerAspectRatio(original) !== undefined);

  return (dx: number, dy: number) => {
    let layer = { ...original };
    let guides: SlideAlignments = {};
    if (resize) {
      const local = rotatePoint(original, start.x + dx, start.y + dy, -(original.rotation ?? 0));
      const directionX = Math.sign(resize.dx);
      const directionY = Math.sign(resize.dy);
      layer = resizedLayer(composition, original, resize, {
        w: directionX ? layerWidth(original) + directionX * (local.x - localStart.x) : undefined,
        h: directionY ? original.h + directionY * (local.y - localStart.y) : undefined,
      });
      if (snap) {
        const raw = visibleBox(layer);
        guides = snap(raw, ({ x, y }) => {
          if (x || y) {
            layer = resizedLayer(composition, original, resize, {
              w: directionX && (!proportional || x) ? raw.w + directionX * (x?.offset ?? 0) : undefined,
              h: directionY && (!proportional || y) ? raw.h + directionY * (y?.offset ?? 0) : undefined,
            });
          }
          return visibleBox(layer);
        }, proportional);
      }
    } else {
      const position = { x: original.x + dx, y: original.y + dy };
      if (snap) {
        guides = snap({ ...visibleBox(original), ...position }, ({ x, y }) => {
          editGeometry(composition, layer, { x: position.x + (x?.offset ?? 0), y: position.y + (y?.offset ?? 0) });
          return visibleBox(layer);
        });
      } else {
        editGeometry(composition, layer, position);
      }
    }

    return { layer, guides };
  };
}
