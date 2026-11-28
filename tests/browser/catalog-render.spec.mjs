import { expect, test } from '@playwright/test';

test('paper edges clip media across cuts and render in JPEG with no empty border', async ({ page }) => {
  await page.goto('/');
  const samples = await page.evaluate(async () => {
    const { renderSlide, jpegSlide } = await import('/src/render.ts');
    const fixture = document.createElement('canvas');
    fixture.width = fixture.height = 2;
    const photoContext = fixture.getContext('2d');
    photoContext.fillStyle = '#a03045';
    photoContext.fillRect(0, 0, 2, 2);
    const photo = new Image();
    photo.src = fixture.toDataURL();
    await photo.decode();
    const frame = { id: 'paper', kind: 'frame', x: 310, y: 20, w: 160, h: 180,
      crop: { x: 0.5, y: 0.5, zoom: 1 }, paperEdge: 'torn', borderWidth: 12, border: '#f9f4e8', photoId: 'photo' };
    const composition = { ratio: '4:5', count: 2, background: { color: '#20405e' }, slides: {}, layers: [frame] };
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    const pixel = (x, y) => [...ctx.getImageData(x * 3, y * 3, 1, 1).data].slice(0, 3);
    const images = new Map([['photo', photo]]);
    renderSlide(canvas, composition, 0, id => images.get(id));
    const beforeCut = pixel(359, 28);
    renderSlide(canvas, composition, 1, id => images.get(id));
    const afterCut = pixel(0, 28);
    const media = pixel(32, 90);
    const jagged = Array.from({ length: 90 }, (_, index) => pixel(index, 21)[0]);
    const output = await createImageBitmap(await jpegSlide(composition, 1, images));
    ctx.resetTransform();
    ctx.drawImage(output, 0, 0);
    const jpeg = pixel(0, 28);
    frame.paperEdge = 'stamp';
    renderSlide(canvas, composition, 1, id => images.get(id));
    const stamp = Array.from({ length: 90 }, (_, index) => pixel(index, 21)[0]);
    delete frame.photoId;
    renderSlide(canvas, composition, 1, id => images.get(id));
    return { beforeCut, afterCut, media, jagged, jpeg, stamp, empty: pixel(0, 28) };
  });
  expect(samples.beforeCut[0]).toBeGreaterThan(225);
  expect(samples.afterCut[0]).toBeGreaterThan(225);
  expect(samples.media).toEqual([160, 48, 69]);
  for (const edge of [samples.jagged, samples.stamp]) {
    expect(edge.some(value => value < 45)).toBe(true);
    expect(edge.some(value => value > 220)).toBe(true);
  }
  for (const [channel, value] of samples.jpeg.entries()) {
    expect(Math.abs(value - samples.afterCut[channel])).toBeLessThan(12);
  }
  expect(samples.empty).toEqual([32, 64, 94]);
});

test('preview and JPEG share a continuous background, retired irregular window and translucent foreground', async ({ page }) => {
  await page.goto('/');
  const pixels = await page.evaluate(async () => {
    const { installCatalog, loadAsset } = await import('/src/asset-library/catalog.ts');
    const { renderSlide, jpegSlide } = await import('/src/render.ts');
    const art = (svg) => async () => `data:image/svg+xml,${encodeURIComponent(svg)}`;
    installCatalog({ collections: [], assets: [
      { id: 'backdrop', type: 'background', file: 'artwork/background.svg' },
      { id: 'frame', type: 'frame', file: 'artwork/frame.svg', hidden: true, mediaSlots: [
        { id: 'opening', x: 0, y: 0, width: 1, height: 1, shape: 'path', path: 'M0 0H1L0 1Z' },
      ] },
    ] }, {
      './pilot/artwork/background.svg': art('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><path fill="#29aa42" d="M0 0h100v100H0z"/><path fill="#3760c8" d="M100 0h100v100H100z"/></svg>'),
      './pilot/artwork/frame.svg': art('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><path fill="#fff" opacity=".5" d="M0 0h100v24H0z"/></svg>'),
    });
    await Promise.all(['backdrop', 'frame'].map(loadAsset));
    const media = new Image();
    media.src = await art('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><path fill="#ed183c" d="M0 0h100v100H0z"/></svg>')();
    await media.decode();
    const composition = { template: '', ratio: '1:1', count: 2, pageHeight: 100,
      background: { color: '#fff', imageId: 'backdrop' }, slides: {}, layers: [
        { id: 'decorative', kind: 'decorative-frame', assetId: 'frame', x: 50, y: 10, w: 100, h: 100,
          slots: { opening: { kind: 'frame', id: 'decorative:opening', photoId: 'photo',
            crop: { x: .5, y: .5, zoom: 1 } } } },
      ] };
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 100;
    const ctx = canvas.getContext('2d');
    const pixel = (x, y) => [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3);
    const images = new Map([['photo', media]]);
    renderSlide(canvas, composition, 0, id => images.get(id));
    const preview = [pixel(10, 50), pixel(75, 20), pixel(75, 60)];
    renderSlide(canvas, composition, 1, id => images.get(id));
    preview.push(pixel(2, 40), pixel(40, 90));
    const output = await createImageBitmap(await jpegSlide(composition, 1, images));
    ctx.resetTransform();
    ctx.drawImage(output, 0, 0, 100, 100);
    return { preview, jpeg: [pixel(2, 40), pixel(40, 90)] };
  });
  const expected = [[41, 170, 66], [246, 140, 158], [237, 24, 60], [237, 24, 60], [55, 96, 200]];
  for (const [index, pixel] of pixels.preview.entries()) {
    for (const [channel, value] of pixel.entries()) expect(Math.abs(value - expected[index][channel])).toBeLessThan(3);
  }
  for (const [index, pixel] of pixels.jpeg.entries()) {
    for (const [channel, value] of pixel.entries()) expect(Math.abs(value - pixels.preview[index + 3][channel])).toBeLessThan(12);
  }
});

test('the editor marks missing Decorative Frame media with a shape and keeps it out of output', async ({ page }) => {
  await page.goto('/');
  const samples = await page.evaluate(async () => {
    const { installCatalog } = await import('/src/asset-library/catalog.ts');
    const { renderSlide } = await import('/src/render.ts');
    installCatalog({ collections: [], assets: [{
      id: 'frame', type: 'frame', mediaSlots: [
        { id: 'opening', x: 0.1, y: 0.1, width: 0.8, height: 0.8, shape: 'ellipse' },
      ],
    }] }, {});
    const slot = { id: 'placed:opening', kind: 'frame', crop: { x: .5, y: .5, zoom: 1 } };
    const composition = { template: '', ratio: '1:1', count: 1, pageHeight: 100, background: { color: '#fff' },
      slides: {}, layers: [
        { id: 'placed', kind: 'decorative-frame', assetId: 'frame', x: 0, y: 0, w: 100, h: 100, slots: { opening: slot } },
      ] };
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 100;
    const guides = { active: slot.id, missing: new Set(['unavailable']) };
    const sample = (editorGuides, x = 55, y = 50) => {
      renderSlide(canvas, composition, 0, () => undefined, editorGuides);
      return [...canvas.getContext('2d').getImageData(x, y, 1, 1).data].slice(0, 3);
    };
    const empty = sample(guides);
    slot.photoId = 'unavailable';
    return { empty, missing: sample(guides), outside: sample(guides, 15, 15), output: sample() };
  });
  expect(samples.missing).toEqual([73, 54, 46]);
  expect(samples.empty).not.toEqual(samples.missing);
  expect(samples.outside).toEqual([255, 255, 255]);
  expect(samples.output).toEqual([255, 255, 255]);
});
