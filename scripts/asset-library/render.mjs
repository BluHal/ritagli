import { writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit } from '@playwright/test';
import { subprocess } from './inputs.mjs';

const sanitizer = fileURLToPath(new URL('./sanitize.py', import.meta.url));
const maxSide = { sticker: 1024, frame: 2048, background: 3072 };
const mime = { svg: 'image/svg+xml', png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };
export const dataUrl = (bytes, format) => `data:${mime[format]};base64,${bytes.toString('base64')}`;
const decode = (url) => Buffer.from(url.split(',')[1], 'base64');

export function prepareInput(asset, { format, original }) {
  if (format === 'svg' && asset.rasterCrop) throw new Error('raster crop requires raster artwork');
  if (format !== 'svg' && (asset.svgViewBox || asset.removeRootElements)) {
    throw new Error('SVG changes require SVG artwork');
  }
  if (format !== 'svg') return { bytes: original, format };
  const svg = JSON.parse(subprocess('python3', [
    sanitizer, JSON.stringify({ svgViewBox: asset.svgViewBox, removeRootElements: asset.removeRootElements }),
  ], original));
  return { ...svg, bytes: Buffer.from(svg.svg), format };
}

export async function openRenderer() {
  const browser = await webkit.launch();
  try {
    const context = await browser.newContext({ deviceScaleFactor: 1 });
    await context.route('**/*', (route) => route.abort());
    return { browser, page: await context.newPage() };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

async function webp(directory, png, type) {
  const input = join(directory, 'canvas.png');
  const output = join(directory, 'encoded.webp');
  await writeFile(input, png);
  const options = {
    sticker: ['-lossless', '-z', '6'],
    frame: ['-lossless', '-z', '6'],
    background: ['-q', '87', '-m', '6', '-sharp_yuv'],
    thumbnail: ['-q', '87', '-m', '6'],
  };
  subprocess('cwebp', ['-quiet', '-metadata', 'none', ...options[type], input, '-o', output]);
  return readFile(output);
}

export async function inspectAndRender(page, directory, asset, prepared) {
  const result = await page.evaluate(async ({ source, format, bounds, type, slots, rasterCrop, maxSize, seamless }) => {
    function makeCanvas(width, height) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      // Use a software-backed context for repeatable SVG filter rasterization.
      if (format === 'svg') canvas.getContext('2d', { willReadFrequently: true });
      return canvas;
    }

    function fit(width, height, ceiling) {
      const ratio = Math.min(1, ceiling / Math.max(width, height));
      return [Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio))];
    }

    function pixelData(canvas) {
      return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    }

    function scaled(canvas, ceiling) {
      const result = makeCanvas(...fit(canvas.width, canvas.height, ceiling));
      const ctx = result.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(canvas, 0, 0, result.width, result.height);
      return result;
    }

    function alphaBounds(canvas, pixels) {
      let left = canvas.width, top = canvas.height, right = -1, bottom = -1;
      let transparentPixels = 0, translucentPixels = 0;
      for (let y = 0; y < canvas.height; y++) {
        for (let x = 0; x < canvas.width; x++) {
          const alpha = pixels[(y * canvas.width + x) * 4 + 3];
          if (alpha < 255) transparentPixels++;
          if (alpha > 0 && alpha < 255) translucentPixels++;
          if (alpha === 0) continue;
          left = Math.min(left, x);
          top = Math.min(top, y);
          right = Math.max(right, x);
          bottom = Math.max(bottom, y);
        }
      }
      return { left, top, right, bottom, transparentPixels, translucentPixels };
    }

    function edgeDifferences(canvas, pixels) {
      const { width, height } = canvas;
      const compare = (samples, offset) => {
        let difference = 0;
        for (let index = 0; index < samples; index++) {
          const [left, right] = offset(index);
          for (let channel = 0; channel < 3; channel++) {
            difference += Math.abs(pixels[left * 4 + channel] - pixels[right * 4 + channel]);
          }
        }
        return Math.round(100 * difference / (samples * 765)) / 100;
      };
      return {
        horizontal: compare(height, (y) => [y * width, (y + 1) * width - 1]),
        vertical: compare(width, (x) => [x, (height - 1) * width + x]),
      };
    }

    function fingerprint(canvas) {
      const square = makeCanvas(9, 8);
      const ctx = square.getContext('2d');
      ctx.fillStyle = '#b0b0b0';
      ctx.fillRect(0, 0, 9, 8);
      ctx.drawImage(canvas, 0, 0, 9, 8);
      const pixels = pixelData(square);
      const brightness = (n) => pixels[n * 4] * 299 + pixels[n * 4 + 1] * 587 + pixels[n * 4 + 2] * 114;
      let hash = '';
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) hash += brightness(y * 9 + x) > brightness(y * 9 + x + 1) ? '1' : '0';
      }
      return hash;
    }

    function sampleMedia(ctx, width, height, index) {
      const colors = [['#384362', '#eec391', '#786c60', '#242d3b'], ['#28495e', '#a9d8ca', '#6d9f90', '#284344']];
      const [dark, bright, middle, lower] = colors[index % colors.length];
      const sky = ctx.createLinearGradient(0, 0, 0, height);
      sky.addColorStop(0, dark);
      sky.addColorStop(0.72, bright);
      sky.addColorStop(1, lower);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = bright;
      ctx.beginPath();
      ctx.arc(width * 0.67, height * 0.38, Math.min(width, height) * 0.14, 0, Math.PI * 2);
      ctx.fill();
      for (const [level, color] of [[0.69, middle], [0.83, lower]]) {
        ctx.beginPath();
        ctx.moveTo(0, height * level);
        ctx.lineTo(width * 0.25, height * (level - 0.21));
        ctx.lineTo(width * 0.46, height * (level - 0.05));
        ctx.lineTo(width * 0.69, height * (level - 0.16));
        ctx.lineTo(width, height * level);
        ctx.lineTo(width, height);
        ctx.lineTo(0, height);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
      }
    }

    function composite(artwork, slots) {
      const art = scaled(artwork, 640);
      const canvas = makeCanvas(art.width, art.height);
      const ctx = canvas.getContext('2d');
      const slotStats = [];
      for (const [index, slot] of slots.entries()) {
        const x = slot.x * art.width;
        const y = slot.y * art.height;
        const width = slot.width * art.width;
        const height = slot.height * art.height;
        const path = slot.shape === 'path' ? new Path2D(slot.path) : new Path2D();
        if (slot.shape === 'ellipse') path.ellipse(width / 2, height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
        if (slot.shape === 'rounded') path.roundRect(0, 0, width, height, Math.min(width, height) * slot.radius);
        if (slot.shape === 'rectangle') path.rect(0, 0, width, height);
        const transformed = new Path2D();
        transformed.addPath(path, new DOMMatrix(slot.shape === 'path'
          ? [width, 0, 0, height, x, y] : [1, 0, 0, 1, x, y]));
        ctx.save();
        ctx.clip(transformed);
        ctx.translate(x, y);
        sampleMedia(ctx, width, height, index);
        ctx.restore();
        const artworkCtx = art.getContext('2d');
        const pixels = pixelData(art);
        let visible = 0, translucent = 0, count = 0;
        for (let row = Math.floor(y); row < Math.min(art.height, Math.ceil(y + height)); row++) {
          for (let column = Math.floor(x); column < Math.min(art.width, Math.ceil(x + width)); column++) {
            if (!artworkCtx.isPointInPath(transformed, column + 0.5, row + 0.5)) continue;
            const alpha = pixels[(row * art.width + column) * 4 + 3];
            count++;
            if (alpha < 255) visible++;
            if (alpha > 0 && alpha < 255) translucent++;
          }
        }
        if (!visible) throw new Error(`Media Slot ${slot.id} has no visible opening`);
        slotStats.push({ id: slot.id, pixels: count, visiblePixels: visible, translucentPixels: translucent });
      }
      ctx.drawImage(art, 0, 0);
      return { preview: canvas.toDataURL(), slotStats };
    }

    const image = new Image();
    image.src = source;
    await image.decode();
    const [sourceWidth, sourceHeight] = bounds ?? [image.naturalWidth, image.naturalHeight];
    if (!sourceWidth || !sourceHeight || sourceWidth * sourceHeight > 55_000_000) {
      throw new Error('artwork dimensions are empty or exceed the 55 megapixel limit');
    }
    const [cropX, cropY, cropW, cropH] = rasterCrop ?? [0, 0, 1, 1];
    const crop = [cropX * sourceWidth, cropY * sourceHeight, cropW * sourceWidth, cropH * sourceHeight];
    let artwork = makeCanvas(...fit(crop[2], crop[3], maxSize));
    let ctx = artwork.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, ...crop, 0, 0, artwork.width, artwork.height);
    let pixels = pixelData(artwork);
    let alpha = alphaBounds(artwork, pixels);
    if (alpha.right < 0) throw new Error('artwork is entirely transparent');
    let trim = null;
    if (format !== 'svg' && type === 'sticker') {
      trim = [alpha.left, alpha.top, alpha.right - alpha.left + 1, alpha.bottom - alpha.top + 1];
      if (trim[2] === artwork.width && trim[3] === artwork.height) trim = null;
      if (trim) {
        const trimmed = makeCanvas(trim[2], trim[3]);
        trimmed.getContext('2d').drawImage(artwork, ...trim, 0, 0, trim[2], trim[3]);
        artwork = trimmed;
        ctx = artwork.getContext('2d');
        pixels = pixelData(artwork);
        alpha = alphaBounds(artwork, pixels);
      }
    }
    if ((type === 'frame' || type === 'sticker') && !alpha.transparentPixels) {
      throw new Error(`${type} artwork must show transparency`);
    }
    const width = format === 'svg' ? sourceWidth : artwork.width;
    const height = format === 'svg' ? sourceHeight : artwork.height;
    const backgroundSeams = seamless ? edgeDifferences(artwork, pixels) : null;
    return {
      width, height, transparency: alpha,
      sampleDimensions: [artwork.width, artwork.height],
      sourceDimensions: [sourceWidth, sourceHeight], trim, backgroundSeams,
      hash: fingerprint(artwork),
      raster: format === 'svg' ? null : artwork.toDataURL(),
      thumbnail: scaled(artwork, 256).toDataURL(),
      ...slots ? composite(artwork, slots) : {},
    };
  }, {
    source: dataUrl(prepared.bytes, prepared.format),
    format: prepared.format,
    bounds: prepared.format === 'svg' ? [prepared.width, prepared.height] : null,
    type: asset.type, slots: asset.mediaSlots, rasterCrop: asset.rasterCrop,
    maxSize: maxSide[asset.type], seamless: asset.seamless,
  });

  const artwork = result.raster ? await webp(directory, decode(result.raster), asset.type) : prepared.bytes;
  const artworkFormat = result.raster ? 'webp' : 'svg';
  const thumb = await webp(directory, decode(result.thumbnail), 'thumbnail');
  const thumbInfo = await page.evaluate(async ({ artwork, thumb }) => {
    const images = await Promise.all([artwork, thumb].map(async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }));
    return { artwork: images[0], thumbnail: images[1] };
  }, { artwork: dataUrl(artwork, artworkFormat), thumb: dataUrl(thumb, 'webp') });
  if (thumbInfo.artwork[0] !== result.width || thumbInfo.artwork[1] !== result.height ||
      !thumbInfo.thumbnail.every((dimension) => dimension > 0 && dimension <= 256)) {
    throw new Error('optimized image failed decoded dimension validation');
  }
  return { ...result, raster: undefined, thumbnail: undefined, artwork, artworkFormat, thumb, thumbInfo };
}
