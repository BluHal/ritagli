export const storyDuration = 4000;
export const storyPanDuration = 700;

/** Draw a portrait viewport over two adjacent rendered slides. */
export function drawStoryFrame(
  canvas: HTMLCanvasElement,
  current: HTMLCanvasElement,
  previous: HTMLCanvasElement | undefined,
  elapsed: number,
) {
  const ctx = canvas.getContext('2d')!;
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  if (!previous || elapsed >= storyPanDuration) {
    ctx.drawImage(current, 0, 0, width, height);
    return;
  }
  const time = Math.max(0, elapsed) / storyPanDuration;
  const offset = Math.round(width * time * time * (3 - 2 * time));
  ctx.drawImage(previous, -offset, 0, width, height);
  if (offset) ctx.drawImage(current, width - offset, 0, width, height);
}

export function storyPreview(
  canvas: HTMLCanvasElement,
  count: number,
  loadSlide: (slide: number) => Promise<HTMLCanvasElement>,
  update: (state: { index: number; playing: boolean; loading: boolean; error?: unknown }) => void,
) {
  const frames = new Map<number, Promise<HTMLCanvasElement>>();
  let index = 0;
  let elapsed = 0;
  let previousTime: number | undefined;
  let animation = 0;
  let playing = false;
  let loading = false;
  let disposed = false;
  let current: HTMLCanvasElement | undefined;
  let previous: HTMLCanvasElement | undefined;

  function load(slide: number) {
    let frame = frames.get(slide);
    if (!frame) {
      frame = loadSlide(slide);
      frames.set(slide, frame);
    }
    return frame;
  }

  function draw() {
    if (current) drawStoryFrame(canvas, current, previous, elapsed);
  }

  function animate(time: number) {
    animation = 0;
    const limit = playing ? storyDuration : storyPanDuration;
    if (previousTime !== undefined) elapsed = Math.min(limit, elapsed + time - previousTime);
    previousTime = time;
    draw();
    if (elapsed < limit) animation = requestAnimationFrame(animate);
    else {
      previousTime = undefined;
      if (playing && index + 1 < count) void go(index + 1, true);
      else {
        playing = false;
        update({ index, playing, loading });
      }
    }
  }

  async function go(slide: number, animatePan: boolean) {
    cancelAnimationFrame(animation);
    animation = 0;
    previousTime = undefined;
    index = slide;
    elapsed = 0;
    loading = true;
    update({ index, playing, loading });
    for (const frame of frames.keys()) {
      if (frame < slide - 2 || frame > slide + 1) frames.delete(frame);
    }
    try {
      const pair = await Promise.all([load(slide), slide > 0 ? load(slide - 1) : undefined]);
      if (disposed || index !== slide) return;
      [current, previous] = pair;
      draw();
      loading = false;
      update({ index, playing, loading });
      if (playing || (animatePan && previous)) animation = requestAnimationFrame(animate);
      if (slide + 1 < count) void load(slide + 1).catch(() => frames.delete(slide + 1));
    } catch (error) {
      if (disposed || index !== slide) return;
      frames.delete(slide);
      frames.delete(slide - 1);
      loading = false;
      playing = false;
      update({ index, playing, loading, error });
    }
  }

  void go(0, false);
  return {
    step(direction: number) {
      const target = index + direction;
      if (!loading && target >= 0 && target < count) void go(target, true);
    },
    toggle() {
      if (loading) return;
      if (playing) {
        playing = false;
        cancelAnimationFrame(animation);
        animation = 0;
        previousTime = undefined;
        update({ index, playing, loading });
      } else {
        playing = true;
        if (elapsed >= storyDuration) void go(0, false);
        else {
          if (!animation) animation = requestAnimationFrame(animate);
          update({ index, playing, loading });
        }
      }
    },
    pause() {
      playing = false;
      cancelAnimationFrame(animation);
      animation = 0;
      previousTime = undefined;
      update({ index, playing, loading });
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(animation);
      frames.clear();
    },
  };
}
