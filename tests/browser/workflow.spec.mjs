import { test, expect } from '@playwright/test';

async function mockDesktop(page) {
  await page.addInitScript(() => {
    let callback = 0;
    const photos = Array.from({ length: 20 }, (_, index) => ({
      id: `photo-${index + 1}`, path: `/shoot/${index + 1}.png`, name: `Photo ${String(index + 1).padStart(2, '0')}.png`, modified: 1000 - index,
    }));
    const synthetic = document.createElement('canvas');
    synthetic.width = 600;
    synthetic.height = 360;
    const ctx = synthetic.getContext('2d');
    for (const [i, color] of ['#b84854', '#348dad', '#c4ba59'].entries()) {
      ctx.fillStyle = color;
      ctx.fillRect(i * 200, 0, 200, 360);
    }
    const image = new Promise((resolve) => synthetic.toBlob(async (blob) => resolve(await blob.arrayBuffer()), 'image/png'));

    const state = window.testDesktop = { missing: [], exports: [], confirmations: 0, imported: photos.slice(0, 3), accept: true };
    window.__TAURI_INTERNALS__ = {
      metadata: { currentWebview: { label: 'main' }, currentWindow: { label: 'main' } },
      transformCallback: () => ++callback,
      unregisterCallback: () => {},
      invoke: async (command, payload) => {
        switch (command) {
          case 'plugin:event|listen': return 1;
          case 'load_library': return JSON.parse(localStorage.getItem('synthetic-library'));
          case 'save_library': localStorage.setItem('synthetic-library', JSON.stringify(payload.library)); return;
          case 'plugin:dialog|open': return payload.options.directory ? '/chosen-folder' : ['/shoot/1.png', '/shoot/2.png'];
          case 'plugin:dialog|message': state.confirmations++; return state.accept ? 'Export anyway' : 'Cancel';
          case 'import_photos':
            setTimeout(() => payload.batches.onmessage(state.imported), 100);
            return state.imported;
          case 'photo_image': return image;
          case 'missing_photos': return payload.photos.filter((photo) => state.missing.includes(photo.id)).map((photo) => photo.id);
          case 'relink_photos': {
            const linked = payload.photos.filter((photo) => state.missing.includes(photo.id)).map((photo) => ({ ...photo, path: photo.path.replace('/shoot/', '/moved/') }));
            state.missing = [];
            return { photos: linked, ambiguous: 0 };
          }
          case 'export_slides':
            state.exports = payload.slides.map((bytes, index) => ({ filename: `${String(index + 1).padStart(2, '0')}.jpg`, bytes }));
            return;
          default: throw new Error(`Unexpected command ${command}`);
        }
      },
    };
    state.photos = photos;
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'All photos' })).toBeVisible();
}

const nav = (page, name) => page.getByRole('navigation').getByRole('button', { name });

async function exportDimensions(page) {
  await page.getByRole('button', { name: 'Export JPEGs' }).click();
  await expect(page.getByRole('status')).toContainText('Exported');
  return page.evaluate(async () => Promise.all(window.testDesktop.exports.map(async ({ filename, bytes }) => {
    const blob = new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' });
    const bitmap = await createImageBitmap(blob);
    return [filename, bitmap.width, bitmap.height];
  })));
}

test('import, select, crop, reopen, swipe and export Portrait', async ({ page }) => {
  await mockDesktop(page);
  await page.getByRole('button', { name: 'Import folder' }).click();
  await expect(page.getByRole('status')).toHaveText('Imported 3 photos.');
  await page.getByRole('button', { name: 'Import folder' }).click();
  await expect(page.getByRole('status')).toHaveText('No new JPEG or PNG files found.');
  await page.getByRole('button', { name: 'Preview Photo 01.png' }).click();
  await expect(page.getByRole('img', { name: 'Photo 01.png' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('img', { name: 'Photo 02.png' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('button', { name: 'New carousel' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Synthetic shoot');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.getByRole('button', { name: 'Select Photo 01.png for project' }).click();
  await page.getByRole('button', { name: 'Choose a template' }).click();
  await page.getByRole('button', { name: /^Portrait/ }).click();
  const first = page.locator('#canvas-host canvas').first();
  await first.click({ position: { x: 155, y: 130 } });
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Use Photo/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'Use Photo 01.png' }).click();
  await page.getByRole('button', { name: 'Crop photo' }).click();
  await page.getByRole('slider', { name: 'Zoom' }).fill('1.75');
  const point = await first.boundingBox();
  await page.mouse.move(point.x + 140, point.y + 100);
  await page.mouse.down();
  await page.mouse.move(point.x + 215, point.y + 125, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator('#save-state')).toHaveText('Saved locally');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')).projects[0].composition.layers[0].crop);
  expect(saved.zoom).toBe(1.75);
  expect(saved.x).toBeLessThan(0.5);

  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Project name' })).toHaveValue('Synthetic shoot');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#preview-counter')).toHaveText('2 / 4');
  await page.waitForFunction(() => Math.abs(document.querySelector('#swipe').scrollLeft - Number(document.querySelector('#swipe').dataset.slideWidth)) < 2);
  const swipe = await page.locator('#swipe').boundingBox();
  const resting = await page.locator('#swipe canvas').nth(1).boundingBox();
  expect(Math.abs(resting.x - swipe.x)).toBeLessThan(2);
  expect(Math.abs(resting.width - swipe.width)).toBeLessThan(2);
  await page.mouse.move(swipe.x + swipe.width / 2, swipe.y + swipe.height / 2);
  await page.mouse.down();
  await page.mouse.move(swipe.x + swipe.width / 2 - 115, swipe.y + swipe.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator('#preview-counter')).toHaveText('3 / 4');
  await page.getByRole('button', { name: 'Close' }).click();
  expect(await exportDimensions(page)).toEqual([
    ['01.jpg', 1080, 1350], ['02.jpg', 1080, 1350], ['03.jpg', 1080, 1350], ['04.jpg', 1080, 1350],
  ]);
  expect(await page.evaluate(() => window.testDesktop.confirmations)).toBe(1);
});

test('fill all 20 Monthly slots, preserve a seam, relink, restore and export square slides', async ({ page }) => {
  test.setTimeout(60_000);
  await mockDesktop(page);
  await page.evaluate(() => { window.testDesktop.imported = window.testDesktop.photos; });
  await page.getByRole('button', { name: 'Import photos' }).click();
  await expect(page.getByRole('status')).toHaveText('Imported 20 photos.');
  for (let slot = 1; slot <= 20; slot++) {
    await page.getByRole('button', { name: `Select Photo ${String(slot).padStart(2, '0')}.png for project` }).click();
  }
  await page.getByRole('button', { name: 'Choose a template' }).click();
  await expect(page.locator('.template-card').first()).toHaveAccessibleName(/Monthly/);
  await expect(page.locator('.template-card')).toHaveCount(9);
  await page.getByRole('button', { name: /^Monthly/ }).click();
  await expect(page.locator('#slide-counter')).toHaveText('Slide 1 of 8');
  const frameIds = await page.locator('#active-layer option').evaluateAll((options) =>
    options.filter((option) => option.textContent.startsWith('Frame')).map((option) => option.value));
  expect(frameIds).toHaveLength(20);
  for (const [index, frameId] of frameIds.entries()) {
    await page.getByLabel('Select layer').selectOption(frameId);
    await page.getByRole('button', { name: `Place Photo ${String(index + 1).padStart(2, '0')}.png` }).click();
  }
  await page.getByLabel('Select layer').selectOption(frameIds[1]);
  await page.getByLabel('X', { exact: true }).fill('298');
  await page.getByLabel('X', { exact: true }).press('Tab');
  await page.getByRole('button', { name: 'Front', exact: true }).click();
  await page.getByLabel('Texture').selectOption('steel');
  await page.getByRole('slider', { name: 'Intensity' }).fill('0.4');
  await expect(page.locator('#save-state')).toHaveText('Saved locally');

  const composition = await page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')).projects[0].composition);
  expect(composition.layers.filter((layer) => layer.kind === 'frame').every((frame) => frame.photoId)).toBe(true);

  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  const preview = page.locator('#swipe canvas');
  const edge = async (canvas, x) => canvas.evaluate((element, right) => {
    const y = Math.floor(element.height / 2);
    return [...element.getContext('2d').getImageData(right ? element.width - 2 : 1, y, 1, 1).data];
  }, x);
  await expect.poll(async () => (await edge(preview.nth(0), true))[2]).toBeGreaterThan(120);
  const leftPreview = await edge(preview.nth(0), true);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect.poll(async () => (await edge(preview.nth(1), false))[2]).toBeGreaterThan(120);
  const rightPreview = await edge(preview.nth(1), false);
  await page.getByRole('button', { name: 'Close' }).click();

  expect((await exportDimensions(page)).length).toBe(8);
  const exported = await page.evaluate(async () => {
    const samples = [];
    for (const [index, slide] of window.testDesktop.exports.slice(0, 2).entries()) {
      const photo = await createImageBitmap(new Blob([new Uint8Array(slide.bytes)], { type: 'image/jpeg' }));
      const canvas = document.createElement('canvas');
      canvas.width = photo.width;
      canvas.height = photo.height;
      const context = canvas.getContext('2d');
      context.drawImage(photo, 0, 0);
      samples.push([...context.getImageData(index === 0 ? 1078 : 1, 675, 1, 1).data]);
    }
    return samples;
  });
  for (const [index, expected] of [leftPreview, rightPreview].entries()) {
    expect(exported[index].every((channel, i) => Math.abs(channel - expected[i]) <= 5)).toBe(true);
  }
  expect(leftPreview).toEqual(rightPreview);
  expect(await page.evaluate(() => window.testDesktop.confirmations)).toBe(0);

  await page.evaluate(() => { window.testDesktop.missing = ['photo-2']; });
  await page.getByRole('button', { name: 'Export JPEGs' }).click();
  await expect(page.getByRole('dialog', { name: 'Missing originals' })).toContainText('Photo 02.png');
  expect(await page.evaluate(() => window.testDesktop.confirmations)).toBe(0);
  await page.getByRole('button', { name: 'Choose replacement folder' }).click();
  await expect(page.getByRole('status')).toHaveText('Relinked 1 photo.');

  await page.getByRole('button', { name: 'Change template' }).click();
  await page.getByRole('button', { name: /^Diptychs/ }).click();
  await expect(page.getByRole('heading', { name: 'Project photos' }).locator('..')).toContainText('20');
  await page.getByRole('button', { name: 'Restore layout' }).click();
  await expect(page.locator('#active-layer option')).toHaveCount(26);
  await page.getByRole('button', { name: 'Restore layout' }).click();
  await page.evaluate(() => { window.testDesktop.accept = false; window.testDesktop.exports = []; });
  await page.getByRole('button', { name: 'Export JPEGs' }).click();
  await expect.poll(() => page.evaluate(() => window.testDesktop.confirmations)).toBe(1);
  expect(await page.evaluate(() => window.testDesktop.exports.length)).toBe(0);
  await page.evaluate(() => { window.testDesktop.accept = true; });
  expect(await exportDimensions(page)).toEqual([
    ['01.jpg', 1080, 1080], ['02.jpg', 1080, 1080], ['03.jpg', 1080, 1080], ['04.jpg', 1080, 1080],
  ]);

  await nav(page, 'Projects').click();
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(page.getByRole('heading', { name: 'Untitled carousel Copy' })).toBeVisible();
});

test('favorites, album membership and project selection stay independent', async ({ page }) => {
  await mockDesktop(page);
  await page.getByRole('button', { name: 'Import folder' }).click();
  await expect(page.getByRole('status')).toHaveText('Imported 3 photos.');
  await page.getByRole('button', { name: 'Favorite Photo 01.png' }).click();
  await page.getByRole('button', { name: 'Select Photo 02.png for project' }).click();
  await page.getByRole('button', { name: 'Favorites', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Preview Photo 01.png' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Preview Photo 02.png' })).toHaveCount(0);
  await expect(page.getByText('1 selected', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '+', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Shortlist');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.getByRole('button', { name: 'Add photos' }).click();
  await page.getByRole('checkbox', { name: 'Photo 02.png' }).check();
  await page.getByRole('checkbox', { name: 'Photo 03.png' }).check();
  await page.getByRole('button', { name: 'Save album' }).click();
  await expect(page.getByRole('button', { name: 'Preview Photo 02.png' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Preview Photo 03.png' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Preview Photo 01.png' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open editor' }).click();
  await expect(page.getByRole('button', { name: 'Place Photo 02.png' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Place Photo 03.png' })).toHaveCount(0);
  const source = await page.getByRole('button', { name: 'Place Photo 02.png' }).boundingBox();
  const target = await page.locator('#canvas-host canvas').first().boundingBox();
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width * 0.4, target.y + target.height * 0.4, { steps: 12 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Replace photo' })).toBeVisible();

  await page.evaluate(() => { window.testDesktop.missing = ['photo-2']; });
  await page.getByRole('button', { name: 'Export JPEGs' }).click();
  await page.getByRole('button', { name: 'Choose replacement folder' }).click();
  await expect(page.getByRole('status')).toHaveText('Relinked 1 photo.');
  await nav(page, 'Library').click();
  await page.getByRole('button', { name: 'All photos', exact: true }).click();
  await page.getByRole('button', { name: 'Import folder' }).click();
  await expect(page.getByRole('status')).toHaveText('Imported 1 photo.');
  await expect(page.getByRole('button', { name: 'Preview Photo 02.png' })).toHaveCount(2);
});
