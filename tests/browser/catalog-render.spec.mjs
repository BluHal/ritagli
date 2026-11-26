import { expect, test } from '@playwright/test';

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
    const sample = (editorGuides) => {
      renderSlide(canvas, composition, 0, () => undefined, editorGuides);
      return [...canvas.getContext('2d').getImageData(55, 50, 1, 1).data].slice(0, 3);
    };
    const empty = sample(guides);
    slot.photoId = 'unavailable';
    return { empty, missing: sample(guides), output: sample() };
  });
  expect(samples).toEqual({ empty: [255, 255, 255], missing: [56, 52, 71], output: [255, 255, 255] });
});
