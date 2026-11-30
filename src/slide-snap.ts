import type { Rect } from './project';

export interface SlideAlignment {
  position: number;
  anchor: number;
  center: boolean;
}

interface Candidate extends SlideAlignment {
  offset: number;
  held: boolean;
}

export interface SlideAlignments {
  x?: SlideAlignment;
  y?: SlideAlignment;
}

interface Candidates {
  x?: Candidate;
  y?: Candidate;
}

function compareAlignment(a: Candidate, b: Candidate) {
  return Number(b.held) - Number(a.held)
    || Math.abs(a.offset) - Math.abs(b.offset)
    || Number(a.center) - Number(b.center);
}

function nearestAlignment(start: number, length: number, step: number, count: number, scale: number,
  active?: SlideAlignment, direction?: number) {
  if (direction === 0) return;
  if (active) {
    const offset = active.position - (start + active.anchor * length);
    if (Math.abs(offset) * scale <= 12) return { ...active, offset, held: true };
  }
  const anchors = direction === undefined ? [0, 0.5, 1] : [direction < 0 ? 0 : 1];
  let nearest: Candidate | undefined;
  for (const anchor of anchors) {
    const point = start + anchor * length;
    const centers = direction === undefined ? [anchor === 0.5] : [false, true];
    for (const center of centers) {
      const shift = center ? 0.5 : 0;
      const index = Math.max(0, Math.min(count - Number(center), Math.round(point / step - shift)));
      const position = (index + shift) * step;
      const offset = position - point;
      const candidate = { position, anchor, center, offset, held: false };
      if (Math.abs(offset) * scale <= 6 && (!nearest || compareAlignment(candidate, nearest) < 0)) {
        nearest = candidate;
      }
    }
  }
  return nearest;
}

function landsOn(start: number, length: number, candidate?: SlideAlignment) {
  return candidate && Math.abs(start + candidate.anchor * length - candidate.position) < 1e-7;
}

export function slideSnapping(slideWidth: number, slideHeight: number, count: number, scale: number,
  resize?: { dx: number; dy: number }) {
  let active: SlideAlignments = {};
  return (box: Rect, apply: (candidates: Candidates) => Rect, proportional = false): SlideAlignments => {
    const x = nearestAlignment(box.x, box.w, slideWidth, count, scale, active.x, resize?.dx);
    const y = nearestAlignment(box.y, box.h, slideHeight, 1, scale, active.y, resize?.dy);
    let result: Rect;
    if (proportional && x && y) {
      const preferX = compareAlignment(x, y) <= 0;
      result = apply(preferX ? { x } : { y });
      if (preferX ? !landsOn(result.x, result.w, x) : !landsOn(result.y, result.h, y)) {
        result = apply(preferX ? { y } : { x });
      }
    } else {
      result = apply({ x, y });
    }
    active = {
      x: landsOn(result.x, result.w, x) ? x : undefined,
      y: landsOn(result.y, result.h, y) ? y : undefined,
    };
    return active;
  };
}
