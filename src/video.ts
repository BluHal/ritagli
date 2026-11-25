import { invoke } from '@tauri-apps/api/core';
import type { Photo } from './project';

export type Media = HTMLImageElement | HTMLVideoElement;

export const isClip = (photo: Photo) => /\.mp4$/i.test(photo.name);
export const isVideo = (media: Media): media is HTMLVideoElement => media instanceof HTMLVideoElement;

export function mediaDimensions(media: Media) {
  return isVideo(media)
    ? { width: media.videoWidth, height: media.videoHeight }
    : { width: media.naturalWidth, height: media.naturalHeight };
}

const clipUrls = new WeakMap<HTMLVideoElement, string>();

export function disposeVideo(video: HTMLVideoElement) {
  video.pause();
  video.removeAttribute('src');
  video.load();
  const url = clipUrls.get(video);
  if (url) URL.revokeObjectURL(url);
}

export async function openVideo(photo: Photo) {
  const bytes = await invoke<ArrayBuffer>('video_bytes', { photo });
  const url = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
  const video = document.createElement('video');
  clipUrls.set(video, url);
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error(`Could not decode ${photo.name}.`));
      video.src = url;
    });
    if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error('The clip has no playable duration.');
    return video;
  } catch (error) {
    disposeVideo(video);
    throw error;
  } finally {
    video.onloadeddata = video.onerror = null;
  }
}

export async function videoPoster(photo: Photo, size = 320) {
  const video = await openVideo(photo);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, size / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = new Image();
    image.src = canvas.toDataURL('image/jpeg', 0.8);
    await image.decode();
    return image;
  } finally {
    disposeVideo(video);
  }
}
