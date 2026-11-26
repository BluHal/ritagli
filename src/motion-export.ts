import { renderSlide } from './render';
import { loadCompositionAssets, slideSize } from './project';
import type { Composition } from './project';
import { isVideo } from './video';
import type { Media } from './video';

export async function mp4Slide(composition: Composition, slide: number, originals: Map<string, Media>) {
  const mimeType = 'video/mp4';
  if (!globalThis.MediaRecorder?.isTypeSupported(mimeType) || !HTMLCanvasElement.prototype.captureStream) {
    throw new Error('This webview cannot encode MP4.');
  }
  await loadCompositionAssets(composition);
  const clips = [...originals.values()].filter(isVideo);
  const duration = Math.max(...clips.map(clip => clip.duration));
  const canvas = document.createElement('canvas');
  const { width, height } = slideSize(composition);
  canvas.width = width;
  canvas.height = height;
  const draw = () => renderSlide(canvas, composition, slide, id => originals.get(id));
  const stream = canvas.captureStream(30);
  let timer: ReturnType<typeof setInterval> | undefined;
  let stopTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8_000_000 });
    const chunks: Blob[] = [];
    const recording = new Promise<Blob>((resolve, reject) => {
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => reject(new Error('MP4 encoding failed.'));
      recorder.onstop = () => {
        const file = new Blob(chunks, { type: mimeType });
        if (file.size) resolve(file);
        else reject(new Error('The encoder returned an empty MP4.'));
      };
    });
    await Promise.all(clips.map(async clip => {
      if (clip.currentTime !== 0) {
        await new Promise<void>(resolve => {
          clip.addEventListener('seeked', () => resolve(), { once: true });
          clip.currentTime = 0;
        });
      }
    }));
    draw();
    recorder.start();
    const playing = Promise.all(clips.map(clip => clip.play()));
    timer = setInterval(draw, 1000 / 30);
    stopTimer = setTimeout(() => { if (recorder.state !== 'inactive') recorder.stop(); }, duration * 1000);
    return await Promise.race([recording, playing.then(() => recording)]);
  } finally {
    clearInterval(timer);
    clearTimeout(stopTimer);
    for (const clip of clips) clip.pause();
    for (const track of stream.getTracks()) track.stop();
  }
}
