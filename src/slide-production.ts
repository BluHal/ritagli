import { photoImage } from './original-images';
import { mp4Slide, mp4Story } from './motion-export';
import { compositionSlideWidth, loadCompositionAssets, mediaFrames, mediaIntersectsSlide, slideSize } from './project';
import type { Composition, Photo } from './project';
import { jpegSlide, renderSlide } from './render';
import { disposeVideo, isClip, isVideo, openVideo } from './video';
import type { Media } from './video';

interface Originals {
  photos: ReadonlyMap<string, Photo>;
  missing: ReadonlySet<string>;
  refreshMissing: () => Promise<void>;
}

export function slideProduction(composition: Composition, { photos, missing, refreshMissing }: Originals) {
  const size = slideSize(composition);
  const width = compositionSlideWidth(composition);
  const frames = mediaFrames(composition);
  let assets: Promise<unknown> | undefined;
  const loadAssets = () => assets ??= loadCompositionAssets(composition);

  function release(originals: Map<string, Media>, keep?: ReadonlySet<string>) {
    for (const [id, media] of originals) {
      if (keep?.has(id)) continue;
      if (isVideo(media)) disposeVideo(media);
      originals.delete(id);
    }
  }

  async function load(slide: number, originals: Map<string, Media>) {
    const used = new Set(frames.flatMap(frame =>
      frame.photoId && mediaIntersectsSlide(composition, frame, slide, width) ? [frame.photoId] : []));
    release(originals, used);
    for (const id of used) {
      const photo = photos.get(id);
      if (!photo || missing.has(id) || originals.has(id)) continue;
      try {
        originals.set(id, await (isClip(photo) ? openVideo(photo) : photoImage(photo)));
      } catch (error) {
        await refreshMissing();
        if (!missing.has(id)) {
          const message = error instanceof Error ? error.message : String(error);
          throw new Error(`Could not read ${photo.name}. ${message}`);
        }
      }
    }
  }

  function still(slide: number, originals: Map<string, Media>, dimensions = size) {
    const canvas = document.createElement('canvas');
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    renderSlide(canvas, composition, slide, id => originals.get(id));
    return canvas;
  }

  return {
    async previewStill(slide: number, dimensions: { width: number; height: number }) {
      const originals = new Map<string, Media>();
      try {
        await loadAssets();
        await load(slide, originals);
        return still(slide, originals, dimensions);
      } finally {
        release(originals);
      }
    },

    async encode(mode: 'carousel' | 'stories', progress: (slide: number) => void) {
      const originals = new Map<string, Media>();
      let previous: HTMLCanvasElement | undefined;
      const slides: number[][] = [];
      try {
        await Promise.all([refreshMissing(), loadAssets()]);
        for (let slide = 0; slide < composition.count; slide++) {
          progress(slide);
          await load(slide, originals);
          let media: Blob;
          if (mode === 'stories') {
            const current = still(slide, originals);
            media = await mp4Story(current, previous);
            previous = current;
          } else if ([...originals.values()].some(isVideo)) {
            media = await mp4Slide(composition, slide, originals);
          } else {
            media = await jpegSlide(composition, slide, originals);
          }
          slides.push(Array.from(new Uint8Array(await media.arrayBuffer())));
        }
        return slides;
      } finally {
        release(originals);
      }
    },
  };
}
