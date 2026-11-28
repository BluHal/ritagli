import { renderSlide } from './render';
import { loadCompositionAssets, slideSize } from './project';
import type { Composition } from './project';
import { drawStoryFrame, storyDuration } from './stories';
import { isVideo } from './video';
import type { Media } from './video';

export async function mp4Slide(composition: Composition, slide: number, originals: Map<string, Media>) {
  await loadCompositionAssets(composition);
  const clips = [...originals.values()].filter(isVideo);
  const duration = Math.max(...clips.map(clip => clip.duration));
  const canvas = document.createElement('canvas');
  const { width, height } = slideSize(composition);
  canvas.width = width;
  canvas.height = height;
  const draw = () => renderSlide(canvas, composition, slide, id => originals.get(id));
  await Promise.all(clips.map(async clip => {
    if (clip.currentTime !== 0) {
      await new Promise<void>(resolve => {
        clip.addEventListener('seeked', () => resolve(), { once: true });
        clip.currentTime = 0;
      });
    }
  }));
  try {
    return await recordCanvas(canvas, duration * 1000, draw, 'video/mp4', async () => {
      await Promise.all(clips.map(clip => clip.play()));
    });
  } finally {
    for (const clip of clips) clip.pause();
  }
}

export function mp4Story(current: HTMLCanvasElement, previous?: HTMLCanvasElement) {
  const canvas = document.createElement('canvas');
  canvas.width = current.width;
  canvas.height = current.height;
  return recordCanvas(canvas, storyDuration, elapsed => drawStoryFrame(canvas, current, previous, elapsed),
    'video/mp4;codecs=avc1');
}

async function recordCanvas(
  canvas: HTMLCanvasElement,
  duration: number,
  draw: (elapsed: number) => void,
  mimeType: string,
  startPlayback?: () => Promise<void>,
) {
  if (!globalThis.MediaRecorder?.isTypeSupported(mimeType) || !HTMLCanvasElement.prototype.captureStream) {
    throw new Error('This webview cannot encode MP4.');
  }
  draw(0);
  const stream = canvas.captureStream(30);
  let timer: ReturnType<typeof setInterval> | undefined;
  let stopTimer: ReturnType<typeof setTimeout> | undefined;
  let recorder: MediaRecorder | undefined;
  try {
    const encoder = recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8_000_000 });
    const chunks: Blob[] = [];
    const recording = new Promise<Blob>((resolve, reject) => {
      encoder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      encoder.onerror = () => reject(new Error('MP4 encoding failed.'));
      encoder.onstop = () => {
        const file = new Blob(chunks, { type: 'video/mp4' });
        if (file.size) resolve(file);
        else reject(new Error('The encoder returned an empty MP4.'));
      };
    });
    encoder.start();
    draw(0);
    const startedAt = performance.now();
    const playing = startPlayback?.();
    timer = setInterval(() => draw(performance.now() - startedAt), 1000 / 30);
    stopTimer = setTimeout(() => { if (encoder.state !== 'inactive') encoder.stop(); }, duration);
    return await (playing ? Promise.race([recording, playing.then(() => recording)]) : recording);
  } finally {
    clearInterval(timer);
    clearTimeout(stopTimer);
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    for (const track of stream.getTracks()) track.stop();
  }
}
