import { test, expect } from '@playwright/test';

async function mockDesktop(page, openLibrary = true, photoColors = {}) {
  await page.addInitScript((colors) => {
    let callback = 0;
    const callbacks = new Map();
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
    const jpeg = new Promise((resolve) => synthetic.toBlob(async (blob) => resolve(await blob.arrayBuffer()), 'image/jpeg'));

    const distinct = new Map(Object.entries(colors).map(([id, fill]) => {
      const { color, width = 600, height = 360 } = typeof fill === 'string' ? { color: fill } : fill;
      const photo = document.createElement('canvas');
      photo.width = width;
      photo.height = height;
      const context = photo.getContext('2d');
      context.fillStyle = '#102231';
      context.fillRect(0, 0, width, height);
      context.fillStyle = color;
      context.fillRect(0, height * 55 / 360, width, height * 260 / 360);
      return [id, new Promise(resolve => photo.toBlob(async blob => resolve(await blob.arrayBuffer()), 'image/png'))];
    }));

    const state = window.testDesktop = { missing: [], exports: [], imported: photos.slice(0, 3), imageRequests: [], heldImages: [] };
    const listeners = new Map();
    state.drop = (paths) => listeners.get('tauri://drag-drop')?.({ payload: { paths, position: { x: 12, y: 12 } } });
    state.focus = () => listeners.get('tauri://focus')?.({ payload: true });
    state.holdImages = sessionStorage.getItem('hold-library-thumbnails') === 'true';
    window.__TAURI_INTERNALS__ = {
      metadata: { currentWebview: { label: 'main' }, currentWindow: { label: 'main' } },
      transformCallback: (handler) => {
        callbacks.set(++callback, handler);
        return callback;
      },
      unregisterCallback: () => {},
      invoke: async (command, payload) => {
        state.exportTrace?.push(command);
        switch (command) {
          case 'plugin:event|listen': listeners.set(payload.event, callbacks.get(payload.handler)); return 1;
          case 'load_library': return JSON.parse(localStorage.getItem('synthetic-library'));
          case 'save_library': localStorage.setItem('synthetic-library', JSON.stringify(payload.library)); return;
          case 'plugin:dialog|open':
            if (state.cancelFileDialog) return null;
            if (!payload.options.directory) return ['/shoot/1.png', '/shoot/2.png'];
            return state.chooseFolder ? await new Promise((resolve) => { state.returnFolder = resolve; }) : '/chosen-folder';
          case 'scan_import_candidates': return state.imported;
          case 'video_bytes': return state.videoBytes;
          case 'photo_image':
            state.imageRequests.push(payload.photo.id);
            if (state.holdImages) await new Promise((resolve) => state.heldImages.push(resolve));
            return distinct.get(payload.photo.id) ?? (payload.photo.name.endsWith('.jpg') ? jpeg : image);
          case 'analyze_photo_stacks':
            return state.analyzeStacks ? state.analyzeStacks(payload.photos) : [];
          case 'cancel_photo_stack_analysis': return;
          case 'missing_photos': return payload.photos.filter((photo) => state.missing.includes(photo.id)).map((photo) => photo.id);
          case 'relink_photos': {
            const linked = payload.photos.filter((photo) => state.missing.includes(photo.id)).map((photo) => ({ ...photo, path: photo.path.replace('/shoot/', '/moved/') }));
            state.missing = [];
            return { photos: linked, ambiguous: 0 };
          }
          case 'reveal_export_folder': state.revealedFolder = payload.folder; return;
          case 'copy_photos':
            state.photoCopy = payload;
            return state.photoCopyResult;
          case 'export_slides':
            if (state.writeError) throw new Error(state.writeError);
            state.writtenFolder = payload.folder;
            state.exports = payload.slides.map((bytes, index) => ({ filename: `${String(index + 1).padStart(2, '0')}.${String.fromCharCode(...bytes.slice(4, 8)) === 'ftyp' ? 'mp4' : 'jpg'}`, bytes }));
            return;
          default: throw new Error(`Unexpected command ${command}`);
        }
      },
    };
    state.photos = photos;
  }, photoColors);
  await page.goto('/');
  if (openLibrary) await page.getByRole('button', { name: 'Library', exact: true }).click();
}

async function importAll(page, from = 'Import folder') {
  await page.getByRole('button', { name: from, exact: true }).click();
  await page.getByRole('dialog', { name: 'Review import' }).getByRole('button', { name: 'Import all', exact: true }).click();
}

async function exportDimensions(page) {
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Exported');
  return page.evaluate(async () => Promise.all(window.testDesktop.exports.map(async ({ filename, bytes }) => {
    const blob = new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' });
    const bitmap = await createImageBitmap(blob);
    return [filename, bitmap.width, bitmap.height];
  })));
}

async function createCarousel(page, layout, name = 'Untitled carousel') {
  await page.getByRole('button', { name: 'New carousel' }).click();
  await page.getByRole('button', { name: layout }).click();
  const useTemplate = page.getByRole('dialog').getByRole('button', { name: 'Use this template' });
  const projectName = page.getByRole('textbox', { name: 'Name', exact: true });
  await expect(useTemplate.or(projectName)).toBeVisible();
  if (await useTemplate.isVisible()) await useTemplate.click();
  await projectName.fill(name);
  await page.getByRole('button', { name: 'Create', exact: true }).click();
}

async function swipeToNextSlide(page, swipe) {
  const bounds = await swipe.boundingBox();
  await page.mouse.move(bounds.x + bounds.width * 0.7, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.3, bounds.y + bounds.height / 2, { steps: 6 });
  await page.mouse.up();
}

async function chooseEditorInsertion(page, name) {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('group', { name: 'Insert elements' }).getByRole('button', { name, exact: true }).click();
}

function propertiesToggle(page) {
  return page.getByRole('group', { name: 'Workspace panels' }).getByRole('button', { name: 'Properties', exact: true });
}

test('preserves the visible photo at maximum picker zoom and upgrades the same placement', async ({ page }) => {
  await mockDesktop(page);
  await importAll(page);
  await createCarousel(page, /^Portrait 4:5/, 'Photo latency probe');
  await chooseEditorInsertion(page, 'Media');
  const picker = page.getByRole('dialog', { name: 'Photo Library picker' });
  const card = picker.getByRole('button', { name: 'Use Photo 01.png', exact: true });
  const thumbnail = card.locator('.thumbnail canvas');
  await expect(thumbnail).toHaveJSProperty('width', 600);

  await page.evaluate(() => {
    const invoke = window.__TAURI_INTERNALS__.invoke;
    const sharp = document.createElement('canvas');
    sharp.width = 1250;
    sharp.height = 750;
    const context = sharp.getContext('2d');
    context.fillStyle = '#b84854';
    context.fillRect(0, 0, sharp.width, sharp.height);
    const sharpBytes = new Promise(resolve => sharp.toBlob(async blob => resolve(await blob.arrayBuffer()), 'image/png'));
    const permits = [];
    const released = new Set();
    window.testDesktop.releaseSharp = size => {
      released.add(size);
      for (const request of permits) if (request.size === size) request.resolve();
    };
    window.testDesktop.sharpRequests = [];
    window.__TAURI_INTERNALS__.invoke = async (command, payload) => {
      if (command !== 'photo_image' || payload.size <= 320 || payload.size === undefined) return invoke(command, payload);
      window.testDesktop.sharpRequests.push(payload.size);
      if (!released.has(payload.size)) await new Promise(resolve => permits.push({ size: payload.size, resolve }));
      return sharpBytes;
    };
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    window.testDesktop.editorPhotoWidths = [];
    CanvasRenderingContext2D.prototype.drawImage = function (source, ...args) {
      const result = draw.call(this, source, ...args);
      if (source instanceof HTMLImageElement && this.canvas.closest('#canvas-host')) {
        window.testDesktop.editorPhotoWidths.push(source.naturalWidth);
      }
      return result;
    };
  });

  const widthDuringZoom = await picker.getByRole('slider', { name: 'Thumbnail size' }).evaluate(slider => {
    slider.value = slider.max;
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    return slider.closest('dialog').querySelector('[data-thumbnail="photo-1"] canvas')?.width;
  });
  expect(widthDuringZoom).toBe(600);
  await expect(thumbnail).toHaveJSProperty('width', 600, { timeout: 500 });
  await card.click();
  const paintedWidths = () => page.evaluate(() => window.testDesktop.editorPhotoWidths);
  await expect.poll(paintedWidths, { timeout: 500 }).toContain(600);
  await page.evaluate(() => window.testDesktop.releaseSharp(1250));
  await expect.poll(paintedWidths).toContain(1250);
  expect(await page.evaluate(() => window.testDesktop.sharpRequests)).toEqual([1250]);

  await chooseEditorInsertion(page, 'Media');
  await expect(thumbnail).toHaveJSProperty('width', 1250, { timeout: 500 });
});

test('registers selected originals and leaves canceled candidates out of the library', async ({ page }) => {
  await mockDesktop(page);
  await page.evaluate(() => {
    window.testDesktop.imported = Array.from({ length: 50 }, (_, index) => ({
      id: `candidate-${index + 1}`,
      path: `/shoot/${index + 1}.png`,
      name: `Candidate ${String(index + 1).padStart(2, '0')}.png`,
      modified: 1000 - index,
    }));
  });
  const review = page.getByRole('dialog', { name: 'Review import' });
  await page.getByRole('button', { name: 'Import folder' }).click();
  await expect(review.getByRole('checkbox')).toHaveCount(50);
  for (const candidate of (await review.getByRole('checkbox').all()).slice(0, 30)) await candidate.check();
  await expect(review.getByText('30 selected', { exact: true })).toBeVisible();
  await review.getByRole('button', { name: 'Import selected' }).click();
  await expect(page.getByRole('status')).toHaveText('Imported 30 photos.');
  await expect(page.getByRole('button', { name: /^Preview Candidate/ })).toHaveCount(30);

  await page.getByRole('button', { name: 'Import photos' }).click();
  await expect(review.getByText('Already in Library')).toHaveCount(30);
  await review.getByRole('checkbox', { name: 'Candidate 31.png' }).check();
  await review.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: /^Preview Candidate/ })).toHaveCount(30);
  await expect(page.getByRole('button', { name: 'Import photos' })).toBeFocused();

  await page.evaluate(() => window.testDesktop.drop(['/shoot']));
  await expect(review.getByRole('checkbox')).toHaveCount(50);
  await expect(review.getByText('Already in Library')).toHaveCount(30);
  await review.getByRole('button', { name: 'Import all', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Imported 20 photos. 30 already in the Library.');
  await expect(page.getByRole('button', { name: /^Preview Candidate/ })).toHaveCount(50);

  await importAll(page, 'Import photos');
  await expect(page.getByRole('status')).toHaveText('These originals are already in the Library.');
  await page.reload();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Preview Candidate/ })).toHaveCount(50);
  await page.getByRole('button', { name: 'Preview Candidate 50.png' }).click();
  await expect(page.getByRole('img', { name: 'Candidate 50.png' })).toBeVisible();
});

test('places photos from an Album’s Shortlist and full Album across projects', async ({ page }) => {
  await mockDesktop(page);
  await page.evaluate(() => { window.testDesktop.imported = window.testDesktop.photos.slice(3, 4); });
  await importAll(page);

  await page.getByRole('button', { name: 'New album', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('November');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.evaluate(() => { window.testDesktop.imported = window.testDesktop.photos.slice(0, 3); });
  await importAll(page);
  await page.getByRole('button', { name: 'Review album' }).click();
  const review = page.getByRole('dialog', { name: 'Review November' });
  await expect(review.getByRole('img', { name: 'Photo 01.png' })).toBeVisible();
  await page.keyboard.press('s');
  await expect(review.getByRole('img', { name: 'Photo 02.png' })).toBeVisible();
  await page.keyboard.press('s');
  await expect(review.getByText('2 in Shortlist', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    window.testDesktop.missing = ['photo-2'];
    window.testDesktop.focus();
  });

  await createCarousel(page, 'Blank 1:1', 'First November carousel');
  await page.getByRole('button', { name: 'Photos', exact: true }).click();
  const tray = page.getByRole('complementary', { name: 'Photo Library' });
  const album = tray.getByRole('combobox', { name: 'Album', exact: true });
  const albumView = tray.getByRole('combobox', { name: 'Album view' });
  await expect(albumView).toBeHidden();
  await album.selectOption({ label: 'November' });
  await expect(tray.getByRole('button', { name: /^Place Photo/ })).toHaveCount(2);
  await albumView.selectOption({ label: 'Shortlist' });
  await expect(tray.getByRole('button', { name: /^Place Photo/ })).toHaveCount(1);
  await expect(tray.getByRole('button', { name: 'Place Photo 01.png' })).toBeVisible();

  await chooseEditorInsertion(page, 'Media');
  const picker = page.getByRole('dialog', { name: 'Photo Library picker' });
  const pickerAlbumView = picker.getByRole('combobox', { name: 'Album view' });
  await expect(pickerAlbumView).toHaveValue('shortlist');
  await expect(picker.getByRole('button', { name: /^Use Photo/ })).toHaveCount(1);
  await picker.getByRole('button', { name: 'Use Photo 01.png' }).click();
  const selection = selectionActions(page);
  await expect(selection).toHaveAccessibleDescription(/Photo 01.png/);

  await chooseEditorInsertion(page, 'Media');
  await expect(pickerAlbumView).toHaveValue('shortlist');
  await pickerAlbumView.selectOption({ label: 'Full album' });
  await expect(picker.getByRole('button', { name: /^Use Photo/ })).toHaveCount(2);
  await picker.getByRole('button', { name: 'Use Photo 03.png' }).click();
  await expect(selection).toHaveAccessibleDescription(/Photo 03.png/);
  await expect(albumView).toHaveValue('full');

  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await createCarousel(page, 'Blank 1:1', 'Second November carousel');
  await page.getByRole('button', { name: 'Photos', exact: true }).click();
  await album.selectOption({ label: 'November' });
  await albumView.selectOption({ label: 'Shortlist' });
  await expect(tray.getByRole('button', { name: /^Place Photo/ })).toHaveCount(1);
  await chooseEditorInsertion(page, 'Media');
  await picker.getByRole('button', { name: 'Use Photo 01.png' }).click();
  await expect(selection).toHaveAccessibleDescription(/Photo 01.png/);
});

test('copies selected originals from the Library, full Album, and Shortlist', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page);
  await page.getByRole('button', { name: 'New album', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Kyoto');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await importAll(page);

  const shortlist = page.getByRole('button', { name: 'Shortlist', exact: true });
  const copyAll = page.getByRole('button', { name: 'Copy Shortlist…' });
  await shortlist.click();
  await expect(page.getByRole('heading', { name: 'Your Shortlist is empty' })).toBeVisible();
  await expect(copyAll).toBeDisabled();
  await page.getByRole('button', { name: 'Review album' }).click();
  await page.keyboard.press('t');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('s');
  await page.keyboard.press('Escape');
  const previews = page.getByRole('button', { name: /^Preview Photo/ });
  await expect(previews).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Preview Photo 03.png' })).toHaveCount(0);

  await page.evaluate(() => { window.testDesktop.cancelFileDialog = true; });
  await copyAll.click();
  await expect(copyAll).toBeEnabled();
  expect(await page.evaluate(() => window.testDesktop.photoCopy)).toBeUndefined();
  await page.evaluate(() => {
    const bridge = window.testDesktop;
    bridge.cancelFileDialog = false;
    bridge.photoCopyResult = { folder: '/chosen-folder/Kyoto - Shortlist', copied: 1, skipped: 1 };
  });
  await copyAll.click();
  await expect(page.getByRole('status')).toContainText('1 unavailable original was skipped.');
  expect(await page.evaluate(() => window.testDesktop.photoCopy.photos.map(({ id }) => id))).toEqual(['photo-1', 'photo-2']);
  await expect.poll(() => page.evaluate(() => window.testDesktop.revealedFolder)).toBe('/chosen-folder/Kyoto - Shortlist');

  const copySelection = async (filename, id, folderName, folder = `/chosen-folder/${folderName}`) => {
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await page.getByRole('button', { name: `Select ${filename}` }).click();
    await page.evaluate((folder) => {
      window.testDesktop.photoCopyResult = { folder, copied: 1, skipped: 0 };
    }, folder);
    await page.getByRole('button', { name: 'Copy selected photos…' }).click();
    await expect(page.getByRole('status')).toHaveText(`Copied 1 photo to ${folder}.`);
    expect(await page.evaluate(() => {
      const { folderName, photos } = window.testDesktop.photoCopy;
      return { folderName, ids: photos.map(({ id }) => id) };
    })).toEqual({ folderName, ids: [id] });
    await page.getByRole('button', { name: 'Done', exact: true }).click();
  };
  await copySelection('Photo 02.png', 'photo-2', 'Kyoto - Shortlist', '/chosen-folder/Kyoto - Shortlist (2)');
  await page.getByRole('button', { name: 'Full album', exact: true }).click();
  await expect(previews).toHaveCount(3);
  await copySelection('Photo 03.png', 'photo-3', 'Kyoto - Photos');
  await page.getByRole('button', { name: 'All photos', exact: true }).click();
  await expect(shortlist).toHaveCount(0);
  await copySelection('Photo 01.png', 'photo-1', 'Selected Photos');
});

test('places an ordinary import without changing the Shortlist scope', async ({ page }) => {
  await page.setViewportSize({ width: 540, height: 650 });
  await mockDesktop(page);
  await page.getByRole('button', { name: 'New album', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('November');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.evaluate(() => { window.testDesktop.imported = window.testDesktop.photos.slice(0, 1); });
  await importAll(page);

  await createCarousel(page, 'Blank 1:1');
  await chooseEditorInsertion(page, 'Media');
  const picker = page.getByRole('dialog', { name: 'Photo Library picker' });
  await picker.getByRole('combobox', { name: 'Album', exact: true }).selectOption({ label: 'November' });
  const albumView = picker.getByRole('combobox', { name: 'Album view' });
  await albumView.selectOption({ label: 'Shortlist' });
  await expect(picker.getByRole('heading', { name: 'This Shortlist is empty' })).toBeVisible();

  await page.evaluate(() => { window.testDesktop.imported = window.testDesktop.photos.slice(1, 2); });
  await importAll(page);
  const results = picker.getByRole('region', { name: 'Library results' });
  const imported = picker.getByRole('region', { name: 'From this import' });
  const newPhoto = imported.getByRole('button', { name: 'Use Photo 02.png' });
  await expect(albumView).toHaveValue('shortlist');
  await expect(results.getByRole('button', { name: /^Use Photo/ })).toHaveCount(0);
  await expect(picker.getByText('0 items', { exact: true })).toBeVisible();
  await expect(newPhoto).toBeVisible();

  const zoom = picker.getByRole('slider', { name: 'Thumbnail size' });
  await zoom.press('End');
  await expect(zoom).toHaveAttribute('aria-valuetext', 'One at a time');
  await expect(results.getByRole('button', { name: /^Use Photo/ })).toHaveCount(0);
  await expect(picker.getByText('0 items', { exact: true })).toBeVisible();
  await newPhoto.click();
  await expect(picker).toBeHidden();
  await expect(selectionActions(page)).toHaveAccessibleDescription(/Photo 02.png/);

  await chooseEditorInsertion(page, 'Media');
  await expect(albumView).toHaveValue('shortlist');
  await expect(imported).toBeHidden();
});

test('suggests the chosen photos and ordinary clips when a staged review returns to placement', async ({ page }) => {
  await mockDesktop(page);
  await page.getByRole('button', { name: 'New album', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('October');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await createCarousel(page, 'Blank 1:1');
  await chooseEditorInsertion(page, 'Media');
  const picker = page.getByRole('dialog', { name: 'Photo Library picker' });
  const album = picker.getByRole('combobox', { name: 'Album', exact: true });
  await album.selectOption({ label: 'October' });
  await page.evaluate(() => {
    const state = window.testDesktop;
    state.imported = [...state.photos.slice(0, 2), {
      id: 'clip', name: 'Synthetic.mp4', path: '/shoot/Synthetic.mp4', modified: 950,
    }];
  });

  await picker.getByRole('button', { name: 'Import folder' }).click();
  const importReview = page.getByRole('dialog', { name: 'Review import' });
  await importReview.getByRole('combobox', { name: 'Destination' }).selectOption({ label: 'New album' });
  await importReview.getByRole('textbox', { name: 'Album name' }).fill('November');
  await importReview.getByRole('button', { name: 'Review photos' }).click();
  const review = page.getByRole('dialog', { name: 'Review photos for November' });
  await expect(review.getByRole('img', { name: 'Photo 01.png' })).toBeVisible();
  await page.keyboard.press('s');
  await expect(review.getByRole('img', { name: 'Photo 02.png' })).toBeVisible();
  await review.getByRole('button', { name: 'Finish import' }).click();

  await expect(album).toHaveValue(await album.getByRole('option', { name: 'October' }).getAttribute('value'));
  const imported = picker.getByRole('region', { name: 'From this import' });
  await expect(imported.getByRole('button', { name: 'Use Photo 01.png' })).toBeVisible();
  await expect(imported.getByRole('button', { name: 'Use Synthetic.mp4' })).toBeVisible();
  await expect(imported.getByRole('button')).toHaveCount(2);
  await imported.getByRole('button', { name: 'Use Photo 01.png' }).click();
  await expect(selectionActions(page)).toHaveAccessibleDescription(/Photo 01.png/);

  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await page.getByRole('button', { name: 'All photos', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Preview Photo 02.png' })).toBeVisible();
});

test('imports a shoot into albums and browses the resulting collection without a project', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page);
  await page.evaluate(() => {
    window.testDesktop.imported = Array.from({ length: 50 }, (_, index) => ({
      id: `shot-${index + 1}`,
      path: `/shoot/shot-${index + 1}.png`,
      name: `Shot ${String(index + 1).padStart(2, '0')}.png`,
      modified: index,
    }));
  });
  const review = page.getByRole('dialog', { name: 'Review import' });
  const destination = review.getByRole('combobox', { name: 'Destination' });
  await page.getByRole('button', { name: 'Import folder' }).click();
  await expect(destination).toHaveValue('library');
  for (const candidate of (await review.getByRole('checkbox').all()).slice(0, 30)) await candidate.check();
  await review.getByRole('button', { name: 'Import selected' }).click();
  await expect(page.getByRole('status')).toHaveText('Imported 30 photos.');

  await page.getByRole('button', { name: 'Import folder' }).click();
  await expect(review.getByText('Already in Library', { exact: true })).toHaveCount(30);
  await destination.selectOption({ label: 'New album' });
  await expect(review.getByRole('button', { name: 'Import all' })).toBeDisabled();
  await review.getByRole('textbox', { name: 'Album name' }).fill('November shoot');
  await review.getByRole('button', { name: 'Import all' }).click();
  await expect(page.getByRole('status')).toHaveText('Imported 20 photos. 30 already in the Library. Added 50 to November shoot.');
  await expect(page.getByRole('heading', { name: 'November shoot' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Preview Shot/ })).toHaveCount(50);

  await page.getByRole('button', { name: 'All photos', exact: true }).click();
  await page.getByRole('button', { name: 'Import folder' }).click();
  await destination.selectOption({ label: 'November shoot' });
  await expect(review.getByText('Already in Library', { exact: true })).toHaveCount(50);
  const alreadyInAlbum = review.getByText('Already in album', { exact: true }).filter({ visible: true });
  await expect(alreadyInAlbum).toHaveCount(50);
  await destination.selectOption({ label: 'Library only' });
  await expect(alreadyInAlbum).toHaveCount(0);
  await destination.selectOption({ label: 'November shoot' });
  await review.getByRole('button', { name: 'Import all' }).click();
  await expect(page.getByRole('button', { name: /^Preview Shot/ })).toHaveCount(50);
  await expect(page.getByRole('status')).toContainText('50 already in November shoot.');

  await page.getByRole('searchbox', { name: 'Search photos' }).fill('shot 0');
  const tiles = page.getByRole('button', { name: /^Preview Shot/ });
  await expect(tiles).toHaveCount(9);
  await page.getByRole('combobox', { name: 'Sort' }).selectOption('name-desc');
  await expect(tiles.first()).toHaveAccessibleName('Preview Shot 09.png');
  const smallWidth = (await tiles.first().boundingBox()).width;
  await page.getByRole('slider', { name: 'Thumbnail size' }).focus();
  await page.keyboard.press('End');
  await expect.poll(async () => (await tiles.first().boundingBox()).width).toBeGreaterThan(smallWidth);
  await tiles.first().click();
  const preview = page.getByRole('dialog', { name: 'Photo preview' });
  await expect(preview.getByRole('img', { name: 'Shot 09.png' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(preview.getByRole('img', { name: 'Shot 08.png' })).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(preview.getByRole('img', { name: 'Shot 09.png' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Favorite Shot 09.png' }).click();

  await page.getByRole('button', { name: 'New album', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Print candidates');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Import folder' }).click();
  await expect(destination.locator('option:checked')).toHaveText('Print candidates');
  await review.getByRole('checkbox', { name: 'Shot 09.png' }).check();
  await review.getByRole('button', { name: 'Import selected' }).click();
  await expect(tiles).toHaveCount(1);
  await expect(tiles.first()).toHaveAccessibleName('Preview Shot 09.png');

  await page.getByRole('button', { name: 'November shoot', exact: true }).click();
  await page.getByRole('button', { name: 'Edit album photos' }).click();
  await page.getByRole('checkbox', { name: 'Shot 09.png' }).uncheck();
  await page.getByRole('button', { name: 'Save album' }).click();
  await expect(page.getByRole('button', { name: 'Preview Shot 09.png' })).toHaveCount(0);

  await page.reload();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await expect(tiles).toHaveCount(50);
  await page.getByRole('button', { name: 'November shoot', exact: true }).click();
  await expect(tiles).toHaveCount(49);
  await page.getByRole('button', { name: 'Print candidates', exact: true }).click();
  await expect(tiles).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Favorite Shot 09.png' })).toHaveAttribute('aria-pressed', 'true');
});

test('reviews the photos in an album and advances with a keyboard choice', async ({ page }) => {
  await mockDesktop(page);
  await page.evaluate(() => { window.testDesktop.imported = window.testDesktop.photos.slice(3, 4); });
  await importAll(page);

  await page.getByRole('button', { name: 'New album', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Kyoto');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.evaluate(() => { window.testDesktop.imported = window.testDesktop.photos.slice(0, 2); });
  await importAll(page);
  await page.evaluate(() => { window.testDesktop.imported = window.testDesktop.photos.slice(2, 3); });
  await importAll(page);

  const opener = page.getByRole('button', { name: 'Review album' });
  await opener.click();
  const review = page.getByRole('dialog', { name: 'Review Kyoto' });
  await expect(review.getByRole('img', { name: 'Photo 01.png' })).toBeVisible();
  await page.keyboard.press('s');
  await expect(review.getByRole('img', { name: 'Photo 02.png' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(review.getByRole('img', { name: 'Photo 03.png' })).toBeVisible();
  await expect(review.getByRole('button', { name: 'Skip', exact: true })).toBeDisabled();
  await page.keyboard.press('ArrowLeft');
  await expect(review.getByRole('img', { name: 'Photo 02.png' })).toBeVisible();
  await expect(review.getByRole('button', { name: 'Add to Shortlist' })).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(review.getByRole('button', { name: 'Remove from Shortlist' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
});

test('reviews a Photo Stack without losing the current frame or an earlier choice', async ({ page }) => {
  await mockDesktop(page);
  await page.getByRole('button', { name: 'New album', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Kyoto');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.evaluate(() => {
    const state = window.testDesktop;
    state.imported = state.photos.slice(0, 4);
    state.analyzeStacks = photos => new Promise(resolve => {
      state.finishAnalysis = () => resolve([photos.slice(0, 3).map(({ id }) => id)]);
    });
  });
  await importAll(page);
  const opener = page.getByRole('button', { name: 'Review album' });
  await opener.click();

  const review = page.getByRole('dialog', { name: 'Review Kyoto' });
  await expect(review.getByRole('img', { name: 'Photo 01.png' })).toBeVisible();
  await expect(review.getByText('Looking for similar photos…')).toBeVisible();
  await page.keyboard.press('s');
  await expect(review.getByRole('img', { name: 'Photo 02.png' })).toBeVisible();
  await page.evaluate(() => window.testDesktop.finishAnalysis());

  await expect(review.getByText('Frame 2 of 3', { exact: true })).toBeVisible();
  await expect(review.getByText('Looking for similar photos…')).toBeHidden();
  await expect(review.getByRole('img', { name: 'Photo 02.png' })).toBeVisible();
  await expect(review.getByText('1 in Shortlist', { exact: true })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(review.getByRole('img', { name: 'Photo 03.png' })).toBeVisible();
  await page.keyboard.press('Backspace');
  await expect(review.getByRole('img', { name: 'Photo 01.png' })).toBeVisible();
  await expect(review.getByText('3 frames', { exact: true })).toBeVisible();
  await expect(review.getByText('1 of 2', { exact: true })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(review.getByRole('img', { name: 'Photo 04.png' })).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  const compare = review.getByRole('button', { name: 'Compare frames', exact: true });
  const coverThumbnails = review.locator('[data-stack-filmstrip] .photo-review-thumb-image img');
  await expect(coverThumbnails).toHaveCount(3);
  await page.keyboard.press('c');
  const reference = review.getByRole('group', { name: 'Reference frame', exact: true });
  const alternative = review.getByRole('group', { name: 'Comparison frame', exact: true });
  const strip = review.getByRole('group', { name: 'Stack frames' });
  await expect(reference.getByRole('img', { name: 'Photo 01.png' })).toBeVisible();
  await expect(alternative.getByRole('img', { name: 'Photo 02.png' })).toBeVisible();
  await expect(strip.getByRole('button')).toHaveCount(3);
  await expect(strip.locator('.photo-review-thumb-image img')).toHaveCount(3);
  await expect(reference.getByRole('button', { name: 'Remove Photo 01.png from Shortlist' })).toBeVisible();

  await page.keyboard.press('=');
  await expect(review.getByText('150%')).toBeVisible();
  await page.keyboard.press('-');
  await expect(review.getByText('100%')).toBeVisible();
  await page.keyboard.press('+');
  await page.keyboard.press('0');
  await expect(review.getByText('100%')).toBeVisible();
  await page.keyboard.press('2');
  await expect(review.getByText('2 in Shortlist', { exact: true })).toBeVisible();
  await page.keyboard.press('2');
  await strip.getByRole('button', { name: 'Photo 01.png', exact: true }).click();
  await expect(reference.getByRole('img', { name: 'Photo 01.png' })).toBeVisible();
  await expect(alternative.getByRole('img', { name: 'Photo 02.png' })).toBeVisible();

  await page.keyboard.press('b');
  await page.keyboard.press('ArrowRight');
  await expect(strip.getByRole('button', { name: 'Photo 03.png' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(reference.getByRole('img', { name: 'Photo 01.png' })).toBeVisible();
  await expect(alternative.getByRole('img', { name: 'Photo 03.png' })).toBeVisible();
  await page.keyboard.press('a');
  await strip.getByRole('button', { name: 'Photo 02.png', exact: true }).click();
  await expect(reference.getByRole('img', { name: 'Photo 02.png' })).toBeVisible();
  await expect(alternative.getByRole('img', { name: 'Photo 03.png' })).toBeVisible();
  await page.keyboard.press('1');
  await expect(review.getByText('2 in Shortlist', { exact: true })).toBeVisible();

  await page.keyboard.press('Backspace');
  await expect(compare).toBeFocused();
  await expect(coverThumbnails).toHaveCount(3);
  await expect(review.getByText('2 in Shortlist', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await opener.click();
  await expect(review.getByRole('img', { name: 'Photo 02.png' })).toBeVisible();
  await page.evaluate(() => window.testDesktop.finishAnalysis());
  await expect(review.getByText('Frame 2 of 3', { exact: true })).toBeVisible();
  await expect(review.getByText('2 in Shortlist', { exact: true })).toBeVisible();
  await expect(reference).toBeHidden();
  await compare.click();
  await expect(reference.getByRole('img', { name: 'Photo 02.png' })).toBeVisible();
});

test('inspects the same normalized detail in both comparison frames and their replacements', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page, true, {
    'photo-2': { color: '#628858', width: 600, height: 600 },
    'photo-3': { color: '#604a80', width: 360, height: 600 },
  });
  await page.getByRole('button', { name: 'New album', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Kyoto');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.evaluate(() => {
    window.testDesktop.analyzeStacks = photos => [photos.map(({ id }) => id)];
  });
  await importAll(page);
  await page.getByRole('button', { name: 'Review album' }).click();

  const review = page.getByRole('dialog', { name: 'Review Kyoto' });
  await review.getByRole('button', { name: 'Compare frames', exact: true }).click();
  const reference = review.getByRole('group', { name: 'Reference photo inspection' });
  const alternative = review.getByRole('group', { name: 'Comparison photo inspection' });
  const leftImage = reference.getByRole('img', { name: 'Photo 01.png' });
  const rightImage = alternative.getByRole('img', { name: 'Photo 02.png' });
  await expect(leftImage).toBeVisible();
  await expect(rightImage).toBeVisible();
  const stripImages = review.getByRole('group', { name: 'Stack frames' }).locator('img');
  await expect(stripImages).toHaveCount(3);
  for (const thumbnail of await stripImages.all()) await expect(thumbnail).toBeInViewport({ ratio: 1 });
  const leftFit = await leftImage.boundingBox();
  const rightFit = await rightImage.boundingBox();
  await review.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(async () => (await leftImage.boundingBox()).width / leftFit.width).toBeCloseTo(1.5, 1);
  await expect.poll(async () => (await rightImage.boundingBox()).width / rightFit.width).toBeCloseTo(1.5, 1);

  const bounds = await reference.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2 + 35, bounds.y + bounds.height / 2 - 22, { steps: 3 });
  await page.mouse.up();

  async function center(viewport, image) {
    const stage = await viewport.boundingBox();
    const frame = await image.boundingBox();
    return [(stage.x + stage.width / 2 - frame.x) / frame.width, (stage.y + stage.height / 2 - frame.y) / frame.height];
  }
  const [x, y] = await center(reference, leftImage);
  expect(x).toBeLessThan(0.45);
  expect(y).toBeGreaterThan(0.55);
  const [otherX, otherY] = await center(alternative, rightImage);
  expect(otherX).toBeCloseTo(x, 2);
  expect(otherY).toBeCloseTo(y, 2);

  await review.getByRole('group', { name: 'Stack frames' }).getByRole('button', { name: 'Photo 03.png' }).click();
  const replacement = alternative.getByRole('img', { name: 'Photo 03.png' });
  await expect(replacement).toBeVisible();
  const [replacementX, replacementY] = await center(alternative, replacement);
  expect(replacementX).toBeCloseTo(x, 2);
  expect(replacementY).toBeCloseTo(y, 2);
  const back = review.getByRole('button', { name: 'Back to review' });
  await expect(back).toBeInViewport({ ratio: 1 });
  await review.getByRole('button', { name: 'Fit', exact: true }).click();
  const [centerX, centerY] = await center(alternative, replacement);
  expect(centerX).toBeCloseTo(0.5, 2);
  expect(centerY).toBeCloseTo(0.5, 2);
});

test('keeps reviewing individual photos after analysis fails and an earlier result arrives', async ({ page }) => {
  await mockDesktop(page);
  await page.getByRole('button', { name: 'New album', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Kyoto');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await importAll(page);
  await page.evaluate(() => {
    const state = window.testDesktop;
    state.analyzeStacks = photos => {
      if (state.completeEarlierAnalysis) return Promise.reject(new Error('Analysis unavailable'));
      return new Promise(resolve => {
        state.completeEarlierAnalysis = () => resolve([photos.map(({ id }) => id)]);
      });
    };
  });

  const opener = page.getByRole('button', { name: 'Review album' });
  await opener.click();
  const review = page.getByRole('dialog', { name: 'Review Kyoto' });
  await expect(review.getByRole('img', { name: 'Photo 01.png' })).toBeVisible();
  await page.keyboard.press('Escape');
  await opener.click();
  await page.evaluate(() => window.testDesktop.completeEarlierAnalysis());

  await expect(review.getByRole('img', { name: 'Photo 01.png' })).toBeVisible();
  await page.keyboard.press('s');
  await expect(review.getByText('2 of 3', { exact: true })).toBeVisible();
  await expect(review.getByText('Looking for similar photos…')).toBeHidden();
  await expect(review.getByRole('img', { name: 'Photo 02.png' })).toBeVisible();
  await expect(review.getByText('1 in Shortlist', { exact: true })).toBeVisible();
});

test('resumes an album review after reopening Ritagli and identifies a newly imported photo', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page);
  await page.getByRole('button', { name: 'New album', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Kyoto');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.evaluate(() => { window.testDesktop.imported = window.testDesktop.photos.slice(0, 2); });
  await importAll(page);

  const opener = page.getByRole('button', { name: 'Review album' });
  const review = page.getByRole('dialog', { name: 'Review Kyoto' });
  await opener.click();
  await page.keyboard.press('s');
  await expect(review.getByRole('img', { name: 'Photo 02.png' })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.reload();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await page.getByRole('button', { name: 'Kyoto' }).click();
  await page.evaluate(() => { window.testDesktop.imported = window.testDesktop.photos.slice(2, 3); });
  await importAll(page);

  await opener.click();
  await expect(review.getByRole('img', { name: 'Photo 02.png' })).toBeVisible();
  await expect(review.getByText('1 in Shortlist', { exact: true })).toBeVisible();
  await expect(review.getByText('1 new photo', { exact: true })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(review.getByRole('img', { name: 'Photo 03.png' })).toBeVisible();
  await expect(review.getByText('New', { exact: true })).toBeVisible();
  await page.keyboard.press('s');
  await expect(review.getByText('2 in Shortlist', { exact: true })).toBeVisible();
  await expect(review.getByText('New', { exact: true })).toBeHidden();
});

test('keeps the same photo’s Shortlist choices independent in two albums and in Favorites', async ({ page }) => {
  await mockDesktop(page);
  await page.evaluate(() => { window.testDesktop.imported = window.testDesktop.photos.slice(0, 1); });
  for (const name of ['Kyoto', 'Print candidates']) {
    await page.getByRole('button', { name: 'New album', exact: true }).click();
    await page.getByRole('textbox', { name: 'Name' }).fill(name);
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await importAll(page);
  }

  const opener = page.getByRole('button', { name: 'Review album' });
  const favorite = page.getByRole('button', { name: 'Favorite Photo 01.png' });
  await favorite.click();
  await page.getByRole('button', { name: 'Kyoto' }).click();
  await opener.click();
  const kyoto = page.getByRole('dialog', { name: 'Review Kyoto' });
  await page.keyboard.press('s');
  await expect(kyoto.getByText('1 in Shortlist', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Print candidates' }).click();
  await opener.click();
  const prints = page.getByRole('dialog', { name: 'Review Print candidates' });
  await expect(prints.getByRole('img', { name: 'Photo 01.png' })).toBeVisible();
  await expect(prints.getByText('0 in Shortlist', { exact: true })).toBeVisible();
  await prints.getByRole('button', { name: 'Add to Shortlist', exact: true }).click();
  await prints.getByRole('button', { name: 'Remove from Shortlist', exact: true }).click();
  await expect(prints.getByText('0 in Shortlist', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(favorite).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Kyoto' }).click();
  await opener.click();
  await expect(kyoto.getByRole('button', { name: 'Remove from Shortlist', exact: true })).toBeVisible();
});

test('concurrent thumbnail consumers share a request and cancel independently', async ({ page }) => {
  await mockDesktop(page, false);
  const result = await page.evaluate(async () => {
    const { mountablePhotoImage } = await import('/src/original-images.ts');
    const state = window.testDesktop;
    state.holdImages = true;
    const original = state.photos[0];
    const controller = new AbortController();
    const canceled = mountablePhotoImage(original, 160, controller.signal).catch(error => error.name);
    const first = mountablePhotoImage(original, 160);
    const second = mountablePhotoImage(original, 160);
    controller.abort();
    const reason = await canceled;
    for (const release of state.heldImages) release();
    const [left, right] = await Promise.all([first, second]);
    const leftHost = document.createElement('div');
    const rightHost = document.createElement('div');
    leftHost.append(left);
    rightHost.append(right);
    return {
      reason, requests: state.imageRequests,
      independentlyMounted: leftHost.firstChild === left && rightHost.firstChild === right,
      widths: [left.naturalWidth, right.naturalWidth],
    };
  });
  expect(result).toEqual({ reason: 'AbortError', requests: ['photo-1'], independentlyMounted: true, widths: [600, 600] });
});

test('scrolling a large import drops queued thumbnails outside the visible grid', async ({ page }) => {
  await mockDesktop(page);
  await page.evaluate(() => {
    const desktop = window.testDesktop;
    desktop.imported = Array.from({ length: 1674 }, (_, index) => ({
      id: String(index), path: `/shoot/${index}.jpg`, name: `${index}.jpg`, modified: 1674 - index,
    }));
  });
  await importAll(page);
  await expect(page.getByRole('status')).toHaveText('Imported 1674 photos.');
  await page.evaluate(() => sessionStorage.setItem('hold-library-thumbnails', 'true'));
  await page.reload();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await page.waitForFunction(() => window.testDesktop.heldImages.length === 4);
  await page.locator('.library-scroll').evaluate(async (element) => {
    element.scrollTop = element.scrollHeight;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await page.evaluate(() => window.testDesktop.heldImages.splice(0).forEach((release) => release()));
  await page.waitForFunction(() => window.testDesktop.imageRequests.length >= 8);
  const nextRequests = await page.evaluate(() => window.testDesktop.imageRequests.slice(4, 8).map(Number));
  expect(nextRequests.every((index) => index >= 1640)).toBe(true);
  await page.evaluate(() => {
    window.testDesktop.holdImages = false;
    window.testDesktop.heldImages.splice(0).forEach((release) => release());
  });
  await expect(page.getByRole('button', { name: 'Preview 1673.jpg', exact: true }).locator('canvas')).toBeVisible();
});

function selectionActions(page) {
  return page.getByRole('group', { name: 'Selection actions', exact: true });
}

async function openReplacement(page) {
  const actions = selectionActions(page);
  await actions.getByRole('button', { name: 'More', exact: true }).click();
  await actions.getByRole('button', { name: 'Replace media', exact: true }).click();
}

test('import, place, crop, reopen, swipe and export Portrait', async ({ page }) => {
  await mockDesktop(page);
  await importAll(page);
  await expect(page.getByRole('status')).toHaveText('Imported 3 photos.');
  await importAll(page);
  await expect(page.getByRole('status')).toHaveText('These originals are already in the Library.');
  await page.getByRole('button', { name: 'Preview Photo 01.png' }).click();
  await expect(page.getByRole('img', { name: 'Photo 01.png' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('img', { name: 'Photo 02.png' })).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  await createCarousel(page, /^Portrait/, 'Synthetic shoot');
  const first = page.locator('#canvas-host canvas').first();
  await first.click({ position: { x: 155, y: 130 } });
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Use Photo/ })).toHaveCount(3);
  await page.getByRole('button', { name: 'Use Photo 01.png' }).click();
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  const adjust = selectionActions(page).getByRole('button', { name: 'Adjust', exact: true });
  await adjust.focus();
  await page.keyboard.press('Enter');
  const adjustment = page.getByRole('group', { name: 'Adjust media' });
  await expect(adjustment.getByRole('button', { name: 'Done', exact: true })).toBeFocused();
  await page.getByRole('slider', { name: 'Zoom' }).fill('1.75');
  await expect(first).toBeVisible();
  let point;
  await expect.poll(async () => Boolean(point = await first.boundingBox())).toBe(true);
  await page.mouse.move(point.x + 140, point.y + 100);
  await page.mouse.down();
  await page.mouse.move(point.x + 215, point.y + 125, { steps: 12 });
  await page.mouse.up();
  await adjustment.getByRole('button', { name: 'Done', exact: true }).click();
  const crop = () => page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')).projects[0].composition.layers[0].crop);
  await expect.poll(async () => (await crop()).zoom).toBe(1.75);
  expect((await crop()).x).toBeLessThan(0.5);

  await page.reload();
  await page.getByRole('button', { name: 'Resume Synthetic shoot', exact: true }).click();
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
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  expect(await exportDimensions(page)).toEqual([
    ['01.jpg', 1080, 1350], ['02.jpg', 1080, 1350], ['03.jpg', 1080, 1350], ['04.jpg', 1080, 1350],
  ]);
});

test('frame movement, draft crop and reframe, and Add preserve the active selection', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page);
  await importAll(page);
  await createCarousel(page, /^Portrait/, 'Adjustment workflow');
  const canvas = page.locator('#canvas-host canvas').first();
  await canvas.click({ position: { x: 110, y: 110 } });
  await page.getByRole('button', { name: 'Use Photo 01.png' }).click();
  const navigator = page.getByRole('group', { name: 'Slides', exact: true });
  const navigatorY = (await navigator.boundingBox()).y;
  const properties = page.getByRole('complementary', { name: 'Properties', exact: true });
  await expect(properties).toBeHidden();
  const frame = () => page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')).projects[0].composition.layers[0]);
  const original = await frame();

  const canvasBounds = async () => {
    let box;
    await expect.poll(async () => Boolean(box = await canvas.boundingBox())).toBe(true);
    return box;
  };
  const dragMedia = async () => {
    const box = await canvasBounds();
    await page.mouse.move(box.x + 110, box.y + 110);
    await page.mouse.down();
    await page.mouse.move(box.x + 142, box.y + 126, { steps: 4 });
    await page.mouse.up();
  };

  await canvas.click({ position: { x: 110, y: 110 } });
  await dragMedia();
  await expect.poll(async () => (await frame()).x).toBeGreaterThan(original.x);
  const moved = await frame();
  expect(moved.y).toBeGreaterThan(original.y);
  expect(moved.crop).toEqual(original.crop);

  const adjust = selectionActions(page).getByRole('button', { name: 'Adjust', exact: true });
  const adjustment = page.getByRole('group', { name: 'Adjust media' });
  const host = page.getByLabel('Continuous canvas');
  await expect(host).toHaveAccessibleDescription('Frame 1 · Photo 01.png');
  const quickActions = selectionActions(page);
  const more = quickActions.getByRole('button', { name: 'More', exact: true });
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(quickActions.getByRole('button', { name: 'Replace media' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await more.click();
  await quickActions.getByRole('button', { name: 'Properties' }).click();
  await expect(properties.getByText('Frame 1 · Photo 01.png')).toBeVisible();
  expect((await navigator.boundingBox()).y).toBe(navigatorY);
  await page.keyboard.press('Escape');
  await expect(properties).toBeHidden();

  await adjust.focus();
  await page.keyboard.press('Space');
  await expect(properties).toBeVisible();
  await expect(quickActions).toBeHidden();
  expect((await navigator.boundingBox()).y).toBe(navigatorY);
  await adjustment.getByRole('slider', { name: 'Zoom' }).fill('2.1');
  await dragMedia();
  await adjustment.getByRole('button', { name: 'Crop', exact: true }).click();
  const aspect = adjustment.locator('#crop-aspect');
  const presets = adjustment.getByRole('group', { name: 'Crop presets' });
  await expect(presets.getByRole('button')).toHaveCount(8);
  await presets.getByRole('button', { name: '1:1', exact: true }).click();
  const bounds = await canvasBounds();
  const scale = bounds.width / 360;
  const cropTopY = bounds.y + (moved.y + (moved.h - moved.w * 0.6) / 2) * scale;
  await page.mouse.move(bounds.x + (moved.x + moved.w * 0.48) * scale, cropTopY);
  await page.mouse.down();
  await page.mouse.move(bounds.x + (moved.x + moved.w * 0.48) * scale, cropTopY + 14, { steps: 4 });
  await page.mouse.up();
  await expect(aspect).toHaveText('Aspect Custom');
  expect(await frame()).toEqual(moved);
  await page.keyboard.press('Escape');
  await expect(adjustment).toBeHidden();
  await expect(properties).toBeHidden();
  await expect(adjust).toBeFocused();
  expect((await navigator.boundingBox()).y).toBe(navigatorY);
  await expect(host).toHaveAccessibleDescription('Frame 1 · Photo 01.png');
  expect(await frame()).toEqual(moved);

  await adjust.click();
  await expect(adjustment.getByRole('slider', { name: 'Zoom' })).toHaveValue('1');
  await adjustment.getByRole('slider', { name: 'Zoom' }).fill('1.9');
  await dragMedia();
  await adjustment.getByRole('button', { name: 'Crop', exact: true }).click();
  await adjustment.getByRole('button', { name: '4:5', exact: true }).click();
  const done = adjustment.getByRole('button', { name: 'Done', exact: true });
  const doneBounds = await done.boundingBox();
  expect(doneBounds.x).toBeGreaterThanOrEqual(0);
  expect(doneBounds.x + doneBounds.width).toBeLessThanOrEqual(760);
  expect(doneBounds.y + doneBounds.height).toBeLessThanOrEqual(600);
  await done.click();
  await expect.poll(async () => (await frame()).crop.zoom).toBe(1.9);
  const applied = await frame();
  expect(applied).toEqual({ ...moved, crop: { x: expect.any(Number), y: expect.any(Number), zoom: 1.9, ratio: 0.8 } });
  expect(applied.crop.x).toBeLessThan(original.crop.x);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(frame).toEqual(moved);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect.poll(frame).toEqual(applied);

  const add = page.getByRole('button', { name: 'Add', exact: true });
  await add.click();
  await expect(host).toHaveAccessibleDescription('Frame 1 · Photo 01.png');
  await expect(page.getByRole('button', { name: 'Media', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(add).toBeFocused();
  await expect(adjust).toBeVisible();
  await add.click();
  for (const name of [/^Preview$/, /^Export/]) {
    const control = await page.getByRole('button', { name }).boundingBox();
    expect(control.x + control.width).toBeLessThanOrEqual(760);
  }
  for (const name of ['Media', 'Text', 'Sticker', 'Frame', 'Grid']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Frame', exact: true }).click();
  await page.getByRole('button', { name: 'Add plain frame', exact: true }).click();
  await expect(host).toHaveAccessibleDescription('Frame 5');
  await expect(page.getByRole('button', { name: 'Choose media', exact: true })).toBeVisible();
});

test('camera frames retain their artwork and confine the photo to the screen in preview and export', async ({ page }) => {
  await mockDesktop(page);
  await importAll(page);
  await createCarousel(page, 'Blank 4:5', 'Camera frame study');
  await chooseEditorInsertion(page, 'Frame');
  const picker = page.getByRole('dialog', { name: 'Frames' });
  await expect(picker.locator('.picker-card')).toHaveCount(7);
  await expect.poll(() => picker.locator('img').evaluateAll(images => images.every(image => image.complete && image.naturalWidth > 0))).toBe(true);
  await picker.getByRole('button', { name: 'Sony Cyber-shot Hot Pink', exact: true }).click();
  const chooseMedia = selectionActions(page).getByRole('button', { name: 'Choose media', exact: true });
  await expect(chooseMedia).toBeFocused();
  const trash = selectionActions(page).getByRole('button', { name: 'Delete layer', exact: true });
  await expect(trash).toBeVisible();
  await expect(trash.locator('svg')).toBeVisible();

  const savedFrame = () => page.evaluate(() =>
    JSON.parse(localStorage.getItem('synthetic-library')).projects[0].composition.layers[0]);
  await expect.poll(savedFrame).toMatchObject({ artworkId: 'sony-dsc-w55-hot-pink' });
  const inserted = await savedFrame();
  await propertiesToggle(page).click();
  const geometry = page.getByRole('group', { name: 'Geometry' });
  await geometry.getByRole('spinbutton', { name: 'Width' }).fill('240');
  await geometry.getByRole('spinbutton', { name: 'Width' }).press('Tab');
  await expect(geometry.getByRole('spinbutton', { name: 'Height' })).toHaveValue(String(Math.round(240 * inserted.h / inserted.w)));

  await propertiesToggle(page).click();

  const inspectPreview = async () => {
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    const frame = await savedFrame();
    const point = (x, y) => [(frame.x + frame.w * x) / 360, (frame.y + frame.h * y) / 450];
    const positions = [point(0.33, 0.55), point(0.90, 0.47), [0.02, 0.02]];
    const colors = await page.locator('#swipe canvas').first().evaluate((canvas, points) =>
      points.map(([x, y]) => [...canvas.getContext('2d').getImageData(Math.round(x * canvas.width), Math.round(y * canvas.height), 1, 1).data].slice(0, 3)),
    positions);
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    return { colors, positions };
  };

  const empty = await inspectPreview();
  expect(empty.colors[0]).toEqual(empty.colors[2]);
  expect(empty.colors[1]).not.toEqual(empty.colors[2]);
  await chooseMedia.click();
  await page.getByRole('button', { name: 'Use Photo 01.png' }).click();
  const adjust = selectionActions(page).getByRole('button', { name: 'Adjust', exact: true });
  await adjust.click();
  await page.getByRole('slider', { name: 'Zoom' }).fill('1.5');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect.poll(savedFrame).toMatchObject({ photoId: 'photo-1', crop: { zoom: 1.5 } });
  await page.reload();
  await page.getByRole('button', { name: 'Resume Camera frame study' }).click();
  await expect(adjust).toBeEnabled();
  const filled = await inspectPreview();
  expect(filled.colors[0]).toEqual([52, 141, 173]);
  expect(filled.colors[1]).toEqual(empty.colors[1]);
  expect(filled.colors[2]).toEqual(empty.colors[2]);

  expect(await exportDimensions(page)).toEqual([['01.jpg', 1080, 1350]]);
  const exported = await page.evaluate(async points => {
    const image = await createImageBitmap(new Blob([new Uint8Array(window.testDesktop.exports[0].bytes)], { type: 'image/jpeg' }));
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    return points.map(([x, y]) => [...ctx.getImageData(Math.round(x * canvas.width), Math.round(y * canvas.height), 1, 1).data].slice(0, 3));
  }, filled.positions);
  // JPEG compression and the different canvas resolution can shift the sampled colors slightly.
  for (const [index, expected] of filled.colors.entries()) {
    expect(Math.max(...expected.map((channel, i) => Math.abs(channel - exported[index][i])))).toBeLessThan(30);
  }
  await trash.click();
  await expect.poll(savedFrame).toBeUndefined();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(savedFrame).toMatchObject({ artworkId: 'sony-dsc-w55-hot-pink', photoId: 'photo-1' });
});

test('selection actions stay beside media or yield to Properties when space runs out', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page);
  await page.evaluate(() => {
    const photos = window.testDesktop.photos;
    const crop = { x: 0.5, y: 0.5, zoom: 1 };
    localStorage.setItem('synthetic-library', JSON.stringify({
      version: 1, photos, albums: [], favorites: [], zoom: 170,
      projects: [{
        id: 'selection-edges', name: 'Selection edges', updated: Date.now(),
        composition: {
          template: 'blank-portrait', ratio: '4:5', count: 4, background: { color: '#efebe1' }, slides: {},
          layers: [
            { id: 'top', kind: 'frame', x: -25, y: 8, w: 100, h: 88, photoId: photos[0].id, crop },
            { id: 'middle', kind: 'frame', x: 120, y: 145, w: 102, h: 100, photoId: photos[1].id, crop },
            { id: 'full-height', kind: 'frame', x: 360, y: -160, w: 320, h: 770, photoId: photos[2].id, crop },
            { id: 'small', kind: 'frame', x: 75, y: 84, w: 55, h: 62, photoId: photos[3].id, crop },
          ],
        },
      }],
    }));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Resume Selection edges' }).click();
  const host = page.getByLabel('Continuous canvas');
  const actions = selectionActions(page);
  const navigator = page.getByRole('group', { name: 'Slides', exact: true });
  const navigatorY = (await navigator.boundingBox()).y;
  const properties = page.getByRole('complementary', { name: 'Properties', exact: true });
  const clickImage = async (slide, x, y) => {
    const canvas = host.locator('canvas').nth(slide);
    let box;
    await expect.poll(async () => Boolean(box = await canvas.boundingBox())).toBe(true);
    const scale = box.width / 360;
    await canvas.click({ position: { x: x * scale, y: y * scale } });
  };
  await clickImage(0, 16, 40);
  await expect(properties).toBeHidden();
  await expect(actions).toBeVisible();
  const canvas = await host.locator('canvas').first().boundingBox();
  const below = await actions.boundingBox();
  expect(below.y).toBeGreaterThan(canvas.y + 96 * canvas.width / 360);
  expect(below.x).toBeGreaterThanOrEqual((await host.boundingBox()).x);
  expect(below.x + below.width).toBeLessThanOrEqual(760);
  const more = actions.getByRole('button', { name: 'More', exact: true });
  await more.click();
  const menu = actions.getByRole('group', { name: 'More selection actions', exact: true });
  const menuBounds = await menu.boundingBox();
  const stage = await host.boundingBox();
  expect(menuBounds.x).toBeGreaterThanOrEqual(stage.x);
  expect(menuBounds.x + menuBounds.width).toBeLessThanOrEqual(stage.x + stage.width);
  expect(menuBounds.y).toBeGreaterThanOrEqual(stage.y);
  expect(menuBounds.y + menuBounds.height).toBeLessThanOrEqual(stage.y + stage.height);
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();

  await clickImage(0, 310, 300);
  await clickImage(0, 104, 112);
  await more.click();
  await expect(menu).toBeVisible();
  const resize = { x: canvas.x + 126 * canvas.width / 360, y: canvas.y + 142 * canvas.width / 360 };
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, resize)).toBe('CANVAS');
  await page.keyboard.press('Escape');

  await clickImage(0, 150, 185);
  const above = await actions.boundingBox();
  expect(above.y + above.height).toBeLessThan(canvas.y + 145 * canvas.width / 360);
  await page.getByRole('button', { name: 'Properties', exact: true }).click();
  await expect(properties.getByRole('heading', { name: 'Frame 2 · Photo 02.png' })).toBeVisible();
  await clickImage(1, 55, 75);
  await expect(properties.getByRole('heading', { name: 'Frame 3 · Photo 03.png' })).toBeVisible();
  await expect(actions).toBeHidden();
  const adjust = properties.getByRole('button', { name: 'Adjust', exact: true });
  await adjust.focus();
  await page.keyboard.press('Enter');
  const draft = properties.getByRole('group', { name: 'Adjust media' });
  await draft.getByRole('slider', { name: 'Zoom' }).fill('2');
  await draft.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(adjust).toBeFocused();
  await expect(actions).toBeHidden();
  expect((await navigator.boundingBox()).y).toBe(navigatorY);
  await page.keyboard.press('Enter');
  await expect(draft.getByRole('slider', { name: 'Zoom' })).toHaveValue('1');
});

test('Preview swipes across a cut and returns to the same edit', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockDesktop(page, false);
  await page.evaluate(() => {
    localStorage.setItem('synthetic-library', JSON.stringify({
      version: 1, photos: [], albums: [], favorites: [], zoom: 170,
      projects: [{
        id: 'seam-preview', name: 'Seam study', selected: [], editorSlide: 2, editorLayer: 'seam',
        updated: Date.now(),
        composition: {
          template: 'blank-portrait', ratio: '4:5', count: 6, background: { color: '#efebe1' }, slides: {},
          layers: [{
            id: 'seam', kind: 'frame', x: 1020, y: 100, w: 120, h: 200,
            fill: { color: '#348dad' }, crop: { x: 0.5, y: 0.5, zoom: 1 },
          }],
        },
      }],
    }));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Resume Seam study', exact: true }).click();
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  const selected = page.getByRole('group', { name: 'Select layer' }).getByRole('button', { name: /^Frame 1/ });
  await expect(selected).toHaveAttribute('aria-pressed', 'true');
  await propertiesToggle(page).click();
  const editor = page.getByLabel('Continuous canvas');
  const offset = await editor.evaluate(async (element) => {
    const width = element.querySelector('canvas').getBoundingClientRect().width;
    element.scrollLeft = width * 2.25;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return element.scrollLeft;
  });

  const openPreview = page.getByRole('button', { name: 'Preview', exact: true });
  await openPreview.click();
  const dialog = page.getByRole('dialog', { name: 'Carousel preview' });
  const swipe = dialog.getByLabel('Swipe through slides');
  const counter = dialog.getByText('3 / 6', { exact: true });
  await expect(counter).toBeVisible();
  await expect(swipe).toBeFocused();
  await expect(dialog.getByRole('group', { name: 'Editing tools' })).toHaveCount(0);
  const viewport = await swipe.boundingBox();
  const slides = swipe.locator('canvas');
  const resting = await slides.nth(2).boundingBox();
  expect(Math.abs(resting.x - viewport.x)).toBeLessThan(2);
  expect(Math.abs(resting.width - viewport.width)).toBeLessThan(2);

  const centerX = viewport.x + viewport.width / 2;
  const centerY = viewport.y + viewport.height / 2;
  await page.mouse.move(centerX, centerY);
  await page.mouse.down();
  await page.mouse.move(centerX - viewport.width / 3, centerY, { steps: 5 });
  const previous = await slides.nth(2).boundingBox();
  const neighbor = await slides.nth(3).boundingBox();
  expect(neighbor.x).toBeGreaterThan(viewport.x);
  expect(neighbor.x).toBeLessThan(viewport.x + viewport.width);
  expect(Math.abs(previous.x + previous.width - neighbor.x)).toBeLessThan(2);
  const seam = (canvas, right) => canvas.evaluate((element, rightEdge) => {
    const context = element.getContext('2d');
    const y = Math.round(element.height * 0.4);
    return [...context.getImageData(rightEdge ? element.width - 2 : 1, y, 1, 1).data];
  }, right);
  await expect.poll(() => seam(slides.nth(2), true)).toEqual([52, 141, 173, 255]);
  await expect.poll(() => seam(slides.nth(3), false)).toEqual([52, 141, 173, 255]);
  await page.mouse.up();
  await expect(dialog.getByText('4 / 6', { exact: true })).toBeVisible();

  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByText('5 / 6', { exact: true })).toBeVisible();
  await page.mouse.wheel(-60, 0);
  await expect(dialog.getByText('4 / 6', { exact: true })).toBeVisible();
  await page.keyboard.press('Delete');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(openPreview).toBeFocused();
  await expect(editor).toHaveAccessibleDescription('Frame 1');
  const properties = page.getByRole('complementary', { name: 'Properties', exact: true });
  await expect(properties.getByRole('heading', { name: 'Frame 1', exact: true })).toBeVisible();
  await expect(properties.getByLabel('X', { exact: true })).toHaveValue('1020');
  expect(await editor.evaluate(element => element.scrollLeft)).toBe(offset);
  await openPreview.press('Enter');
  await expect(counter).toBeVisible();
});

test('fill all 20 Monthly slots, preserve a seam, relink, restore and export square slides', async ({ page }) => {
  test.setTimeout(60_000);
  await mockDesktop(page);
  await page.evaluate(() => { window.testDesktop.imported = window.testDesktop.photos; });
  await importAll(page, 'Import photos');
  await expect(page.getByRole('status')).toHaveText('Imported 20 photos.');
  await createCarousel(page, 'Blank 4:5');
  await page.getByRole('button', { name: 'Photos', exact: true }).click();
  await page.getByLabel('Project options').click();
  await page.getByRole('button', { name: 'Change template' }).click();
  await expect(page.locator('.template-card')).toHaveCount(23);
  await page.getByRole('button', { name: /^Monthly/ }).click();
  await page.getByRole('dialog', { name: 'Monthly' }).getByRole('button', { name: 'Use this template' }).click();
  await page.getByRole('button', { name: 'Apply template' }).click();
  await expect(page.getByRole('combobox', { name: 'Jump to slide' }).locator('option:checked')).toHaveText('Slide 1 of 8');
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  const frameIds = await page.getByRole('group', { name: 'Select layer' }).getByRole('button', { name: /^Frame / })
    .evaluateAll((buttons) => buttons.map((button) => button.dataset.action).reverse());
  const selectLayer = (action) => page.locator(`button[data-action="${action}"]`).click();
  expect(frameIds).toHaveLength(20);
  for (const [index, frameId] of frameIds.entries()) {
    await selectLayer(frameId);
    await page.getByRole('button', { name: `Place Photo ${String(index + 1).padStart(2, '0')}.png` }).click();
  }
  await selectLayer(frameIds[1]);
  const properties = page.getByRole('complementary', { name: 'Properties', exact: true });
  await page.getByRole('button', { name: 'Properties', exact: true }).click();
  await properties.getByLabel('X', { exact: true }).fill('298');
  await properties.getByLabel('X', { exact: true }).press('Tab');
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  const layer = page.locator(`button[data-action="${frameIds[1]}"]`);
  await layer.focus();
  const higherLayers = await layer.evaluate((row) => [...row.parentElement.children].indexOf(row));
  for (let index = 0; index < higherLayers; index++) await page.keyboard.press('Alt+ArrowUp');
  await page.getByRole('button', { name: 'Fill', exact: true }).click();
  await page.getByLabel('Texture').selectOption('steel');
  await page.getByRole('slider', { name: 'Intensity' }).fill('0.4');
  const savedComposition = () => page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')).projects[0].composition);
  await expect.poll(async () => (await savedComposition()).background.intensity).toBe(0.4);
  const composition = await savedComposition();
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
  await page.getByRole('button', { name: 'Close', exact: true }).click();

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

  await page.evaluate(() => { window.testDesktop.missing = ['photo-2']; });
  expect((await exportDimensions(page)).length).toBe(8);
  await page.getByRole('button', { name: 'Relink 1 missing original', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Relinked 1 photo.');

  await page.getByLabel('Project options').click();
  await page.getByRole('button', { name: 'Change template' }).click();
  await page.getByRole('button', { name: /^Diptychs/ }).click();
  await page.getByRole('dialog', { name: 'Diptychs' }).getByRole('button', { name: 'Use this template' }).click();
  await page.getByRole('dialog', { name: 'Confirm template change' }).getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Back to project' }).click();
  await expect(page.getByRole('button', { name: 'Next slide' })).toBeEnabled();
  const templateId = () => page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')).projects[0].composition.template);
  expect(await templateId()).toBe('monthly');
  await page.getByLabel('Project options').click();
  await page.getByRole('button', { name: 'Change template' }).click();
  await page.getByRole('button', { name: /^Diptychs/ }).click();
  await page.getByRole('dialog', { name: 'Diptychs' }).getByRole('button', { name: 'Use this template' }).click();
  await page.getByRole('button', { name: 'Apply template' }).click();
  await expect(page.getByRole('complementary', { name: 'Photo Library' }).getByRole('button', { name: /^Place Photo/ })).toHaveCount(20);
  await page.getByLabel('Project options').click();
  await page.getByRole('button', { name: 'Restore layout' }).click();
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Select layer' }).getByRole('button')).toHaveCount(25);
  await page.getByLabel('Project options').click();
  await page.getByRole('button', { name: 'Restore layout' }).click();
  expect(await exportDimensions(page)).toEqual([
    ['01.jpg', 1080, 1080], ['02.jpg', 1080, 1080], ['03.jpg', 1080, 1080], ['04.jpg', 1080, 1080],
  ]);

  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(page.getByRole('heading', { name: 'Untitled carousel Copy' })).toBeVisible();
});

test('favorites and album membership stay independent of placements', async ({ page }) => {
  await mockDesktop(page);
  await importAll(page);
  await expect(page.getByRole('status')).toHaveText('Imported 3 photos.');
  await page.getByRole('button', { name: 'Favorite Photo 01.png' }).click();
  await page.getByRole('button', { name: 'Favorites', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Preview Photo 01.png' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Preview Photo 02.png' })).toHaveCount(0);
  await page.getByRole('button', { name: 'New album', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('October shoot');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.getByRole('button', { name: 'Add photos' }).click();
  await page.getByRole('checkbox', { name: 'Photo 02.png' }).check();
  await page.getByRole('checkbox', { name: 'Photo 03.png' }).check();
  await page.getByRole('button', { name: 'Save album' }).click();
  await expect(page.getByRole('button', { name: 'Preview Photo 02.png' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Preview Photo 03.png' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Preview Photo 01.png' })).toHaveCount(0);
  await createCarousel(page, /^Portrait/);
  await page.getByRole('button', { name: 'Photos', exact: true }).click();
  const browser = page.getByRole('complementary', { name: 'Photo Library' });
  await browser.getByRole('combobox', { name: 'Album', exact: true }).selectOption({ label: 'October shoot' });
  await expect(browser.getByRole('button', { name: 'Place Photo 02.png' })).toBeVisible();
  await expect(browser.getByRole('button', { name: 'Place Photo 03.png' })).toBeVisible();
  await expect(browser.getByRole('button', { name: 'Place Photo 01.png' })).toHaveCount(0);
  const source = await page.getByRole('button', { name: 'Place Photo 02.png' }).boundingBox();
  const target = await page.locator('#canvas-host canvas').first().boundingBox();
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width * 0.4, target.y + target.height * 0.4, { steps: 12 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await selectionActions(page).getByRole('button', { name: 'More', exact: true }).click();
  await expect(selectionActions(page).getByRole('button', { name: 'Replace media', exact: true })).toBeVisible();

  await page.evaluate(() => { window.testDesktop.missing = ['photo-2']; });
  await page.evaluate(() => window.testDesktop.focus());
  await page.getByRole('button', { name: 'Relink 1 missing original', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Relinked 1 photo.');
  await page.getByLabel('Project options').click();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await page.getByRole('button', { name: 'All photos', exact: true }).click();
  await importAll(page);
  await expect(page.getByRole('status')).toHaveText('Imported 1 photo. 2 already in the Library.');
  await expect(page.getByRole('button', { name: 'Preview Photo 02.png' })).toHaveCount(2);
});

for (const viewport of [{ width: 760, height: 600 }, { width: 1340, height: 850 }]) {
  test(`editor panels preserve editing and browsing at ${viewport.width} × ${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await mockDesktop(page);
    await page.evaluate(() => {
      window.testDesktop.imported = Array.from({ length: 50 }, (_, index) => ({
        id: `panel-photo-${index + 1}`, path: `/shoot/panel-${index + 1}.png`,
        name: `Photo ${String(index + 1).padStart(2, '0')}.png`, modified: 1000 - index,
      }));
    });
    await page.getByRole('button', { name: 'Import folder' }).click();
    const review = page.getByRole('dialog', { name: 'Review import' });
    await review.getByRole('combobox', { name: 'Destination' }).selectOption({ label: 'New album' });
    await review.getByRole('textbox', { name: 'Album name' }).fill('Panel shoot');
    await review.getByRole('button', { name: 'Import all' }).click();
    await createCarousel(page, /^Portrait/);

    const library = page.getByRole('complementary', { name: 'Photo Library' });
    const properties = page.getByRole('complementary', { name: 'Fill' });
    const photos = page.getByRole('button', { name: 'Photos', exact: true });
    const fill = page.getByRole('button', { name: 'Fill', exact: true });
    const host = page.getByLabel('Continuous canvas');
    const preview = page.getByRole('button', { name: 'Preview', exact: true });
    const exportButton = page.getByRole('button', { name: /^Export/ });
    const slides = page.getByRole('group', { name: 'Slides' });
    const format = page.getByRole('button', { name: 'Project format' });
    const add = page.getByRole('button', { name: 'Add', exact: true });
    const next = slides.getByRole('button', { name: 'Next slide' });
    const jump = page.getByRole('combobox', { name: 'Jump to slide' });
    const compact = viewport.width === 760;

    const boundsInWindow = async (element) => {
      const bounds = await element.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.y).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height);
      return { ...bounds, right: bounds.x + bounds.width, bottom: bounds.y + bounds.height };
    };

    const slideRow = await boundsInWindow(slides);
    const addAtRest = await boundsInWindow(add);
    const expectFixedControls = async () => {
      expect((await boundsInWindow(slides)).y).toBe(slideRow.y);
      expect(await boundsInWindow(add)).toEqual(addAtRest);
      for (const control of [format, preview, exportButton, jump, ...await slides.getByRole('button').all()]) await boundsInWindow(control);
    };

    await expect(library).toBeHidden();
    const first = await host.locator('canvas').first().boundingBox();
    await page.mouse.click(first.x + first.width * 0.4, first.y + first.height * 0.4);
    await page.getByRole('button', { name: 'Use Photo 01.png' }).click();
    await expect(host).toHaveAccessibleDescription('Frame 1 · Photo 01.png');
    await expectFixedControls();
    await add.click();
    await expect(page.getByRole('group', { name: 'Insert elements' })).toBeVisible();
    await expectFixedControls();
    await page.keyboard.press('Escape');
    await expect(add).toBeFocused();

    await photos.click();
    await library.getByRole('combobox', { name: 'Album', exact: true }).selectOption({ label: 'Panel shoot' });
    await library.getByRole('searchbox').fill('Photo');
    const results = library.locator('.tray-photos');
    const thumbnails = results.locator('.thumbnail');
    const firstThumbnail = await boundsInWindow(thumbnails.nth(0));
    const secondRow = await boundsInWindow(thumbnails.nth(2));
    expect(firstThumbnail.height).toBeGreaterThanOrEqual(85);
    expect(secondRow.y).toBeGreaterThanOrEqual(firstThumbnail.bottom + 20);
    await results.evaluate((list) => { list.scrollTop = 180; });
    const browsePosition = await results.evaluate((list) => list.scrollTop);
    expect(browsePosition).toBeGreaterThan(0);

    await fill.click();
    await expect(properties).toBeVisible();
    if (compact) await expect(library).toBeHidden();
    else await expect(library).toBeVisible();
    await expect(photos).toHaveAttribute('aria-expanded', String(!compact));
    const scope = properties.getByLabel('Fill target');
    await scope.selectOption({ label: 'Selected frame' });

    const propertiesPanel = page.getByRole('complementary', { name: 'Properties', exact: true });
    await propertiesToggle(page).click();
    await expect(propertiesPanel.getByRole('heading', { name: 'Frame 1 · Photo 01.png' })).toBeVisible();
    const closeProperties = propertiesPanel.getByRole('button', { name: 'Close inspector' });
    await boundsInWindow(closeProperties);
    expect(await closeProperties.evaluate(button => {
      const { x, y, width, height } = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    })).toBe(true);
    await expect(properties).toBeHidden();
    await expect(photos).toHaveAttribute('aria-expanded', String(!compact));
    await expectFixedControls();
    await fill.click();
    await expect(scope.locator('option:checked')).toHaveText('Selected frame');

    const canvas = await boundsInWindow(host);
    const propertiesBounds = await boundsInWindow(properties);
    expect(canvas.right).toBeLessThanOrEqual(propertiesBounds.x);
    await expectFixedControls();

    await photos.click();
    if (!compact) await photos.click();
    await expect(library.getByRole('combobox', { name: 'Album', exact: true }).locator('option:checked')).toHaveText('Panel shoot');
    await expect(library.getByRole('searchbox')).toHaveValue('Photo');
    await expect.poll(() => results.evaluate((list) => list.scrollTop)).toBe(browsePosition);
    const libraryBounds = await boundsInWindow(library);
    expect(libraryBounds.right).toBeLessThanOrEqual((await boundsInWindow(host)).x);
    if (compact) await expect(properties).toBeHidden();

    const adjust = selectionActions(page).getByRole('button', { name: 'Adjust', exact: true });
    await adjust.focus();
    await page.keyboard.press('Enter');
    const adjustment = page.getByRole('group', { name: 'Adjust media' });
    const zoom = adjustment.getByRole('slider', { name: 'Zoom' });
    await zoom.fill('1.5');
    await expect(adjustment).toBeVisible();
    await expectFixedControls();
    await expect(zoom).toHaveValue('1.5');
    await expect(host).toHaveAccessibleDescription('Frame 1 · Photo 01.png');
    if (compact) await expect(library).toBeHidden();

    const done = adjustment.getByRole('button', { name: 'Done', exact: true });
    const adjustmentBounds = await boundsInWindow(page.getByRole('complementary', { name: 'Properties', exact: true }));
    expect((await boundsInWindow(done)).right).toBeLessThanOrEqual(adjustmentBounds.right);
    await done.focus();
    await expect(done).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(adjustment).toBeHidden();
    await expect(adjust).toBeFocused();
    await expect(library).toBeVisible();
    await expect.poll(() => results.evaluate((list) => list.scrollTop)).toBe(browsePosition);
    if (compact) await expect(properties).toBeHidden();
    else await expect(scope.locator('option:checked')).toHaveText('Selected frame');
    if (compact) await fill.click();

    await next.focus();
    await page.keyboard.press('Enter');
    await preview.focus();
    await page.keyboard.press('Enter');
    const swipe = page.getByRole('dialog', { name: 'Carousel preview' });
    await expect(swipe).toBeVisible();
    await expect(swipe.locator('#preview-counter')).toHaveText('2 / 4');
    await swipe.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(preview).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(fill).toBeFocused();
    await expect(properties).toBeHidden();
    await expect(library).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(photos).toBeFocused();
    await expect(library).toBeHidden();
    await exportButton.click();
    await expect(page.getByRole('status')).toContainText('Exported');
  });
}

for (const viewport of [{ width: 760, height: 600 }, { width: 1340, height: 850 }]) {
  test(`editor frames the opening and can jump across slides at ${viewport.width} × ${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockDesktop(page);
    await createCarousel(page, /^Portrait/);
    const canvas = page.getByLabel('Continuous canvas');
    const slides = canvas.locator('canvas');
    const cuts = page.getByRole('button', { name: 'Show cuts', exact: true });
    const fit = page.getByRole('button', { name: 'Fit entire carousel', exact: true });
    const jump = page.getByRole('combobox', { name: 'Jump to slide' });

    const host = await canvas.boundingBox();
    const first = await slides.first().boundingBox();
    const second = await slides.nth(1).boundingBox();
    expect(first.width).toBeGreaterThan(225);
    expect(first.x).toBeGreaterThan(host.x);
    expect(second.x + second.width).toBeLessThanOrEqual(host.x + host.width);
    expect(second.x).toBeCloseTo(first.x + first.width);
    await expect(cuts).toHaveAttribute('aria-pressed', 'false');
    await expect(jump.locator('option:checked')).toHaveText('Slide 1 of 4');
    await expect(jump.getByRole('option')).toHaveCount(4);
    await jump.focus();
    await expect(jump).toBeFocused();
    await jump.selectOption({ label: 'Slide 3 of 4' });
    await expect.poll(async () => (await slides.nth(2).boundingBox()).x).toBeCloseTo(first.x);

    await cuts.click();
    await expect(cuts).toHaveAttribute('aria-pressed', 'true');
    const third = await slides.nth(2).boundingBox();
    const fourth = await slides.nth(3).boundingBox();
    expect(fourth.x).toBeCloseTo(third.x + third.width);

    await fit.click();
    await expect(fit).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => {
      const last = await slides.last().boundingBox();
      return last.x + last.width <= host.x + host.width;
    }).toBe(true);
    expect((await slides.first().boundingBox()).x).toBeGreaterThanOrEqual(host.x);
    await expect(jump.locator('option:checked')).toHaveText('Slide 3 of 4');
    await jump.selectOption({ label: 'Slide 2 of 4' });
    await fit.click();
    await expect(fit).toHaveAttribute('aria-pressed', 'false');
    await expect(jump.locator('option:checked')).toHaveText('Slide 2 of 4');
    await expect.poll(async () => (await slides.nth(1).boundingBox()).x).toBeCloseTo(first.x);
  });
}

test('slide format previews in place and commits one undoable change', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page, false);
  await createCarousel(page, /^Portrait/);
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await page.getByRole('group', { name: 'Select layer' }).getByRole('button', { name: /^Frame 1 / }).click();

  const opener = page.getByRole('button', { name: 'Project format' });
  const controls = page.locator('main > header').getByRole('form', { name: 'Slide format' });
  const slides = page.getByRole('group', { name: 'Slides' });
  const position = (await slides.boundingBox()).y;
  const cancel = controls.getByRole('button', { name: 'Cancel', exact: true });
  const choose = (name) => controls.getByText(name, { exact: true }).click();
  const width = controls.getByRole('spinbutton', { name: 'Width' });
  const height = controls.getByRole('spinbutton', { name: 'Height' });
  const apply = controls.getByRole('button', { name: 'Apply format' });
  const host = page.getByLabel('Continuous canvas');
  const canvas = host.locator('canvas').first();
  const cuts = page.getByRole('button', { name: 'Show cuts' });
  const offset = await host.evaluate(async (element) => {
    element.scrollLeft += 35;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return element.scrollLeft;
  });
  expect(offset).toBeGreaterThan(0);
  const canvasRatio = () => canvas.evaluate(element => element.clientWidth / element.clientHeight);
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')).projects[0]);
  const original = await saved();

  await opener.click();
  await expect(controls.getByRole('radio', { name: '4:5', exact: true })).toBeFocused();
  await expect(width).toBeHidden();
  expect((await slides.boundingBox()).y).toBe(position);
  await cancel.focus();
  await expect(cancel).toBeFocused();
  await expect(apply).toBeDisabled();
  await expect(cuts).toHaveAttribute('aria-pressed', 'true');
  await choose('9:16');
  await expect.poll(canvasRatio).toBeCloseTo(9 / 16, 2);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(opener).toHaveAccessibleDescription('4:5');
  expect((await saved()).composition).toEqual(original.composition);
  await page.getByRole('button', { name: 'Next slide' }).click();
  await page.getByRole('button', { name: 'Fit entire carousel' }).click();
  await controls.getByRole('radio', { name: '9:16', exact: true }).press('Escape');
  await expect(controls).toBeHidden();
  await expect(opener).toBeFocused();
  await expect(cuts).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: 'Fit entire carousel' })).toHaveAttribute('aria-pressed', 'false');
  expect((await slides.boundingBox()).y).toBe(position);
  await expect(page.getByLabel('Continuous canvas')).toHaveAccessibleDescription('Frame 1');
  await expect(page.getByLabel('Jump to slide')).toHaveValue('0');
  expect(await host.evaluate(element => element.scrollLeft)).toBeCloseTo(offset);
  await expect.poll(canvasRatio).toBeCloseTo(4 / 5, 2);

  await opener.click();
  await choose('Custom');
  await expect(width).toBeVisible();
  await height.fill('50');
  expect((await slides.boundingBox()).y).toBe(position);
  const cancelBounds = await cancel.boundingBox();
  expect(cancelBounds.y + cancelBounds.height).toBeLessThan(position);
  await expect(apply).toBeDisabled();
  await expect(controls.getByRole('alert')).toContainText('10% to 400%');
  await height.fill('2');
  await width.fill('3');
  await expect.poll(canvasRatio).toBeCloseTo(3 / 2, 2);
  await choose('1:1');
  await expect(width).toBeHidden();
  await choose('Custom');
  await expect(width).toHaveValue('3');
  await expect(height).toHaveValue('2');
  await cancel.click();
  await expect(controls).toBeHidden();
  await expect(opener).toBeFocused();
  await expect.poll(canvasRatio).toBeCloseTo(4 / 5, 2);
  await opener.click();
  await choose('Custom');
  await width.fill('3');
  await height.fill('2');
  await apply.click();

  await expect(opener).toHaveAccessibleDescription('Custom');
  await expect.poll(async () => (await saved()).composition.customRatio).toEqual({ width: 3, height: 2 });
  expect((await saved()).composition.layers).toEqual(original.composition.layers);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(opener).toHaveAccessibleDescription('4:5');
  await expect.poll(canvasRatio).toBeCloseTo(4 / 5, 2);
});

test('switching to a taller slide format keeps the last slide artwork visible', async ({ page }) => {
  await mockDesktop(page, false);
  await createCarousel(page, /^Portrait/, 'Format conversion');
  await page.evaluate(() => {
    const library = JSON.parse(localStorage.getItem('synthetic-library'));
    library.projects[0].composition.layers.at(-1).fill = { color: '#348dad' };
    localStorage.setItem('synthetic-library', JSON.stringify(library));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Resume Format conversion' }).click();
  const jump = page.getByLabel('Jump to slide');
  await jump.selectOption('3');
  const last = page.getByLabel('Continuous canvas').getByLabel('Slide 4', { exact: true }).locator('canvas');
  const artworkPixel = () => last.evaluate(canvas =>
    [...canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 3, 1, 1).data].slice(0, 3));
  const artwork = [52, 141, 173];
  await expect.poll(artworkPixel).toEqual(artwork);
  await page.getByRole('button', { name: 'Project format' }).click();
  const format = page.getByRole('form', { name: 'Slide format' });
  await format.getByText('9:16', { exact: true }).click();
  await expect(jump.locator('option')).toHaveCount(4);
  await expect.poll(artworkPixel).toEqual(artwork);
  await format.getByRole('button', { name: 'Apply format' }).click();
  await expect(jump).toHaveValue('3');
  await expect.poll(artworkPixel).toEqual(artwork);
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Exported 4 slides to /chosen-folder');
  const exported = await page.evaluate(async () => {
    const { bytes } = window.testDesktop.exports.at(-1);
    const photo = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }));
    const sample = document.createElement('canvas');
    sample.width = sample.height = 1;
    const context = sample.getContext('2d');
    context.drawImage(photo, photo.width / 2, photo.height / 3, 1, 1, 0, 0, 1, 1);
    const color = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
    return { size: [photo.width, photo.height], color };
  });
  expect(exported.size).toEqual([1080, 1920]);
  exported.color.forEach((channel, index) => expect(Math.abs(channel - artwork[index])).toBeLessThan(5));
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Project format' })).toHaveAccessibleDescription('4:5');
  await jump.selectOption('3');
  await expect.poll(artworkPixel).toEqual(artwork);
});

test('slide count changes update navigation and preserve canvas editing', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page);
  await createCarousel(page, /^Portrait/);
  await page.getByRole('button', { name: 'Add slide' }).click();
  await expect(page.getByRole('combobox', { name: 'Jump to slide' }).locator('option:checked')).toHaveText('Slide 5 of 5');
  await expect(page.getByRole('button', { name: 'Next slide' })).toBeDisabled();
  await chooseEditorInsertion(page, 'Text');
  await expect(page.getByRole('textbox', { name: 'Edit text on canvas' })).toBeFocused();
  await expect(page.getByRole('group', { name: 'Insert elements' })).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Continuous canvas')).toBeFocused();
  await propertiesToggle(page).click();
  await expect(page.getByRole('complementary', { name: 'Properties', exact: true }).getByRole('combobox', { name: 'Typeface' })).toBeVisible();
  await page.getByLabel('Project options').click();
  await page.getByRole('button', { name: 'Remove last slide' }).click();
  await expect(page.getByRole('combobox', { name: 'Jump to slide' }).locator('option:checked')).toHaveText('Slide 4 of 4');
});

test('All Photos filters, sorts, and previews the matching photos', async ({ page }) => {
  await mockDesktop(page);
  await page.evaluate(() => { window.testDesktop.missing = ['photo-3']; });
  await importAll(page);
  await expect(page.getByRole('button', { name: 'Relink 1 missing' })).toBeVisible();
  const tiles = page.getByRole('button', { name: /^Preview Photo/ });
  const sort = page.getByRole('combobox', { name: 'Sort', exact: true });
  const filter = page.getByRole('combobox', { name: 'Filter', exact: true });
  await expect(tiles.first()).toHaveAccessibleName('Preview Photo 01.png');
  await sort.selectOption('modified-asc');
  await expect(tiles.first()).toHaveAccessibleName('Preview Photo 03.png');
  await sort.selectOption('name-asc');
  await expect(tiles.first()).toHaveAccessibleName('Preview Photo 01.png');
  await sort.selectOption('name-desc');
  await expect(tiles.first()).toHaveAccessibleName('Preview Photo 03.png');
  await page.getByRole('button', { name: 'Favorite Photo 02.png' }).click();
  await filter.selectOption('favorites');
  await expect(tiles).toHaveCount(1);
  await expect(tiles.first()).toHaveAccessibleName('Preview Photo 02.png');
  await filter.selectOption('missing');
  await expect(tiles).toHaveCount(1);
  await expect(tiles.first()).toHaveAccessibleName('Preview Photo 03.png');
  await page.getByRole('searchbox', { name: 'Search photos' }).fill('01.PNG');
  await expect(page.getByRole('heading', { name: 'No matching photos' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(tiles).toHaveCount(3);
  await page.getByRole('searchbox', { name: 'Search photos' }).fill('02.PNG');
  await tiles.first().click();
  await expect(page.getByRole('dialog')).toContainText('1 of 1');
});

test('auditions three Originals across a cut and places different subsets from the same Album', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockDesktop(page, false, { 'photo-30': '#82513c', 'photo-31': '#4a4a98', 'photo-32': '#2d7153' });
  const betaFrame = {
    id: 'beta-frame', kind: 'frame', photoId: 'photo-1', x: 252, y: 30, w: 190, h: 370,
    rotation: 0.04, crop: { x: 0.27, y: 0.61, zoom: 1.5, ratio: 0.8, bounds: { x: 0.1, y: 0.2, w: 0.6, h: 0.7 } }, border: '#9c8274', borderWidth: 8,
  };
  const emptyFrame = { ...betaFrame, id: 'empty', x: 560 };
  delete emptyFrame.photoId;
  const otherFrames = [
    { ...betaFrame, id: 'detail-3', photoId: 'photo-3', x: 760, w: 280 },
    { ...betaFrame, id: 'detail-4', photoId: 'photo-4', x: 1070, y: 70, w: 340, h: 290 },
    { ...betaFrame, id: 'detail-5', photoId: 'photo-5', x: 1480, w: 280 },
  ];
  await page.evaluate((layers) => {
    const photos = Array.from({ length: 51 }, (_, index) => ({
      id: `photo-${index + 1}`, name: `Photo ${String(index + 1).padStart(2, '0')}.png`,
      path: `/shoot/${index + 1}.png`, modified: 1000 - index,
    }));
    localStorage.setItem('synthetic-library', JSON.stringify({
      photos, favorites: photos.slice(0, 40).map(({ id }) => id), zoom: 160,
      albums: [{ id: 'shoot', name: 'October shoot', photos: photos.slice(0, 50).map(({ id }) => id) }],
      projects: [{
        id: 'beta', name: 'Beta carousel', selected: ['photo-1'], updated: 100,
        composition: {
          template: 'wide-to-detail', ratio: '4:5', count: 5, background: { color: '#efebe1' }, slides: {},
          layers,
        },
      }],
    }));
  }, [betaFrame, emptyFrame, ...otherFrames]);
  await page.reload();
  await page.getByRole('button', { name: 'Resume Beta carousel', exact: true }).click();
  const browser = page.getByRole('complementary', { name: 'Photo Library' });
  const canvas = page.locator('#canvas-host canvas').first();
  const picker = page.getByRole('dialog', { name: 'Photo Library picker' });
  const results = picker.getByRole('region', { name: 'Library results' });
  const savedLibrary = () => page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')));
  await expect(browser).toBeHidden();

  const canvasHost = page.getByLabel('Continuous canvas');
  const canvasBounds = await canvas.boundingBox();
  await canvasHost.evaluate((element) => { element.scrollLeft = 76; });
  await canvas.click({ position: { x: canvasBounds.width * 0.85, y: canvasBounds.height * 0.3 } });
  const offset = await canvasHost.evaluate((element) => element.scrollLeft);
  expect(offset).toBe(76);

  const album = picker.getByRole('combobox', { name: 'Album', exact: true });
  const filter = picker.getByRole('combobox', { name: 'Filter' });
  const sort = picker.getByRole('combobox', { name: 'Sort' });
  const search = picker.getByRole('searchbox');
  const zoom = picker.getByRole('slider', { name: 'Thumbnail size' });
  const scroll = () => results.evaluate((grid) => grid.scrollTop);
  const savedComposition = async () => (await savedLibrary()).projects[0].composition;
  const assertAlbumContext = async (position, selected) => {
    await expect(album).toHaveValue('shoot');
    await expect(filter).toHaveValue('favorites');
    await expect(sort).toHaveValue('name-asc');
    await expect(search).toHaveValue('Photo');
    await expect(picker.getByRole('button', { name: `Use Photo ${selected}.png`, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(zoom).toHaveValue('130');
    await expect.poll(scroll).toBe(position);
  };

  await openReplacement(page);
  await expect(album).toHaveValue('');
  await expect(picker.getByRole('button', { name: /^Use Photo/ })).toHaveCount(51);
  const currentChoice = picker.getByRole('button', { name: 'Use Photo 01.png', exact: true });
  await expect(currentChoice).toHaveAttribute('aria-pressed', 'true');
  await expect(currentChoice).toHaveAccessibleDescription('Currently placed');
  await expect(search).toBeFocused();
  const firstThumbnail = await results.locator('.thumbnail').first().boundingBox();
  const nextRow = await results.locator('.thumbnail').nth(4).boundingBox();
  expect(firstThumbnail.height).toBeGreaterThan(110);
  expect(nextRow.y - firstThumbnail.y).toBeGreaterThan(firstThumbnail.height);
  await album.selectOption({ label: 'October shoot' });
  await expect(picker.getByRole('button', { name: /^Use Photo/ })).toHaveCount(50);
  await filter.selectOption('favorites');
  await sort.selectOption('name-asc');
  await search.fill('Photo');
  await expect(picker.getByRole('button', { name: /^Use Photo/ })).toHaveCount(40);
  await expect(picker.getByText('40 items', { exact: true })).toBeVisible();
  expect((await savedComposition()).count).toBe(5);

  const thumbnailWidth = () => results.locator('.thumbnail').first().evaluate((thumbnail) => thumbnail.clientWidth);
  const defaultWidth = await thumbnailWidth();
  await zoom.press('End');
  await expect(zoom).toHaveAttribute('aria-valuetext', 'One at a time');
  const singleWidth = await thumbnailWidth();
  const viewport = await results.boundingBox();
  const secondPhoto = results.getByRole('button', { name: 'Use Photo 02.png', exact: true });
  expect((await secondPhoto.boundingBox()).y).toBeGreaterThanOrEqual(viewport.y + viewport.height);
  await secondPhoto.scrollIntoViewIfNeeded();
  await expect.poll(async () => Math.abs((await secondPhoto.boundingBox()).y - viewport.y)).toBeLessThan(5);
  await zoom.press('ArrowLeft');
  await expect(zoom).toHaveAttribute('aria-valuetext', '190%');
  expect(await thumbnailWidth()).toBeGreaterThan(defaultWidth);
  expect(await thumbnailWidth()).toBeLessThan(singleWidth);
  await zoom.press('Home');
  expect(await thumbnailWidth()).toBeLessThan(defaultWidth);
  await zoom.fill('130');

  let position;
  for (const number of [30, 31, 32]) {
    const replacement = picker.getByRole('button', { name: `Use Photo ${number}.png`, exact: true });
    await replacement.scrollIntoViewIfNeeded();
    position = await scroll();
    expect(position).toBeGreaterThan(0);
    await replacement.click();
    await expect(picker).toBeHidden();
    await expect(selectionActions(page).getByRole('button', { name: 'More', exact: true })).toBeFocused();
    await expect.poll(async () => (await savedComposition()).layers).toEqual([{ ...betaFrame, photoId: `photo-${number}` }, emptyFrame, ...otherFrames]);
    expect(await canvasHost.evaluate((element) => element.scrollLeft)).toBe(offset);
    await openReplacement(page);
    await assertAlbumContext(position, number);
  }

  await picker.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('dialog', { name: 'Review import' }).getByRole('button', { name: 'Cancel' }).click();
  await assertAlbumContext(position, 32);
  await expect(picker.getByText('Frame 1', { exact: true })).toBeVisible();
  await picker.getByRole('button', { name: 'Close', exact: true }).click();

  await selectionActions(page).getByRole('button', { name: 'Adjust', exact: true }).click();
  const crossCutAdjustment = page.getByRole('group', { name: 'Adjust media' });
  await crossCutAdjustment.getByRole('slider', { name: 'Zoom' }).fill('1.9');
  await crossCutAdjustment.getByRole('button', { name: 'Crop', exact: true }).click();
  await crossCutAdjustment.getByRole('button', { name: '1:1', exact: true }).click();
  await crossCutAdjustment.getByRole('button', { name: 'Done', exact: true }).click();
  const editedFrame = { ...betaFrame, photoId: 'photo-32', crop: { x: 0.27, y: 0.61, zoom: 1.9, ratio: 1 } };
  await expect.poll(async () => (await savedComposition()).layers[0]).toEqual(editedFrame);
  await expect.poll(async () => (await canvas.boundingBox())?.width).toBe(canvasBounds.width);
  const beforePreview = await canvasHost.evaluate(element => element.scrollLeft);

  const previewButton = page.getByRole('button', { name: 'Preview', exact: true });
  await previewButton.click();
  const preview = page.getByRole('dialog', { name: 'Carousel preview' });
  await expect(preview.getByText('1 / 5', { exact: true })).toBeVisible();
  const swipe = preview.getByLabel('Swipe through slides');
  const slides = swipe.locator('canvas');
  const seam = (slide, left) => slide.evaluate((canvas, beforeCut) => {
    const x = beforeCut ? canvas.width - 2 : 1;
    const y = Math.round(canvas.height * 0.45);
    return [...canvas.getContext('2d').getImageData(x, y, 1, 1).data];
  }, left);
  const beforeCut = [45, 113, 83, 255];
  await expect.poll(() => seam(slides.nth(0), true)).toEqual(beforeCut);
  const previewBounds = await swipe.boundingBox();
  const swipeX = previewBounds.x + previewBounds.width * 0.65;
  const swipeY = previewBounds.y + previewBounds.height * 0.55;
  await page.mouse.move(swipeX, swipeY);
  await page.mouse.down();
  await page.mouse.move(swipeX - previewBounds.width * 0.42, swipeY, { steps: 6 });
  await page.mouse.up();
  await expect(preview.getByText('2 / 5', { exact: true })).toBeVisible();
  await expect.poll(() => seam(slides.nth(1), false)).toEqual(beforeCut);
  await page.keyboard.press('Escape');
  await expect(previewButton).toBeFocused();
  await expect(canvasHost).toHaveAccessibleDescription('Frame 1 · Photo 32.png');
  await expect.poll(() => canvasHost.evaluate((element) => element.scrollLeft)).toBe(beforePreview);

  const nextCanvas = canvasHost.locator('canvas').nth(1);
  const nextBounds = await nextCanvas.boundingBox();
  await nextCanvas.click({ position: { x: nextBounds.width * 0.7, y: nextBounds.height * 0.22 } });
  await expect(picker.getByRole('heading', { name: 'Choose media' })).toBeVisible();
  await expect(picker.getByText('Frame 2', { exact: true })).toBeVisible();
  await expect(album).toHaveValue('shoot');
  await expect.poll(scroll).toBe(position);
  await picker.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByRole('button', { name: 'Photos', exact: true }).click();
  await expect(browser.getByRole('combobox', { name: 'Album', exact: true })).toHaveValue('shoot');
  await expect(browser.getByRole('button', { name: /^Place Photo/ })).toHaveCount(40);
  const browseList = browser.locator('.tray-photos');
  const trayPosition = await browseList.evaluate((list) => { list.scrollTop = 225; return list.scrollTop; });
  expect(trayPosition).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Close Photo Library' }).click();
  await page.getByRole('button', { name: 'Photos', exact: true }).click();
  await expect.poll(() => browseList.evaluate((list) => list.scrollTop)).toBe(trayPosition);
  await browser.getByRole('searchbox').fill('Photo 38');
  const source = await browser.getByRole('button', { name: 'Place Photo 38.png', exact: true }).boundingBox();
  const target = await page.locator('#canvas-host canvas').nth(1).boundingBox();
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width * 0.7, target.y + target.height * 0.22, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => (await savedLibrary()).projects[0].composition.layers[1].photoId).toBe('photo-38');
  await expect(browser.getByRole('searchbox')).toHaveValue('Photo 38');

  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await createCarousel(page, 'Blank 4:5', 'Second carousel');
  await expect(browser).toBeHidden();
  await chooseEditorInsertion(page, 'Grid');
  await page.getByRole('button', { name: 'Two columns', exact: true }).click();
  await canvas.click({ position: { x: 155, y: 180 } });
  await picker.getByRole('combobox', { name: 'Album', exact: true }).selectOption({ label: 'October shoot' });
  await picker.getByRole('button', { name: 'Use Photo 02.png', exact: true }).click();
  await expect.poll(async () => (await savedLibrary()).projects[1].composition.layers[0].cells[0].photoId).toBe('photo-2');
  expect((await savedLibrary()).albums[0].photos).toHaveLength(50);
  expect((await savedLibrary()).projects[0].composition.layers.map(({ photoId }) => photoId)).toEqual(['photo-32', 'photo-38', 'photo-3', 'photo-4', 'photo-5']);
  const cell = (await savedLibrary()).projects[1].composition.layers[0].cells[0];
  await expect(page.getByLabel('Continuous canvas')).toHaveAccessibleDescription('Grid cell 1 · Photo 02.png');
  await selectionActions(page).getByRole('button', { name: 'Adjust', exact: true }).click();
  const adjustment = page.getByRole('group', { name: 'Adjust media' });
  await adjustment.getByRole('slider', { name: 'Zoom' }).fill('2');
  await adjustment.getByRole('button', { name: 'Done', exact: true }).click();
  const adjustedCell = { ...cell, crop: { ...cell.crop, zoom: 2 } };
  const savedGrid = async () => (await savedLibrary()).projects[1].composition.layers[0];
  await expect.poll(async () => (await savedGrid()).cells[0]).toEqual(adjustedCell);
  const grid = await savedGrid();

  await openReplacement(page);
  await expect(picker.getByText('Grid cell 1', { exact: true })).toBeVisible();
  await album.selectOption('');
  await expect(picker.getByRole('button', { name: 'Use Photo 51.png', exact: true })).toBeVisible();
  await sort.selectOption('name-asc');
  await search.fill('Photo');
  const gridReplacement = picker.getByRole('button', { name: 'Use Photo 35.png', exact: true });
  await gridReplacement.scrollIntoViewIfNeeded();
  const libraryPosition = await scroll();
  expect(libraryPosition).toBeGreaterThan(0);
  await gridReplacement.click();
  await expect.poll(savedGrid).toEqual({ ...grid, cells: [{ ...adjustedCell, photoId: 'photo-35' }, grid.cells[1]] });
  await openReplacement(page);
  await expect(album).toHaveValue('');
  await expect(sort).toHaveValue('name-asc');
  await expect(search).toHaveValue('Photo');
  await expect(gridReplacement).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(scroll).toBe(libraryPosition);
  expect((await savedLibrary()).albums[0].photos).toHaveLength(50);

  await picker.getByRole('button', { name: 'Close', exact: true }).click();
  await propertiesToggle(page).click();
  const properties = page.getByRole('complementary', { name: 'Properties', exact: true });
  const replaceFromProperties = properties.getByRole('button', { name: 'Replace media', exact: true });
  await replaceFromProperties.press('Enter');
  await picker.getByRole('button', { name: 'Use Photo 36.png', exact: true }).click();
  await expect(replaceFromProperties).toBeFocused();
  await expect(properties.getByRole('heading', { name: 'Grid cell 1 · Photo 36.png' })).toBeVisible();
  await expect(properties.getByRole('button', { name: 'Clear photo', exact: true })).toHaveCount(0);
  const remove = properties.getByRole('button', { name: 'Remove media', exact: true });
  await expect(remove).toHaveCount(1);
  await remove.click();
  const emptyCell = { ...adjustedCell, crop: { x: 0.5, y: 0.5, zoom: 1 } };
  delete emptyCell.photoId;
  const emptyGrid = { ...grid, cells: [emptyCell, grid.cells[1]] };
  await expect.poll(savedGrid).toEqual(emptyGrid);
  await expect(canvasHost).toHaveAccessibleDescription('Grid cell 1');
  await expect(properties.getByRole('button', { name: 'Choose media', exact: true })).toBeFocused();

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(savedGrid).toEqual({ ...grid, cells: [{ ...adjustedCell, photoId: 'photo-36' }, grid.cells[1]] });
  await selectionActions(page).getByRole('button', { name: 'More', exact: true }).click();
  await selectionActions(page).getByRole('button', { name: 'Remove media', exact: true }).click();
  await expect.poll(savedGrid).toEqual(emptyGrid);
  await expect(selectionActions(page).getByRole('button', { name: 'Choose media', exact: true })).toBeFocused();

  await page.reload();
  await page.getByRole('button', { name: 'Resume Beta carousel', exact: true }).click();
  const reopened = await savedComposition();
  expect(reopened.layers).toEqual([
    editedFrame, { ...emptyFrame, photoId: 'photo-38' }, ...otherFrames,
  ]);
  await page.context().setOffline(true);
  await page.evaluate(() => { window.testDesktop.exportTrace = []; });
  expect(await exportDimensions(page)).toEqual(Array.from({ length: 5 }, (_, index) => [
    `0${index + 1}.jpg`, 1080, 1350,
  ]));
  const rendered = await page.evaluate(async () => {
    const { exports, exportTrace } = window.testDesktop;
    const pixels = [];
    for (const [index, { bytes }] of exports.slice(0, 2).entries()) {
      const image = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }));
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      const x = index === 0 ? canvas.width - 2 : 1;
      const y = Math.round(canvas.height * 0.45);
      pixels.push([...context.getImageData(x, y, 1, 1).data]);
    }
    return { firstCommand: exportTrace[0], pixels };
  });
  expect(rendered.firstCommand).toBe('plugin:dialog|open');
  for (const pixel of rendered.pixels) {
    expect(pixel.every((channel, index) => Math.abs(channel - beforeCut[index]) <= 5)).toBe(true);
  }
  await page.context().setOffline(false);
});

test('import and both cancellations return to the same empty Grid cell', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockDesktop(page, false);
  await page.evaluate(() => {
    localStorage.setItem('synthetic-library', JSON.stringify({
      photos: [], favorites: [], zoom: 160, albums: [{ id: 'shoot', name: 'October shoot', photos: [] }],
      projects: [{
        id: 'grid-import', name: 'Grid import', editorSlide: 2, updated: 100,
        composition: {
          template: 'blank-portrait', ratio: '4:5', count: 5, background: { color: '#efebe1' }, slides: {}, layers: [],
        },
      }],
    }));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Resume Grid import' }).click();
  await chooseEditorInsertion(page, 'Grid');
  await page.getByRole('button', { name: 'Two columns', exact: true }).click();
  const canvas = page.getByLabel('Continuous canvas');
  const slide = canvas.locator('canvas').nth(2);
  const bounds = await slide.boundingBox();
  await slide.click({ position: { x: bounds.width * 0.57, y: bounds.height * 0.3 } });
  const offset = await canvas.evaluate((element) => element.scrollLeft);
  expect(offset).toBeGreaterThan(0);

  const picker = page.getByRole('dialog', { name: 'Photo Library picker' });
  const album = picker.getByRole('combobox', { name: 'Album', exact: true });
  const review = page.getByRole('dialog', { name: 'Review import' });
  const importFiles = picker.getByRole('button', { name: 'Import', exact: true });
  const importFolder = picker.getByRole('button', { name: 'Import folder', exact: true });
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')));
  const cells = async () => (await saved()).projects[0].composition.layers[0].cells;
  const original = await cells();
  await expect(picker.getByText('Grid cell 2', { exact: true })).toBeVisible();
  await picker.getByRole('button', { name: 'Close', exact: true }).click();
  const choose = selectionActions(page).getByRole('button', { name: 'Choose media', exact: true });
  await expect(choose).toBeVisible();
  await choose.focus();
  await page.keyboard.press('Enter');
  await expect(picker.getByText('Grid cell 2', { exact: true })).toBeVisible();
  await album.selectOption({ label: 'October shoot' });
  await picker.getByRole('searchbox').fill('October');

  await page.evaluate(() => { window.testDesktop.cancelFileDialog = true; });
  await importFiles.click();
  await expect(importFiles).toBeFocused();
  await expect(review).toBeHidden();
  await expect(picker.getByText('Grid cell 2', { exact: true })).toBeVisible();
  expect(await canvas.evaluate((element) => element.scrollLeft)).toBe(offset);
  expect(await cells()).toEqual(original);

  await page.evaluate(() => { window.testDesktop.cancelFileDialog = false; });
  await importFiles.click();
  await review.getByRole('checkbox', { name: 'Photo 02.png' }).check();
  await review.getByRole('button', { name: 'Cancel' }).click();
  await expect(importFiles).toBeFocused();
  await expect(picker.getByText('Grid cell 2', { exact: true })).toBeVisible();
  await expect(album).toHaveValue('shoot');
  await expect(picker.getByRole('searchbox')).toHaveValue('October');
  expect((await saved()).photos).toEqual([]);
  expect(await cells()).toEqual(original);
  expect(await canvas.evaluate((element) => element.scrollLeft)).toBe(offset);

  await importFolder.click();
  await expect(review.getByRole('combobox', { name: 'Destination' })).toHaveValue('library');
  await review.getByRole('checkbox', { name: 'Photo 02.png' }).check();
  await review.getByRole('button', { name: 'Import selected' }).click();
  await expect(picker.getByText('Grid cell 2', { exact: true })).toBeVisible();
  await expect(album).toHaveValue('shoot');
  await expect(picker.getByRole('searchbox')).toHaveValue('October');
  expect(await canvas.evaluate((element) => element.scrollLeft)).toBe(offset);
  expect(await cells()).toEqual(original);
  await picker.getByRole('slider', { name: 'Thumbnail size' }).press('End');
  const results = picker.getByRole('region', { name: 'Library results' });
  await expect(results.getByText('From this import', { exact: true })).toBeVisible();
  await expect(picker.getByText('1 item', { exact: true })).toBeVisible();
  await results.getByRole('button', { name: 'Use Photo 02.png' }).click();
  await expect(picker).toBeHidden();
  await expect(canvas).toHaveAccessibleDescription('Grid cell 2 · Photo 02.png');
  expect(await canvas.evaluate((element) => element.scrollLeft)).toBe(offset);
  await expect.poll(cells).toEqual([original[0], { ...original[1], photoId: 'photo-2' }]);
  expect((await saved()).albums[0].photos).toEqual([]);
});

test('catalog creation isolates projects and Library browse state', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page);
  await importAll(page);
  await expect(page.getByRole('status')).toHaveText('Imported 3 photos.');
  await expect(page.getByRole('navigation').getByRole('button', { name: 'Editor', exact: true })).toHaveCount(0);
  await createCarousel(page, /^Portrait/, 'First carousel');
  const canvas = page.locator('#canvas-host canvas').first();
  await canvas.click({ position: { x: 140, y: 125 } });
  const picker = page.getByRole('dialog', { name: 'Photo Library picker' });
  await expect(picker.getByRole('button', {name: /^Use Photo/})).toHaveCount(3);
  await picker.getByRole('searchbox').fill('Photo 01');
  await expect(picker.getByRole('button', { name: /^Use Photo/ })).toHaveCount(1);
  const photo = picker.getByRole('button', { name: 'Use Photo 01.png' });
  await expect(photo.locator('canvas')).toBeVisible();
  const contained = await photo.evaluate((card) => {
    const bounds = card.getBoundingClientRect();
    return [...card.querySelectorAll('canvas, .picker-filename')].every((child) => {
      const rect = child.getBoundingClientRect();
      return rect.left >= bounds.left && rect.right <= bounds.right && rect.bottom <= bounds.bottom;
    });
  });
  expect(contained).toBe(true);
  await photo.click();
  await page.getByRole('button', { name: 'Photos', exact: true }).click();
  const browser = page.getByRole('complementary', { name: 'Photo Library' });
  await expect(browser.getByRole('searchbox')).toHaveValue('Photo 01');
  await expect(browser.getByRole('button', { name: 'Place Photo 01.png' })).toBeVisible();
  await expect(browser.getByRole('button', { name: 'Place Photo 02.png' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await page.getByRole('button', { name: 'New carousel', exact: true }).click();
  await page.getByRole('button', { name: 'Blank 1:1' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Second carousel');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.locator('#editor-tray')).toBeHidden();
  await page.getByRole('button', { name: 'Photos', exact: true }).click();
  await expect(browser.getByRole('searchbox')).toHaveValue('');
  const projects = await page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')).projects);
  expect(projects.map(({ composition }) => composition.template)).toEqual(['portrait', 'blank-square']);
  expect(projects[0].composition.layers[0].photoId).toBe('photo-1');
});

test('layer drag changes stacking order and Delete protects text inputs', async ({ page }) => {
  await mockDesktop(page);
  await createCarousel(page, /^Portrait/);
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  const layers = page.getByRole('group', { name: 'Select layer' }).getByRole('button');
  const order = () => layers.evaluateAll((rows) => rows.map((row) => row.dataset.layerId));
  const original = await order();
  const source = await layers.nth(2).boundingBox();
  const target = await layers.first().boundingBox();
  await page.mouse.move(source.x + source.width - 14, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width - 14, target.y + 8, { steps: 9 });
  await page.mouse.up();
  expect(await order()).toEqual([original[2], original[0], original[1], original[3]]);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')).projects[0]
    .composition.layers.map((layer) => layer.id))).toEqual([original[3], original[1], original[0], original[2]]);

  await layers.first().click();
  await page.keyboard.press('Delete');
  await expect(layers).toHaveCount(3);
  await chooseEditorInsertion(page, 'Text');
  const caption = page.getByRole('textbox', { name: 'Edit text on canvas' });
  await caption.fill('AB');
  await caption.evaluate((element) => element.setSelectionRange(0, 0));
  await caption.press('Delete');
  await expect(caption).toHaveValue('B');
  await expect(layers).toHaveCount(4);
});

test('the compact catalog opens a full template preview and restores its place', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page, false);
  await page.getByRole('button', { name: 'Browse templates' }).click();

  const catalog = page.getByRole('region', { name: 'Built-in templates' });
  const monthly = catalog.getByRole('button', { name: /Monthly.*4:5.*8 slides.*20 photo slots/ });
  const preview = page.getByRole('dialog', { name: 'Monthly' });
  await expect(monthly.getByText('Preview', { exact: true })).toBeVisible();
  await monthly.focus();
  const originalPosition = (await monthly.boundingBox()).y;
  await monthly.press('Enter');
  await expect(preview.getByText('4:5 · 8 slides · 20 photo slots')).toBeVisible();
  await expect(preview.getByText('1 / 8', { exact: true })).toBeVisible();
  for (let slide = 2; slide <= 8; slide++) {
    await page.keyboard.press('ArrowRight');
    await expect(preview.getByText(`${slide} / 8`, { exact: true })).toBeVisible();
  }

  const next = preview.getByRole('button', { name: 'Next', exact: true });
  await expect(next).toBeDisabled();
  for (const control of [preview.getByRole('button', { name: 'Close' }), next,
    preview.getByRole('button', { name: 'Previous' }), preview.getByRole('button', { name: 'Use this template' })]) {
    await expect(control).toBeInViewport({ ratio: 1 });
  }
  await page.keyboard.press('Escape');
  await expect(preview).toBeHidden();
  await expect(monthly).toBeFocused();
  expect((await monthly.boundingBox()).y).toBe(originalPosition);

  await monthly.click();
  const swipe = preview.getByLabel('Swipe through slides');
  await swipeToNextSlide(page, swipe);
  await expect(preview.getByText('2 / 8', { exact: true })).toBeVisible();
  await preview.getByRole('button', { name: 'Close' }).click();
  await expect(preview).toBeHidden();
  await expect(monthly).toBeFocused();
});

test('Torn Postcards starts empty and its paper edges are editable and undoable', async ({ page }) => {
  await mockDesktop(page, false);
  await createCarousel(page, /^Torn Postcards.*4:5.*4 slides.*6 photo slots/, 'Paper study');
  const layers = page.getByRole('group', { name: 'Select layer' });
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  const frames = layers.getByRole('button', { name: /^Frame / });
  await expect(frames).toHaveCount(6);
  await frames.first().click();
  await propertiesToggle(page).click();
  const style = page.getByRole('combobox', { name: 'Border style' });
  await expect(style).toHaveValue('stamp');
  await style.selectOption('torn');
  const savedFrames = () => page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')).projects[0]
    .composition.layers.filter(layer => layer.kind === 'frame'));
  await expect.poll(async () => (await savedFrames()).at(-1).paperEdge).toBe('torn');
  expect((await savedFrames()).every(layer => !layer.photoId)).toBe(true);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(style).toHaveValue('stamp');
});

test('the compact Change template catalog previews and returns to its place offline', async ({ page, context }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page, false);
  await expect(page.getByRole('button', { name: 'Preview Paper Album' }).locator('canvas')).toHaveCount(2);
  await createCarousel(page, 'Blank 1:1', 'Replacement preview');
  await context.setOffline(true);
  await page.getByLabel('Project options').click();
  await page.getByRole('button', { name: 'Change template' }).click();

  const catalog = page.getByRole('region', { name: 'Built-in templates' });
  await expect(catalog.getByRole('button').getByText('Preview', { exact: true })).toHaveCount(23);
  const monthly = catalog.getByRole('button', { name: /^Monthly / });
  const preview = page.getByRole('dialog', { name: 'Monthly' });
  await monthly.focus();
  const originalPosition = (await monthly.boundingBox()).y;
  await monthly.press('Enter');
  await expect(preview.getByText('4:5 · 8 slides · 20 photo slots', { exact: true })).toBeVisible();
  await expect(preview.getByText('1 / 8', { exact: true })).toBeVisible();

  const swipe = preview.getByRole('region', { name: 'Swipe through slides' });
  await expect(swipe).toBeFocused();
  await swipeToNextSlide(page, swipe);
  await expect(preview.getByText('2 / 8', { exact: true })).toBeVisible();
  for (let slide = 3; slide <= 8; slide++) {
    await page.keyboard.press('ArrowRight');
    await expect(preview.getByText(`${slide} / 8`, { exact: true })).toBeVisible();
  }
  await expect(preview.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  await expect(preview.getByRole('button', { name: 'Use this template' })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(preview).toBeHidden();
  await expect(monthly).toBeFocused();
  expect((await monthly.boundingBox()).y).toBe(originalPosition);
  await page.getByRole('button', { name: 'Back to project' }).click();
  await expect(page.getByRole('textbox', { name: 'Project name' })).toHaveValue('Replacement preview');
  await expect(page.getByRole('combobox', { name: 'Jump to slide' }).locator('option:checked')).toHaveText('Slide 1 of 1');
});

test('a compact offline replacement can be canceled, applied empty, and restored with its crop', async ({ page, context }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page);
  await importAll(page);
  await createCarousel(page, 'Blank 4:5', 'Original layout');
  await chooseEditorInsertion(page, 'Media');
  await page.getByRole('button', { name: 'Use Photo 01.png' }).click();
  const adjust = selectionActions(page).getByRole('button', { name: 'Adjust', exact: true });
  const adjustment = page.getByRole('group', { name: 'Adjust media' });
  const zoom = adjustment.getByRole('slider', { name: 'Zoom', exact: true });
  await adjust.click();
  await zoom.fill('1.75');
  await adjustment.getByRole('button', { name: 'Done', exact: true }).click();
  await context.setOffline(true);

  const projectOptions = page.getByLabel('Project options');
  const openChange = async () => {
    await projectOptions.click();
    await page.getByRole('button', { name: 'Change template' }).click();
  };
  const diptychs = page.getByRole('button', { name: /^Diptychs / });
  const preview = page.getByRole('dialog', { name: 'Diptychs' });
  const useTemplate = preview.getByRole('button', { name: 'Use this template' });
  const confirm = page.getByRole('dialog', { name: 'Confirm template change' });
  const close = confirm.getByRole('button', { name: 'Close', exact: true });
  const apply = confirm.getByRole('button', { name: 'Apply template', exact: true });
  const layerList = page.getByRole('group', { name: 'Select layer' });
  const layers = layerList.getByRole('button');
  const original = layers.getByText('Photo 01.png', { exact: true });
  const layerPanel = page.getByRole('button', { name: 'Layers', exact: true });

  await openChange();
  await diptychs.click();
  await useTemplate.press('Enter');
  await expect(confirm.getByRole('heading', { name: 'Apply Diptychs?' })).toBeVisible();
  await expect(close).toBeFocused();
  await expect(apply).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(confirm).toBeHidden();
  await expect(diptychs).toBeFocused();
  await page.getByRole('button', { name: 'Back to project' }).click();

  await layerPanel.click();
  await original.click();
  await adjust.click();
  await expect(zoom).toHaveValue('1.75');
  await adjustment.getByRole('button', { name: 'Cancel', exact: true }).click();

  await openChange();
  await diptychs.press('Enter');
  await useTemplate.click();
  await apply.click();
  await expect(page.getByLabel('Continuous canvas')).toBeFocused();
  const jump = page.getByRole('combobox', { name: 'Jump to slide' });
  await expect(jump.locator('option:checked')).toHaveText('Slide 1 of 4');
  await expect(layers).toHaveCount(8);
  await expect(layerList.getByRole('button', { name: /^Frame \d+ Slide [1-4]$/ })).toHaveCount(8);

  await projectOptions.click();
  await page.getByRole('button', { name: 'Restore layout' }).click();
  await expect(page.getByRole('textbox', { name: 'Project name' })).toHaveValue('Original layout');
  await expect(jump.locator('option:checked')).toHaveText('Slide 1 of 1');
  await expect(layers).toHaveCount(1);
  await original.click();
  await adjust.click();
  await expect(zoom).toHaveValue('1.75');
});

test('all built-in templates have artwork on every slide while offline', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockDesktop(page, false);
  await expect(page.getByRole('button', { name: 'Preview Paper Album' }).locator('canvas')).toHaveCount(2);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Browse templates' }).click();

  const layouts = [
    ['Paper Album', '4:5', 5, 9], ['Wide to Detail', '4:5', 5, 7],
    ['Portrait', '4:5', 4, 4], ['Magazine', '4:5', 5, 6], ['Diptychs', '1:1', 4, 8],
    ['Travel Journal', '4:5', 6, 8], ['Contact Sheet', '4:5', 5, 10],
    ['Photo Dump', '4:5', 7, 14], ['Monthly', '4:5', 8, 20], ['Torn Postcards', '4:5', 4, 6],
    ['Travel Collage', '4:5', 14, 19], ['Single Portrait', '4:5', 1, 1],
    ['Diagonal Portraits', '4:5', 1, 2], ['Side-by-Side Portraits', '4:5', 1, 2],
    ['Stacked Landscapes', '4:5', 1, 2], ['Single Landscape', '4:5', 1, 1],
    ['Single Square', '4:5', 1, 1], ['Bordered Portrait', '4:5', 1, 1],
    ['Bordered Stacked Landscapes', '4:5', 1, 2], ['Bordered Landscape', '4:5', 1, 1],
    ['Bordered Square', '4:5', 1, 1], ['Inset Snapshot', '4:5', 1, 1],
    ['Stacked Film Windows', '4:5', 1, 2],
  ];
  const catalog = page.getByRole('region', { name: 'Built-in templates' });
  await expect(catalog.getByRole('button')).toHaveCount(layouts.length);
  for (const [name, ratio, slides, slots] of layouts) {
    const metadata = `${ratio} · ${slides} ${slides === 1 ? 'slide' : 'slides'} · ${slots} photo ${slots === 1 ? 'slot' : 'slots'}`;
    const card = catalog.getByRole('button', { name: new RegExp(`^${name} `) });
    await expect(card.getByText(metadata, { exact: true })).toBeVisible();
    await card.click();
    const example = page.getByRole('dialog', { name });
    await expect(example.getByText(metadata, { exact: true })).toBeVisible();

    for (let slide = 1; slide <= slides; slide++) {
      await expect(example.getByText(`${slide} / ${slides}`, { exact: true })).toBeVisible();
      const canvas = example.getByRole('region', { name: `Slide ${slide}`, exact: true }).locator('canvas');
      const [width, height] = ratio.split(':').map(Number);
      const bounds = await canvas.boundingBox();
      expect(bounds.width / bounds.height).toBeCloseTo(width / height, 2);
      await expect.poll(() => canvas.evaluate(element => {
        const pixels = element.getContext('2d').getImageData(0, 0, element.width, element.height).data;
        let darkSamples = 0;
        for (let i = 0; i < pixels.length; i += 109 * 4) {
          if (pixels[i + 3] === 255 && Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) < 100) darkSamples++;
        }
        return darkSamples / Math.ceil(pixels.length / (109 * 4));
      }), { message: `${name} slide ${slide} shows the bundled lunar photography` }).toBeGreaterThan(0.03);
      if (slide < slides) await page.keyboard.press('ArrowRight');
    }
    await page.keyboard.press('Escape');
    await expect(card).toBeFocused();
  }
});

test('applying the Paper Album example keeps its cut, caption, and decoration with empty frames', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockDesktop(page, false);
  await expect(page.getByRole('button', { name: 'Preview Paper Album' }).locator('canvas')).toHaveCount(2);
  await page.getByRole('button', { name: 'Browse templates' }).click();
  await page.getByRole('button', { name: /^Paper Album / }).click();
  const sample = page.getByRole('dialog', { name: 'Paper Album' });
  const pixel = (dialog, slide, x, y) => dialog.getByRole('region', { name: `Slide ${slide}`, exact: true })
    .locator('canvas').evaluate((canvas, position) => Array.from(canvas.getContext('2d').getImageData(
      Math.round(canvas.width * position.x), Math.round(canvas.height * position.y), 1, 1).data), { x, y });

  const tape = await pixel(sample, 1, 0.19, 0.09);
  await page.keyboard.press('ArrowRight');
  await expect(sample.getByText('2 / 5', { exact: true })).toBeVisible();
  const leftBorder = await pixel(sample, 2, 0.98, 0.24);
  const filled = await pixel(sample, 2, 0.55, 0.41);
  await page.keyboard.press('ArrowRight');
  await expect(sample.getByText('3 / 5', { exact: true })).toBeVisible();
  const rightBorder = await pixel(sample, 3, 0.02, 0.24);
  expect(rightBorder).toEqual(leftBorder);
  expect(leftBorder).toEqual([249, 244, 232, 255]);

  await sample.getByRole('button', { name: 'Use this template' }).click();
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  const applied = page.getByRole('dialog', { name: 'Carousel preview' });
  await expect.poll(() => pixel(applied, 1, 0.19, 0.09)).toEqual(tape);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => pixel(applied, 2, 0.98, 0.24)).toEqual(leftBorder);
  expect(await pixel(applied, 2, 0.55, 0.41)).not.toEqual(filled);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => pixel(applied, 3, 0.02, 0.24)).toEqual(rightBorder);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  const layers = page.getByRole('group', { name: 'Select layer' });
  await expect(layers.getByRole('button', { name: /^Frame / })).toHaveCount(9);
  await layers.getByRole('button', { name: /Lunar field notes/ }).click();
  await propertiesToggle(page).click();
  const caption = page.getByRole('textbox', { name: 'Caption text' });
  await expect(caption).toHaveValue('Lunar field notes');
  await caption.fill('My moon notes');
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await expect(layers.getByRole('button', { name: /My moon notes/ })).toBeVisible();
  await layers.getByRole('button', { name: /Paper tape/ }).click();
  await propertiesToggle(page).click();
  await expect(page.getByRole('button', { name: 'Rotate sticker' }).first()).toBeVisible();
});

test('Home previews finished examples and starts an empty editable Paper Album', async ({ page }) => {
  await mockDesktop(page, false);
  const navigation = page.getByRole('navigation', { name: 'Workspace' });
  await expect(navigation.getByRole('button')).toHaveText(['Home', 'Library', 'Projects']);
  await expect(navigation.getByRole('button', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('dialog', { name: 'Review import' }).getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Import', exact: true })).toBeFocused();
  await navigation.getByRole('button', { name: 'Library' }).click();
  await expect(page.getByRole('heading', { name: 'All Photos' })).toBeVisible();
  await navigation.getByRole('button', { name: 'Home' }).click();
  await page.getByRole('button', { name: 'Browse templates' }).click();
  await expect(page.getByRole('button', { name: /Paper Album.*4:5.*5 slides.*9 photo slots/ })).toBeVisible();
  await navigation.getByRole('button', { name: 'Home' }).click();
  for (const name of ['Portrait', 'Paper Album']) {
    await page.getByRole('button', { name: `Preview ${name}`, exact: true }).click();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#preview-counter')).toContainText('2 /');
    await page.getByRole('button', { name: 'Previous' }).click();
    await expect(page.locator('#preview-counter')).toContainText('1 /');
    if (name === 'Portrait') {
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: 'Preview Portrait', exact: true })).toBeFocused();
    }
  }
  await page.getByRole('button', { name: 'Use this template' }).click();
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Project name' })).toBeVisible();
  await expect(navigation).toBeHidden();
  const savedLibrary = () => page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')));
  await expect.poll(async () => (await savedLibrary())?.projects[0]?.composition.template).toBe('paper');
  const { projects, photos } = await savedLibrary();
  expect(photos).toEqual([]);
  const frames = projects[0].composition.layers.filter(layer => layer.kind === 'frame');
  expect(frames).toHaveLength(9);
  expect(frames.every(frame => !frame.photoId)).toBe(true);
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await page.getByRole('button', { name: /Lunar field notes/ }).click();
  await propertiesToggle(page).click();
  await page.getByRole('textbox', { name: 'Caption text' }).fill('My field notes');
  await page.getByLabel('Project options').click();
  await page.getByRole('button', { name: 'Save as template' }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Field notes template');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'New carousel' }).click();
  const custom = page.getByRole('region', { name: 'Custom templates' });
  await custom.getByRole('button', { name: /Field notes template.*4:5.*5 slides.*9 photo slots/ }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Second field notes');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await expect(page.getByRole('button', { name: /My field notes/ })).toBeVisible();
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'New carousel' }).click();
  await page.getByRole('button', { name: 'Blank 4:5' }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Blank study');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Project name' })).toHaveValue('Blank study');
});

test('Paper Album layers expose contextual editing and keep slide controls fixed', async ({ page }) => {
  await mockDesktop(page);
  await createCarousel(page, /^Paper Album/);
  const host = page.getByLabel('Continuous canvas');
  const slides = page.getByRole('group', { name: 'Slides' });
  const slideRow = await slides.boundingBox();
  const layers = page.getByRole('button', { name: 'Layers', exact: true });
  const stack = page.getByRole('group', { name: 'Select layer' });
  const actions = selectionActions(page);

  await layers.click();
  await stack.getByRole('button', { name: /^Lunar field notes/ }).click();
  const editText = actions.getByRole('button', { name: 'Edit text' });
  await expect(editText).toBeVisible();
  await expect(actions).toHaveAccessibleDescription('Text · Lunar field notes');
  await editText.focus();
  await page.keyboard.press('Enter');
  const caption = page.getByRole('textbox', { name: 'Edit text on canvas' });
  await expect(caption).toBeFocused();
  await caption.fill('Field study');
  await page.keyboard.press('Escape');
  await expect(editText).toBeFocused();
  await expect(actions).toHaveAccessibleDescription('Text · Field study');

  await actions.getByRole('button', { name: 'More', exact: true }).click();
  await actions.getByRole('button', { name: 'Properties', exact: true }).click();
  const properties = page.getByRole('complementary', { name: 'Properties', exact: true });
  await expect(properties.getByRole('button', { name: 'Close inspector' })).toBeFocused();
  await expect(properties.getByRole('textbox', { name: 'Caption text' })).toHaveValue('Field study');
  await properties.getByRole('combobox', { name: 'Typeface' }).selectOption({ label: 'Handwritten' });
  await expect(properties.getByRole('combobox', { name: 'Typeface' })).toHaveValue('handwritten');
  await expect(properties.getByRole('slider', { name: 'Text size' })).toBeVisible();
  await expect(stack).toBeHidden();
  expect((await slides.boundingBox()).y).toBe(slideRow.y);

  await layers.click();
  await stack.getByRole('button', { name: /^Paper tape/ }).click();
  await expect(actions).toHaveAccessibleDescription('Sticker · Paper tape');
  await actions.getByRole('button', { name: 'Rotate sticker' }).click();
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled();

  await chooseEditorInsertion(page, 'Grid');
  await page.getByRole('button', { name: 'Two columns', exact: true }).click();
  await expect(host).toHaveAccessibleDescription('Grid');
  const gridSettings = actions.getByRole('button', { name: 'Grid settings' });
  await gridSettings.click();
  const layout = properties.getByRole('combobox', { name: 'Layout' });
  await expect(layout).toBeFocused();
  await layout.selectOption({ label: 'Two rows' });
  await expect(layout).toHaveValue('two-rows');
  await expect(layout).toBeFocused();
  await expect(properties.getByRole('slider', { name: 'Gap' })).toBeVisible();
  expect((await slides.boundingBox()).y).toBe(slideRow.y);
});

test('Properties reveals offscreen text for editing and reflects the saved height', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockDesktop(page);
  await createCarousel(page, /^Paper Album/);
  const host = page.getByLabel('Continuous canvas');
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await page.getByRole('group', { name: 'Select layer' }).getByRole('button', { name: /^Lunar field notes/ }).click();
  await propertiesToggle(page).click();
  const properties = page.getByRole('complementary', { name: 'Properties', exact: true });
  const height = properties.getByLabel('Height', { exact: true });
  const originalHeight = await height.inputValue();
  await page.getByRole('combobox', { name: 'Jump to slide' }).selectOption('4');
  await expect(selectionActions(page)).toBeHidden();

  const edit = properties.getByRole('button', { name: 'Edit text', exact: true });
  await edit.press('Enter');
  const caption = page.getByRole('textbox', { name: 'Edit text on canvas' });
  await expect(caption).toBeFocused();
  await expect(caption).toBeInViewport({ ratio: 0.8 });
  const canvasBounds = await host.boundingBox();
  const captionBounds = await caption.boundingBox();
  expect(captionBounds.x).toBeGreaterThanOrEqual(canvasBounds.x);
  expect(captionBounds.x + captionBounds.width).toBeLessThanOrEqual(canvasBounds.x + canvasBounds.width);
  await caption.fill('Field study\nWeather notes\nObservations\nCollected details');
  await page.keyboard.press('Escape');
  await expect(edit).toBeFocused();
  const savedHeight = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('synthetic-library')).projects[0].composition.layers.find(layer => layer.text?.startsWith('Field study')).h);
  expect(savedHeight).toBeGreaterThan(Number(originalHeight));
  await expect(height).toHaveValue(String(Math.round(savedHeight)));

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(height).toHaveValue(originalHeight);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(height).toHaveValue(String(Math.round(savedHeight)));
});

test('Home resumes a saved carousel with its placed artwork at minimum window size', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page);
  await importAll(page);
  await createCarousel(page, /^Portrait/, 'Field study');
  await page.locator('#canvas-host canvas').first().click({ position: { x: 140, y: 125 } });
  await page.getByRole('button', { name: 'Use Photo 01.png' }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')).projects[0].composition.layers[0].photoId)).toBe('photo-1');

  await page.reload();
  const resume = page.getByRole('region', { name: 'Recent projects' }).getByRole('button', { name: 'Resume Field study' });
  const artwork = resume.locator('canvas');
  await expect(artwork).toBeVisible();
  await expect.poll(() => artwork.evaluate(canvas => Array.from(canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data)))
    .toEqual([52, 141, 173, 255]);
  const bounds = await resume.boundingBox();
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(760);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(571);

  await resume.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Project name' })).toHaveValue('Field study');
  const composition = page.locator('#canvas-host canvas').first();
  await expect.poll(() => composition.evaluate(canvas => Array.from(canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data)))
    .toEqual([52, 141, 173, 255]);
});

test('new editor opens on a continuous canvas with Add in the project header', async ({ page }) => {
  await mockDesktop(page);
  await createCarousel(page, /^Portrait/);
  await expect(page.locator('#editor-tray')).toBeHidden();
  const header = page.locator('main > header');
  const add = header.getByRole('button', { name: 'Add', exact: true });
  const choices = header.getByRole('group', { name: 'Insert elements' });
  const slides = page.getByRole('group', { name: 'Slides' });
  const slideRow = await slides.boundingBox();
  await add.focus();
  await page.keyboard.press('Enter');
  await expect(add).toHaveAttribute('aria-expanded', 'true');
  await expect(choices.getByRole('button', { name: 'Media', exact: true })).toBeFocused();
  for (const name of ['Media', 'Text', 'Sticker', 'Frame', 'Grid']) {
    await expect(choices.getByRole('button', { name, exact: true })).toBeVisible();
  }
  expect((await slides.boundingBox()).y).toBe(slideRow.y);
  await page.keyboard.press('Escape');
  await expect(add).toBeFocused();
  await expect(choices).toBeHidden();
  expect((await slides.boundingBox()).y).toBe(slideRow.y);
  await page.getByRole('button', { name: 'Fit entire carousel' }).click();
  const host = page.locator('#canvas-host');
  expect(await host.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.getByRole('button', { name: 'Show cuts' }).click();
  await expect(page.getByRole('button', { name: 'Show cuts' })).toHaveAttribute('aria-pressed', 'true');
});

test('dragging a frame is one undoable edit and redo survives reopening', async ({ page }) => {
  await mockDesktop(page);
  await createCarousel(page, /^Portrait/);
  const canvas = await page.locator('#canvas-host canvas').first().boundingBox();
  await page.mouse.move(canvas.x + canvas.width * 0.3, canvas.y + canvas.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(canvas.x + canvas.width * 0.45, canvas.y + canvas.height * 0.4, { steps: 12 });
  await page.mouse.up();
  const properties = propertiesToggle(page);
  await properties.click();
  const x = page.getByLabel('X', { exact: true });
  const moved = await x.inputValue();
  expect(Number(moved)).toBeGreaterThan(25);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(x).toHaveValue('24');
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(x).toHaveValue(moved);
  await page.reload();
  await page.getByRole('button', { name: 'Resume Untitled carousel', exact: true }).click();
  await properties.click();
  await expect(x).toHaveValue(moved);
});


test('canvas selection resizes from all eight handles and rotates from the circle', async ({ page }) => {
  await mockDesktop(page);
  await importAll(page);
  await createCarousel(page, /^Portrait/);

  const host = page.getByLabel('Continuous canvas');
  const artboard = host.locator('canvas').first();
  const savedFrame = () => page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')).projects[0].composition.layers[0]);
  const original = await savedFrame();
  const bounds = await artboard.boundingBox();
  const scale = bounds.width / 360;
  const position = (x, y) => ({ x: bounds.x + x * scale, y: bounds.y + y * scale });
  const center = position(original.x + original.w / 2, original.y + original.h / 2);
  await page.mouse.click(center.x, center.y);
  await page.getByRole('button', { name: 'Use Photo 01.png' }).click();

  const handles = [
    [0, 0, 'nwse-resize'], [0.5, 0, 'ns-resize'], [1, 0, 'nesw-resize'],
    [0, 0.5, 'ew-resize'], [1, 0.5, 'ew-resize'],
    [0, 1, 'nesw-resize'], [0.5, 1, 'ns-resize'], [1, 1, 'nwse-resize'],
  ];
  const drag = async ({ x, y }, dx, dy, cursor) => {
    await page.mouse.move(x, y);
    await expect(host).toHaveCSS('cursor', cursor);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
    await page.mouse.up();
  };
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  for (const [u, v, cursor] of handles) {
    const dx = Math.sign(u - 0.5) * 20;
    const dy = Math.sign(v - 0.5) * 20;
    await drag(position(original.x + u * original.w, original.y + v * original.h), dx, dy, cursor);
    await expect.poll(async () => {
      const resized = await savedFrame();
      return Math.max(
        Math.abs(resized.w - original.w - Math.abs(dx) / scale),
        Math.abs(resized.h - original.h - Math.abs(dy) / scale),
        Math.abs(resized.x - original.x - Math.min(0, dx) / scale),
        Math.abs(resized.y - original.y - Math.min(0, dy) / scale),
      );
    }).toBeLessThan(2);
    await undo.click();
    await expect.poll(async () => {
      const { x, y, w, h } = await savedFrame();
      return { x, y, w, h };
    }).toEqual({ x: original.x, y: original.y, w: original.w, h: original.h });
  }

  const rotation = position(original.x + original.w / 2, original.y + original.h + 12 / scale);
  await drag(rotation, (rotation.y - center.y) / 2, -(rotation.y - center.y) / 2, 'grab');
  await expect.poll(async () => (await savedFrame()).rotation).toBeCloseTo(-Math.PI / 4, 1);
  const rotated = await savedFrame();
  expect([rotated.x, rotated.y, rotated.w, rotated.h]).toEqual([original.x, original.y, original.w, original.h]);
  await undo.click();
  await expect.poll(async () => (await savedFrame()).rotation).toBeUndefined();
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect.poll(async () => (await savedFrame()).rotation).toBeCloseTo(-Math.PI / 4, 1);
});

test('a grid snaps to slide guides and can resize across a hidden cut', async ({ page }) => {
  await mockDesktop(page, false);
  await createCarousel(page, 'Blank 4:5');
  await page.getByRole('button', { name: 'Add slide', exact: true }).click();
  await page.getByRole('button', { name: 'Fit entire carousel' }).click();
  await page.locator('#slide-jump').selectOption('0');
  await chooseEditorInsertion(page, 'Grid');
  await page.getByRole('button', { name: 'Two columns', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Show cuts' })).toHaveAttribute('aria-pressed', 'false');

  const savedGrid = () => page.evaluate(() =>
    JSON.parse(localStorage.getItem('synthetic-library')).projects[0].composition.layers[0]);
  const grid = await savedGrid();
  const bounds = await page.locator('#canvas-host canvas').first().boundingBox();
  const scale = bounds.width / 360;
  const cut = bounds.x + bounds.width;
  const middle = bounds.y + bounds.height / 2;
  const overlay = page.locator('.selection-overlay');
  const guideAt = (x, y) => overlay.evaluate((canvas, { x, y }) => {
    const rect = canvas.getBoundingClientRect();
    const scale = canvas.width / rect.width;
    const pixelX = Math.round((x - rect.x) * scale);
    const pixelY = Math.round((y - rect.y) * scale);
    const { data } = canvas.getContext('2d').getImageData(pixelX - 2, pixelY - 2, 5, 5);
    return data.some((value, index) => index % 4 === 3 && value > 0);
  }, { x, y });

  const grabX = grid.w / 4 * scale;
  const grabY = grid.h / 4 * scale;
  await page.keyboard.down('Shift');
  await page.mouse.move(bounds.x + grid.x * scale + grabX, bounds.y + grid.y * scale + grabY);
  await page.mouse.down();
  await page.mouse.move(bounds.x + grabX + 3, middle - grabY + 3);
  await expect.poll(() => guideAt(bounds.x + 16, middle)).toBe(true);
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect.poll(savedGrid).toMatchObject({ x: 0, y: (450 - grid.h) / 2 });
  await expect.poll(() => guideAt(bounds.x + 16, middle)).toBe(false);

  const startResize = async () => {
    await page.mouse.move(bounds.x + grid.w * scale, middle);
    await expect(page.getByLabel('Continuous canvas')).toHaveCSS('cursor', 'ew-resize');
    await page.mouse.down();
    await page.mouse.move(cut - 3, middle);
  };
  const guideY = bounds.y + 20;
  await startResize();
  await expect.poll(() => guideAt(cut, guideY)).toBe(true);
  await page.mouse.move(cut + 9, middle);
  await expect.poll(() => guideAt(cut, guideY)).toBe(true);
  await page.mouse.up();
  await expect.poll(savedGrid).toMatchObject({ x: 0, w: 360, h: grid.h });
  await expect.poll(() => guideAt(cut, guideY)).toBe(false);

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(savedGrid).toMatchObject({ x: 0, w: grid.w });
  await startResize();
  await page.mouse.move(cut + 18, middle);
  await expect.poll(() => guideAt(cut, guideY)).toBe(false);
  await page.mouse.up();
  await expect.poll(async () => (await savedGrid()).w).toBeGreaterThan(360);
  await expect.poll(async () => (await savedGrid()).x).toBe(0);

  const wideGrid = await savedGrid();
  await page.mouse.move(bounds.x + wideGrid.w * scale, middle);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2 + 3, middle);
  await page.mouse.up();
  await expect.poll(savedGrid).toMatchObject({ x: 0, w: 180 });
});

test('a fixed-ratio camera frame snaps to the nearer edge during corner resize', async ({ page }) => {
  await mockDesktop(page, false);
  await createCarousel(page, 'Blank 4:5');
  await chooseEditorInsertion(page, 'Frame');
  await page.getByRole('button', { name: 'Sony Cyber-shot Hot Pink', exact: true }).click();
  const savedFrame = () => page.evaluate(() =>
    JSON.parse(localStorage.getItem('synthetic-library')).projects[0].composition.layers[0]);
  const frame = await savedFrame();
  const ratio = frame.w / frame.h;
  const artboard = page.locator('#canvas-host canvas').first();
  const bounds = await artboard.boundingBox();
  const scale = bounds.width / 360;
  const right = 360 - 2 / scale;
  const bottom = 450 - 5 / scale;
  const y = bottom - (right - frame.x) / ratio;

  const properties = propertiesToggle(page);
  await properties.click();
  const yInput = page.getByLabel('Y', { exact: true });
  await yInput.fill(String(y));
  await yInput.press('Tab');
  await properties.click();

  const canvas = await artboard.boundingBox();
  const finalScale = canvas.width / 360;
  const position = (x, y) => ({ x: canvas.x + x * finalScale, y: canvas.y + y * finalScale });
  const start = position(frame.x + frame.w, y + frame.h);
  const end = position(right, bottom);
  await page.mouse.move(start.x, start.y);
  await expect(page.getByLabel('Continuous canvas')).toHaveCSS('cursor', 'nwse-resize');
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await page.mouse.up();

  await expect.poll(async () => {
    const { x, w } = await savedFrame();
    return x + w;
  }).toBeCloseTo(360, 6);
  const resized = await savedFrame();
  expect(resized.y).toBeCloseTo(y, 6);
  expect(resized.w / resized.h).toBeCloseTo(ratio, 6);
  expect(resized.y + resized.h).toBeLessThan(450);
});

test('grid and paper sticker pickers show artwork and support keyboard insertion', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page, false);
  await createCarousel(page, 'Blank 4:5', 'Visual pickers');
  await chooseEditorInsertion(page, 'Grid');
  const grids = page.getByRole('dialog', { name: 'Grid layouts' });
  const layout = grids.getByRole('button', { name: 'Offset columns' });
  await expect(layout).toHaveText('');
  const cells = layout.locator('.grid-sample > span');
  await expect(cells).toHaveCount(4);
  const [leftTop, , rightTop] = await cells.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().height));
  expect(leftTop).toBeGreaterThan(rightTop);
  await layout.press('Enter');
  await expect(grids).not.toBeVisible();

  await chooseEditorInsertion(page, 'Sticker');
  const stickers = page.getByRole('dialog', { name: 'Stickers' });
  const sticker = stickers.getByRole('button', { name: 'Pen mark' });
  await expect(sticker).toHaveText('');
  expect(await sticker.locator('canvas').evaluate(canvas => {
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    return data.some((channel, index) => index % 4 === 3 && channel > 0);
  })).toBe(true);
  await sticker.press('Enter');
  await expect(stickers).not.toBeVisible();

  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')).projects[0].composition.layers))
    .toMatchObject([{ kind: 'grid', layout: 'offset-vertical' }, { kind: 'paper-tape', style: 'mark' }]);
});

test('rotating a grid moves both its editable cells and their exported pixels', async ({ page }) => {
  await mockDesktop(page);
  await importAll(page);
  await createCarousel(page, 'Blank 4:5');
  await chooseEditorInsertion(page, 'Grid');
  await page.getByRole('button', { name: 'Two columns', exact: true }).click();

  const host = page.getByLabel('Continuous canvas');
  const bounds = await host.locator('canvas').first().boundingBox();
  const scale = bounds.width / 360;
  const savedGrid = () => page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')).projects[0].composition.layers[0]);
  const grid = await savedGrid();
  const cx = grid.x + grid.w / 2;
  const cy = grid.y + grid.h / 2;
  const radius = grid.h / 2 * scale + 12;
  await page.mouse.move(bounds.x + cx * scale, bounds.y + cy * scale + radius);
  await expect(host).toHaveCSS('cursor', 'grab');
  await page.mouse.down();
  await page.mouse.move(bounds.x + cx * scale + radius, bounds.y + cy * scale, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await savedGrid()).rotation).toBeCloseTo(-Math.PI / 2, 1);
  const cell = (await savedGrid()).cells[0];
  const rotatedCenter = { x: cx + (cell.y + cell.h / 2 - cy), y: cy - (cell.x + cell.w / 2 - cx) };
  await page.mouse.click(bounds.x + rotatedCenter.x * scale, bounds.y + rotatedCenter.y * scale);
  await page.getByRole('button', { name: 'Use Photo 01.png' }).click();
  await expect.poll(async () => (await savedGrid()).cells[0].photoId).toBe('photo-1');

  await expect(await exportDimensions(page)).toEqual([['01.jpg', 1080, 1350]]);
  const color = await page.evaluate(async ({ x, y }) => {
    const bytes = new Uint8Array(window.testDesktop.exports[0].bytes);
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
    const context = document.createElement('canvas').getContext('2d');
    context.canvas.width = bitmap.width;
    context.canvas.height = bitmap.height;
    context.drawImage(bitmap, 0, 0);
    return [...context.getImageData(x * 3, y * 3, 1, 1).data];
  }, rotatedCenter);
  expect(color[2]).toBeGreaterThan(color[0] + 45);
});

test('Export opens the folder picker first and cancellation writes nothing', async ({ page }) => {
  await mockDesktop(page);
  await createCarousel(page, /^Portrait/);
  await page.evaluate(() => {
    window.testDesktop.chooseFolder = true;
    window.testDesktop.exportTrace = [];
  });
  const exportButton = page.getByRole('button', { name: /^Export/ });
  await exportButton.click();
  await expect.poll(() => page.evaluate(() => typeof window.testDesktop.returnFolder)).toBe('function');
  const steps = await page.evaluate(() => window.testDesktop.exportTrace);
  expect(steps).toEqual(['plugin:dialog|open']);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.evaluate(() => window.testDesktop.returnFolder(null));
  await expect(exportButton).toBeEnabled();
  expect(await page.evaluate(() => window.testDesktop.exports)).toHaveLength(0);
});

test('a failed export reports the write error and offers no reveal', async ({ page }) => {
  await mockDesktop(page);
  await createCarousel(page, 'Blank 4:5');
  await page.evaluate(() => { window.testDesktop.writeError = 'Permission denied for /chosen-folder/01.jpg.'; });
  const exportButton = page.getByRole('button', { name: /^Export/ });
  await exportButton.click();
  await expect(page.getByRole('status')).toHaveText('Could not export. Permission denied for /chosen-folder/01.jpg.');
  await expect(page.getByRole('button', { name: 'Reveal folder', exact: true })).toBeHidden();
  await expect(exportButton).toBeEnabled();
  expect(await page.evaluate(() => window.testDesktop.exports)).toHaveLength(0);
});

test('a successful offline export opens the exact destination on request', async ({ page, context }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page);
  await createCarousel(page, 'Blank 4:5');
  await context.setOffline(true);
  const folder = '/Volume/Offline delivery/April';
  await page.evaluate(() => { window.testDesktop.chooseFolder = true; });
  await page.getByRole('button', { name: /^Export/ }).click();
  await expect.poll(() => page.evaluate(() => typeof window.testDesktop.returnFolder)).toBe('function');
  await page.evaluate(destination => window.testDesktop.returnFolder(destination), folder);
  await expect(page.getByRole('status')).toHaveText(`Exported 1 slide to ${folder}`);
  expect(await page.evaluate(() => window.testDesktop.writtenFolder)).toBe(folder);

  const reveal = page.getByRole('button', { name: 'Reveal folder', exact: true });
  await reveal.focus();
  await expect(reveal).toBeFocused();
  await reveal.press('Enter');
  await expect.poll(() => page.evaluate(() => window.testDesktop.revealedFolder)).toBe(folder);
  await page.getByRole('button', { name: 'Dismiss notification' }).press('Enter');
  await expect(page.getByRole('status')).toBeEmpty();
  await expect(reveal).toBeHidden();
});

async function createSyntheticClip(page) {
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    const stream = canvas.captureStream(24);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/mp4' });
    const chunks = [];
    recorder.ondataavailable = ({ data }) => chunks.push(data);
    const stopped = new Promise(resolve => { recorder.onstop = resolve; });
    recorder.start();
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = i < 8 ? '#ac4d56' : '#4895b2';
      ctx.fillRect(0, 0, 320, 240);
      await new Promise(resolve => setTimeout(resolve, 45));
    }
    recorder.stop();
    await stopped;
    stream.getTracks().forEach(track => track.stop());
    window.testDesktop.videoBytes = await new Blob(chunks, { type: 'video/mp4' }).arrayBuffer();
    window.testDesktop.imported = [{ id: 'clip', name: 'Synthetic.mp4', path: '/shoot/Synthetic.mp4', modified: 1234 }];
  });
}

test('a mixed carousel exports an MP4 and JPEG in slide order', async ({ page }) => {
  await mockDesktop(page);
  await createSyntheticClip(page);
  await importAll(page);
  await expect(page.getByRole('button', { name: 'Preview Synthetic.mp4' })).toBeVisible();
  await createCarousel(page, 'Blank 4:5');
  await chooseEditorInsertion(page, 'Media');
  await page.getByRole('button', { name: 'Use Synthetic.mp4' }).click();
  await page.getByRole('button', { name: 'Add slide' }).click();
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Exported 2 slides to /chosen-folder');
  const outputs = await page.evaluate(async () => {
    const [motion, still] = window.testDesktop.exports;
    const video = document.createElement('video');
    video.src = URL.createObjectURL(new Blob([new Uint8Array(motion.bytes)], { type: 'video/mp4' }));
    await new Promise((resolve, reject) => { video.onloadeddata = resolve; video.onerror = reject; });
    const jpeg = await createImageBitmap(new Blob([new Uint8Array(still.bytes)], { type: 'image/jpeg' }));
    return {
      names: [motion.filename, still.filename],
      videoSize: [video.videoWidth, video.videoHeight],
      jpegSize: [jpeg.width, jpeg.height],
      duration: video.duration,
      audioTracks: video.audioTracks.length,
    };
  });
  expect(outputs.names).toEqual(['01.mp4', '02.jpg']);
  expect(outputs.videoSize).toEqual([1080, 1350]);
  expect(outputs.jpegSize).toEqual([1080, 1350]);
  expect(outputs.audioTracks).toBe(0);
  expect(outputs.duration).toBeGreaterThan(0.4);
  expect(outputs.duration).toBeLessThan(1.2);
});

test('unavailable JPEG and H.264 Originals leave the composition visible and relink with their edits', async ({ page }) => {
  await mockDesktop(page);
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 120;
    const context = canvas.getContext('2d');
    context.fillStyle = '#1c44be';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const stream = canvas.captureStream(24);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/mp4;codecs=avc1' });
    const chunks = [];
    recorder.ondataavailable = ({ data }) => chunks.push(data);
    const stopped = new Promise(resolve => { recorder.onstop = resolve; });
    recorder.start();
    for (let i = 0; i < 8; i++) {
      context.fillRect(i, i, 2, 2);
      await new Promise(resolve => setTimeout(resolve, 45));
    }
    recorder.stop();
    await stopped;
    stream.getTracks().forEach(track => track.stop());
    window.testDesktop.videoBytes = await new Blob(chunks, { type: 'video/mp4' }).arrayBuffer();
    window.testDesktop.imported = [
      { id: 'jpeg', name: 'Recovery.jpg', path: '/shoot/Recovery.jpg', modified: 1201 },
      { id: 'clip', name: 'Recovery.mp4', path: '/shoot/Recovery.mp4', modified: 1200 },
      window.testDesktop.photos[0],
    ];
  });
  await importAll(page);
  await page.getByRole('button', { name: 'New album', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Recovery shoot');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Add photos', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Recovery.jpg', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Recovery.mp4', exact: true }).check();
  await page.getByRole('button', { name: 'Save album', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Recovery shoot' })).toBeVisible();
  await createCarousel(page, /^Portrait/, 'Recovery study');
  const layers = page.getByRole('button', { name: 'Layers', exact: true });
  await layers.click();
  await page.getByRole('group', { name: 'Select layer' }).getByRole('button', { name: /^Frame 1 Slide 1$/ }).click();
  await propertiesToggle(page).click();
  await page.getByRole('spinbutton', { name: 'X', exact: true }).fill('33');
  await page.getByRole('spinbutton', { name: 'X', exact: true }).press('Tab');
  await page.getByRole('slider', { name: 'Border width', exact: true }).fill('12');
  await layers.click();
  const fill = page.getByRole('button', { name: 'Fill', exact: true });
  await fill.click();
  await page.getByLabel('Fill target').selectOption('slot');
  await page.getByRole('button', { name: 'Color #afbdb2', exact: true }).click();
  await fill.click();

  const navigation = page.getByRole('group', { name: 'Slides' });
  const first = page.getByRole('button', { name: 'Previous slide' });
  const next = page.getByRole('button', { name: 'Next slide' });
  const openPreview = page.getByRole('button', { name: 'Preview', exact: true });
  const preview = page.getByRole('dialog', { name: 'Carousel preview' });
  const canvas = slide => preview.getByRole('region', { name: `Slide ${slide}`, exact: true }).locator('canvas');
  const copy = slide => canvas(slide).evaluate(async element => {
    const pixels = element.getContext('2d').getImageData(0, 0, element.width, element.height).data;
    const hash = await crypto.subtle.digest('SHA-256', pixels);
    return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  });
  const pixel = slide => canvas(slide).evaluate(element =>
    [...element.getContext('2d').getImageData(element.width / 2, element.height / 2, 1, 1).data]);

  await openPreview.click();
  await expect.poll(() => pixel(1)).toEqual([175, 189, 178, 255]);
  const emptyPhotoSlide = await copy(1);
  await preview.getByRole('button', { name: 'Next', exact: true }).click();
  await expect.poll(() => pixel(2)).toEqual([239, 235, 225, 255]);
  const emptyClipSlide = await copy(2);
  await preview.getByRole('button', { name: 'Close', exact: true }).click();

  const placeInFrame = async (slide, name) => {
    const frame = page.locator('#canvas-host canvas').nth(slide - 1);
    const box = await frame.boundingBox();
    await frame.click({ position: { x: box.width / 2, y: box.height / 2 } });
    await page.getByRole('button', { name: `Use ${name}`, exact: true }).click();
  };
  await placeInFrame(1, 'Recovery.jpg');
  await selectionActions(page).getByRole('button', { name: 'Adjust', exact: true }).click();
  const adjustment = page.getByRole('group', { name: 'Adjust media' });
  await adjustment.getByRole('slider', { name: 'Zoom', exact: true }).fill('2.2');
  await adjustment.getByRole('button', { name: 'Done', exact: true }).click();
  await next.click();
  await expect(navigation).toContainText('Slide 2 of 4');
  await placeInFrame(2, 'Recovery.mp4');
  await first.click();
  await expect(navigation).toContainText('Slide 1 of 4');

  await openPreview.click();
  await expect.poll(async () => (await pixel(1))[0]).toBeLessThan(100);
  const croppedPhotoSlide = await copy(1);
  await preview.getByRole('button', { name: 'Next', exact: true }).click();
  await expect.poll(async () => (await pixel(2))[0]).toBeLessThan(100);
  const clipPixel = await pixel(2);
  await preview.getByRole('button', { name: 'Close', exact: true }).click();

  // Disconnect the originals without a window focus event from the system.
  await page.evaluate(() => { window.testDesktop.missing = ['jpeg', 'clip']; });
  await page.getByRole('button', { name: 'Photos', exact: true }).click();
  const openLibrary = page.getByRole('complementary', { name: 'Photo Library', exact: true });
  await expect(openLibrary.getByRole('button', { name: 'Place Photo 01.png' })).toBeVisible();
  await expect(openLibrary.getByRole('button', { name: /^Place Recovery/ })).toHaveCount(0, { timeout: 1000 });
  await openLibrary.getByRole('button', { name: 'Close Photo Library' }).click();
  expect(await exportDimensions(page)).toEqual([
    ['01.jpg', 1080, 1350], ['02.jpg', 1080, 1350], ['03.jpg', 1080, 1350], ['04.jpg', 1080, 1350],
  ]);
  await openPreview.click();
  await expect.poll(() => copy(1)).toBe(emptyPhotoSlide);
  await preview.getByRole('button', { name: 'Next', exact: true }).click();
  await expect.poll(() => copy(2)).toBe(emptyClipSlide);
  const samplePoints = [[0.5, 0.5], [0.01, 0.5], [0.10, 0.5], [0.1, 0.1]];
  const previewSamples = await Promise.all([1, 2].map(slide => canvas(slide).evaluate((element, points) =>
    points.map(([x, y]) => [...element.getContext('2d').getImageData(element.width * x, element.height * y, 1, 1).data]), samplePoints)));
  await preview.getByRole('button', { name: 'Close', exact: true }).click();
  const decodedSamples = await page.evaluate(async (points) => {
    const samples = [];
    for (const { bytes } of window.testDesktop.exports.slice(0, 2)) {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }));
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext('2d');
      context.drawImage(bitmap, 0, 0);
      samples.push(points.map(([x, y]) => [...context.getImageData(canvas.width * x, canvas.height * y, 1, 1).data]));
    }
    return samples;
  }, samplePoints);
  for (const [slide, samples] of previewSamples.entries()) {
    for (const [point, rgba] of samples.entries()) {
      expect(decodedSamples[slide][point].every((channel, i) => Math.abs(channel - rgba[i]) <= 10)).toBe(true);
    }
  }
  const recovery = page.getByRole('button', { name: 'Relink 2 missing originals', exact: true });
  await expect(recovery).toBeVisible();

  await page.getByRole('button', { name: 'Photos', exact: true }).click();
  const tray = page.getByRole('complementary', { name: 'Photo Library' });
  await expect(tray.getByRole('button', { name: 'Place Photo 01.png' })).toBeVisible();
  await expect(tray.getByRole('button', { name: /^Place Recovery/ })).toHaveCount(0);
  await openReplacement(page);
  const picker = page.getByRole('dialog', { name: 'Photo Library picker' });
  await expect(picker.getByRole('button', { name: 'Use Photo 01.png' })).toBeVisible();
  await expect(picker.getByRole('button', { name: /^Use Recovery/ })).toHaveCount(0);
  await picker.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Library', exact: true }).click();
  await page.getByRole('button', { name: 'Recovery shoot', exact: true }).click();
  const missingLabels = page.getByText('Missing original', { exact: true });
  await expect(missingLabels).toHaveCount(2);
  for (const label of await missingLabels.all()) await expect(label).toBeVisible();
  const unavailablePhoto = page.getByRole('button', { name: 'Preview Recovery.jpg', exact: true });
  await expect(unavailablePhoto).toHaveAccessibleDescription('Original unavailable');
  await unavailablePhoto.click();
  const inspection = page.getByRole('dialog', { name: 'Photo preview' });
  await expect(inspection.getByText('Original unavailable')).toBeVisible();
  await inspection.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Relink 2 missing', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Recovery study' }) })
    .getByRole('button', { name: 'Open', exact: true }).click();
  await page.evaluate(() => {
    window.testDesktop.missing = [];
    window.testDesktop.focus();
  });
  await expect(recovery).toBeHidden();
  await page.evaluate(() => {
    window.testDesktop.missing = ['jpeg', 'clip'];
    window.testDesktop.focus();
  });
  await recovery.click();
  await expect(page.locator('#status')).toHaveText('Relinked 2 photos.');
  await expect(recovery).toBeHidden();

  await openPreview.click();
  await expect.poll(() => copy(1)).toBe(croppedPhotoSlide);
  await preview.getByRole('button', { name: 'Next', exact: true }).click();
  await expect.poll(() => pixel(2)).toEqual(clipPixel);
  await preview.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Library', exact: true }).click();
  await page.getByRole('button', { name: 'Recovery shoot', exact: true }).click();
  for (const name of ['Recovery.jpg', 'Recovery.mp4']) {
    const item = page.getByRole('button', { name: `Preview ${name}`, exact: true });
    await expect(item.locator('canvas')).toBeVisible();
  }
});

async function openCompactBatchProject(page) {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page, false);
  await page.evaluate(() => {
    localStorage.setItem('synthetic-library', JSON.stringify({
      photos: window.testDesktop.photos.slice(0, 4), favorites: [], albums: [],
      projects: [{
        id: 'keyboard-batch', name: 'Keyboard batch', updated: 100, editorLayer: 'grid',
        composition: {
          template: 'blank-portrait', ratio: '4:5', count: 1, background: { color: '#efebe1' }, slides: {},
          layers: [{ id: 'grid', kind: 'grid', layout: 'offset-vertical', x: 36, y: 60, w: 288, h: 330, gap: 6, dividers: {}, cells: [] }],
        },
      }],
    }));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Resume Keyboard batch' }).press('Enter');
}

async function tabTo(page, control) {
  // WebKit on macOS uses Option+Tab to include buttons in sequential focus.
  const key = process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
  for (let i = 0; i < 50; i++) {
    if (await control.evaluate(element => element === document.activeElement)) return;
    await page.keyboard.press(key);
  }
  await expect(control).toBeFocused();
}

test('keyboard users can start Batch Fill from a specific Grid cell in the compact editor', async ({ page }) => {
  await openCompactBatchProject(page);
  await tabTo(page, propertiesToggle(page));
  await page.keyboard.press('Enter');

  const inspector = page.getByRole('complementary', { name: 'Properties' });
  const cell = inspector.getByRole('button', { name: 'Grid cell 3', exact: true });
  await expect(cell).toBeVisible({ timeout: 3000 });
  await tabTo(page, cell);
  await page.keyboard.press('Enter');
  await expect(cell).toBeFocused();
  await expect(cell).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Continuous canvas')).toHaveAccessibleDescription('Grid cell 3');

  const batchFill = inspector.getByRole('button', { name: 'Batch Fill', exact: true });
  await tabTo(page, batchFill);
  await page.keyboard.press('Enter');

  const picker = page.getByRole('dialog', { name: 'Photo Library picker' });
  await expect(picker.getByRole('heading', { name: 'Batch Fill' })).toBeVisible();
  await expect(picker.getByRole('list', { name: 'Batch destinations' }).getByRole('listitem')).toHaveText([
    'Grid cell 3', 'Grid cell 4', 'Grid cell 2',
  ]);
  await page.keyboard.press('Escape');
  await expect(batchFill).toBeFocused();

  const wholeGrid = inspector.getByRole('button', { name: 'Whole grid', exact: true });
  await tabTo(page, wholeGrid);
  await page.keyboard.press('Enter');
  await expect(wholeGrid).toBeFocused();
  await expect(inspector.getByRole('combobox', { name: 'Layout' })).toHaveValue('offset-vertical');
});

async function openCompactBatchPicker(page) {
  await openCompactBatchProject(page);
  const slide = page.getByLabel('Continuous canvas').locator('canvas').first();
  const bounds = await slide.boundingBox();
  await slide.click({ position: { x: bounds.width * 0.25, y: bounds.height * 0.3 } });
  const picker = page.getByRole('dialog', { name: 'Photo Library picker' });
  await picker.getByRole('button', { name: 'Batch Fill' }).press('Enter');
  return picker;
}

test('Batch Fill keeps focus on the current Library result when another original becomes unavailable', async ({ page }) => {
  const picker = await openCompactBatchPicker(page);
  const search = picker.getByRole('searchbox');
  const first = picker.getByRole('button', { name: 'Select Photo 01.png', exact: true });
  const other = picker.getByRole('button', { name: 'Select Photo 02.png', exact: true });
  await first.press('Space');
  await page.evaluate(() => {
    window.testDesktop.missing = ['photo-2'];
    window.testDesktop.focus();
  });
  await expect(other).toBeHidden();
  await expect(first).toBeFocused();
  await expect(first).toHaveAttribute('aria-pressed', 'true');

  await page.evaluate(() => {
    window.testDesktop.missing.push('photo-1');
    window.testDesktop.focus();
  });
  await expect(first).toBeHidden();
  await expect(search).toBeFocused();
});

test('Batch Fill reports originals lost during confirmation and waits for a new confirmation', async ({ page }) => {
  const picker = await openCompactBatchPicker(page);
  const first = picker.getByRole('button', { name: 'Select Photo 01.png', exact: true });
  const second = picker.getByRole('button', { name: 'Select Photo 02.png', exact: true });
  const third = picker.getByRole('button', { name: 'Select Photo 03.png', exact: true });
  const count = picker.getByRole('status');
  const notice = picker.getByRole('alert');
  const fill = picker.getByRole('button', { name: 'Fill cells' });
  const search = picker.getByRole('searchbox');
  const targets = picker.getByRole('list', { name: 'Batch destinations' }).getByRole('listitem');

  await first.press('Space');
  await second.press('Space');
  await page.evaluate(() => { window.testDesktop.missing = ['photo-1']; });
  await fill.press('Enter');

  await expect(picker).toBeVisible();
  await expect(notice).toContainText('1 unavailable item was removed');
  await expect(notice).toBeInViewport();
  await expect(search).toBeFocused();
  await expect(count).toHaveText('1 of 4 selected');
  await expect(targets.first()).toHaveText(/Grid cell 1.*Photo 02.png/);
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await expect(fill).toBeEnabled();

  await page.evaluate(() => { window.testDesktop.missing.push('photo-2'); });
  await fill.press('Enter');
  await expect(count).toHaveText('0 of 4 selected');
  await expect(notice).toContainText('1 unavailable item was removed');
  await expect(fill).toBeDisabled();
  await expect(search).toBeFocused();

  await third.press('Space');
  await fill.press('Enter');
  await expect(picker).toBeHidden();
  const canvas = page.getByLabel('Continuous canvas');
  await expect(canvas).toHaveAccessibleDescription('Grid cell 1 · Photo 03.png');
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await undo.press('Enter');
  await expect(canvas).toHaveAccessibleDescription('Grid cell 1');
  await expect(undo).toBeDisabled();
});

test('Batch Fill maps photos and clips from an empty asymmetric Grid cell in one edit', async ({ page, context }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page, false);
  await page.evaluate(() => {
    const crop = { x: 0.5, y: 0.5, zoom: 1 };
    const cells = Array.from({ length: 4 }, (_, i) => ({
      id: `offset:${i}`, kind: 'frame', x: 0, y: 0, w: 1, h: 1, crop,
      ...(i === 3 ? { photoId: 'photo-2', crop: { ...crop, zoom: 1.75 } } : {}),
    }));
    const photos = [...window.testDesktop.photos, {
      id: 'clip', name: 'Synthetic.mp4', path: '/shoot/Synthetic.mp4', modified: 950,
    }];
    localStorage.setItem('synthetic-library', JSON.stringify({
      photos, favorites: [], zoom: 160,
      albums: [{ id: 'shoot', name: 'October shoot', photos: photos.slice(1).map(({ id }) => id) }],
      projects: [{
        id: 'batch', name: 'Batch carousel', updated: 100,
        composition: {
          template: 'blank-portrait', ratio: '4:5', count: 1, background: { color: '#efebe1' }, slides: {},
          layers: [{ id: 'offset', kind: 'grid', layout: 'offset-vertical', x: 36, y: 60, w: 288, h: 330, gap: 6, dividers: {}, cells }],
        },
      }],
    }));
  });
  await page.reload();
  await page.evaluate(async () => {
    window.testDesktop.missing = ['photo-3'];
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    const stream = canvas.captureStream(24);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/mp4' });
    const chunks = [];
    recorder.ondataavailable = ({ data }) => chunks.push(data);
    const stopped = new Promise(resolve => { recorder.onstop = resolve; });
    recorder.start();
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i < 6 ? '#ac4d56' : '#4895b2';
      ctx.fillRect(0, 0, 320, 240);
      await new Promise(resolve => setTimeout(resolve, 45));
    }
    recorder.stop();
    await stopped;
    stream.getTracks().forEach(track => track.stop());
    window.testDesktop.videoBytes = await new Blob(chunks, { type: 'video/mp4' }).arrayBuffer();
  });
  const resume = () => page.getByRole('button', { name: 'Resume Batch carousel' }).click();
  await resume();
  await context.setOffline(true);
  const canvas = page.getByLabel('Continuous canvas');
  const slide = canvas.locator('canvas').first();
  const selectCellAt = async (x, y) => {
    const bounds = await slide.boundingBox();
    await slide.click({ position: { x: bounds.width * x, y: bounds.height * y } });
  };
  const activeCell = () => selectCellAt(0.7, 0.24);
  await activeCell();
  const picker = page.getByRole('dialog', { name: 'Photo Library picker' });
  await expect(picker.getByRole('heading', { name: 'Choose media' })).toBeVisible();
  await expect(picker.getByText('Grid cell 3', { exact: true })).toBeVisible();
  await picker.getByRole('button', { name: 'Batch Fill', exact: true }).click();
  await expect(picker.getByRole('heading', { name: 'Batch Fill' })).toBeVisible();
  const targets = picker.getByRole('list', { name: 'Batch destinations' }).getByRole('listitem');
  await expect(targets).toHaveText([/Grid cell 3/, /Grid cell 2/]);
  await expect(picker.getByRole('status')).toHaveText('0 of 2 selected');
  const fill = picker.getByRole('button', { name: 'Fill cells' });
  const count = picker.getByRole('status');
  const album = picker.getByRole('combobox', { name: 'Album', exact: true });
  const search = picker.getByRole('searchbox');
  const clip = picker.getByRole('button', { name: 'Select Synthetic.mp4', exact: true });
  const photo = picker.getByRole('button', { name: 'Select Photo 01.png', exact: true });
  const results = picker.getByRole('region', { name: 'Library results' });
  const position = () => results.evaluate((element) => element.scrollTop);
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  const redo = page.getByRole('button', { name: 'Redo', exact: true });
  await expect(count).toBeInViewport();
  await expect(targets.last()).toBeInViewport();
  await expect(fill).toBeInViewport();
  await expect(fill).toBeDisabled();
  await expect(picker.getByRole('button', { name: 'Select Photo 03.png' })).toHaveCount(0);

  await album.selectOption({ label: 'October shoot' });
  await clip.scrollIntoViewIfNeeded();
  await clip.press('Space');
  const batchPosition = await position();
  expect(batchPosition).toBeGreaterThan(0);
  await expect(count).toHaveText('1 of 2 selected');
  await expect(targets).toHaveText([/Grid cell 3.*Synthetic.mp4/, /Grid cell 2/]);
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await expect(canvas).toHaveAccessibleDescription('Grid cell 3');
  await expect(undo).toBeDisabled();

  const more = selectionActions(page).getByRole('button', { name: 'More', exact: true });
  await more.press('Enter');
  await selectionActions(page).getByRole('button', { name: 'Batch Fill' }).press('Enter');
  await expect(album).toHaveValue('shoot');
  await expect.poll(position).toBe(batchPosition);
  await expect(count).toHaveText('0 of 2 selected');
  await clip.press('Space');
  await fill.press('Enter');
  await expect(picker).toBeHidden();
  await expect(canvas).toHaveAccessibleDescription('Grid cell 3 · Synthetic.mp4');
  await undo.click();
  await expect(canvas).toHaveAccessibleDescription('Grid cell 3');
  await expect(undo).toBeDisabled();

  await activeCell();
  await picker.getByRole('button', { name: 'Batch Fill' }).click();
  await expect(album).toHaveValue('shoot');
  await expect.poll(position).toBe(batchPosition);
  await clip.press('Space');
  await album.selectOption('');
  await search.fill('Photo 01');
  await photo.click();
  await search.clear();
  await expect(clip).toHaveAttribute('aria-pressed', 'true');
  await expect(photo).toHaveAttribute('aria-pressed', 'true');
  await expect(picker.getByRole('button', { name: 'Select Photo 04.png' })).toBeDisabled();
  await expect(count).toHaveText('2 of 2 selected');
  await expect(targets).toHaveText([/Grid cell 3.*Synthetic.mp4/, /Grid cell 2.*Photo 01.png/]);
  await fill.click();
  await expect(canvas).toHaveAccessibleDescription('Grid cell 3 · Synthetic.mp4');
  await undo.click();
  await expect(canvas).toHaveAccessibleDescription('Grid cell 3');
  await expect(undo).toBeDisabled();
  await redo.click();
  await expect(canvas).toHaveAccessibleDescription('Grid cell 3 · Synthetic.mp4');

  await selectCellAt(0.29, 0.76);
  await expect(canvas).toHaveAccessibleDescription('Grid cell 2 · Photo 01.png');
  await selectionActions(page).getByRole('button', { name: 'Adjust', exact: true }).click();
  const adjustment = page.getByRole('group', { name: 'Adjust media' });
  await adjustment.getByRole('slider', { name: 'Zoom' }).fill('2');
  await adjustment.getByRole('button', { name: 'Done', exact: true }).click();
  await selectCellAt(0.7, 0.64);
  await expect(canvas).toHaveAccessibleDescription('Grid cell 4 · Photo 02.png');
  await selectionActions(page).getByRole('button', { name: 'Adjust', exact: true }).click();
  await expect(adjustment.getByRole('slider', { name: 'Zoom' })).toHaveValue('1.75');
  await adjustment.getByRole('button', { name: 'Cancel', exact: true }).click();
  await selectCellAt(0.29, 0.3);
  await expect(picker.getByText('Grid cell 1', { exact: true })).toBeVisible();
  await picker.getByRole('button', { name: 'Close', exact: true }).click();

  await context.setOffline(false);
  await page.reload();
  await resume();
  await activeCell();
  await expect(canvas).toHaveAccessibleDescription('Grid cell 3 · Synthetic.mp4');
  await selectCellAt(0.29, 0.76);
  await expect(canvas).toHaveAccessibleDescription('Grid cell 2 · Photo 01.png');
  await selectionActions(page).getByRole('button', { name: 'Adjust', exact: true }).click();
  await expect(adjustment.getByRole('slider', { name: 'Zoom' })).toHaveValue('2');
  await adjustment.getByRole('button', { name: 'Cancel', exact: true }).click();
  await openReplacement(page);
  await picker.getByRole('button', { name: 'Use Photo 05.png', exact: true }).click();
  await expect(canvas).toHaveAccessibleDescription('Grid cell 2 · Photo 05.png');
  await selectionActions(page).getByRole('button', { name: 'Adjust', exact: true }).click();
  await expect(adjustment.getByRole('slider', { name: 'Zoom' })).toHaveValue('2');
  await adjustment.getByRole('button', { name: 'Cancel', exact: true }).click();
  await activeCell();
  await expect(canvas).toHaveAccessibleDescription('Grid cell 3 · Synthetic.mp4');
});

test('asset selectors share collections and save separate Decorative Frame placements', async ({ page }) => {
  await mockDesktop(page);
  await importAll(page);
  await page.evaluate(async () => {
    const { installCatalog } = await import('/src/asset-library/catalog.ts');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="blue" opacity=".3"/></svg>';
    const files = { './pilot/artwork/fixture.svg': async () => `data:image/svg+xml,${encodeURIComponent(svg)}` };
    const graphic = { collections: ['test-aesthetic'], tags: ['fixture'], colors: ['blue'], file: 'artwork/fixture.svg',
      thumbnail: 'artwork/fixture.svg', width: 200, height: 100 };
    installCatalog({ collections: [{ id: 'test-aesthetic', name: 'Test aesthetic' }], assets: [
      { ...graphic, id: 'blue-sticker', name: 'Blue sticker', type: 'sticker' },
      { ...graphic, id: 'retired-blue-sticker', name: 'Retired Blue sticker', type: 'sticker', hidden: true },
      { ...graphic, id: 'graphic-frame', name: 'Two windows', type: 'frame', mediaSlots: [
        { id: 'left', x: .03, y: .04, width: .42, height: .92, shape: 'rectangle' },
        { id: 'right', x: .53, y: .04, width: .42, height: .92, shape: 'ellipse' },
      ] },
      { ...graphic, id: 'pattern', name: 'Blue background', type: 'background', seamless: true },
    ] }, files);
  });
  await createCarousel(page, 'Blank 4:5', 'Asset study');
  await chooseEditorInsertion(page, 'Sticker');
  const stickers = page.getByRole('dialog', { name: 'Stickers' });
  await stickers.getByLabel('Collection').selectOption('test-aesthetic');
  await stickers.getByRole('searchbox', { name: 'Search assets' }).fill('fixture blue');
  await expect(stickers.getByRole('button', { name: 'Retired Blue sticker', exact: true })).toHaveCount(0);
  const sticker = stickers.getByRole('button', { name: 'Blue sticker', exact: true });
  await expect(sticker).toHaveText('');
  await expect.poll(() => sticker.locator('img').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  await stickers.getByRole('button', { name: 'Favorite Blue sticker' }).click();
  await sticker.click();

  await chooseEditorInsertion(page, 'Frame');
  const frames = page.getByRole('dialog', { name: 'Decorative Frames' });
  await frames.getByLabel('Collection').selectOption('test-aesthetic');
  await frames.getByRole('button', { name: 'Two windows', exact: true }).click();

  const properties = page.getByRole('complementary', { name: 'Properties' });
  const width = properties.getByRole('spinbutton', { name: 'Width' });
  const height = properties.getByRole('spinbutton', { name: 'Height' });
  await width.fill('1');
  await width.press('Tab');
  await expect(width).toHaveValue('24');
  await expect(height).toHaveValue('12');
  await height.fill('10000');
  await height.press('Tab');
  await expect(width).toHaveValue('720');
  await expect(height).toHaveValue('360');
  await height.fill('130');
  await height.press('Tab');
  await expect(width).toHaveValue('260');

  for (let i = 1; i <= 2; i++) {
    await properties.getByRole('button', { name: new RegExp(`Media slot ${i}`) }).click();
    await properties.getByRole('button', { name: 'Choose media', exact: true }).click();
    await page.getByRole('button', { name: `Use Photo 0${i}.png` }).click();
  }
  await properties.getByRole('button', { name: 'Adjust', exact: true }).click();
  await page.getByRole('slider', { name: 'Zoom' }).fill('1.6');
  await page.getByRole('group', { name: 'Adjust media', exact: true }).getByRole('button', { name: 'Done' }).click();

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await properties.getByRole('button', { name: 'Adjust', exact: true }).click();
  await expect(page.getByRole('slider', { name: 'Zoom' })).toHaveValue('1');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await page.getByRole('button', { name: 'Fill', exact: true }).click();
  await page.getByRole('button', { name: 'Choose background' }).click();
  await page.getByRole('dialog', { name: 'Backgrounds' }).getByRole('button', { name: 'Blue background', exact: true }).click();
  await page.getByLabel('Repeat seamless image').check();
  await expect.poll(() => page.evaluate(() => {
    const library = JSON.parse(localStorage.getItem('synthetic-library'));
    const { layers, background } = library.projects.at(-1).composition;
    const frame = layers.find(layer => layer.kind === 'decorative-frame');
    return [library.assetFavorites, background.imageId, background.repeat, frame.slots.left.photoId,
      frame.slots.right.photoId, frame.slots.right.crop.zoom];
  })).toEqual([['blue-sticker'], 'pattern', true, 'photo-1', 'photo-2', 1.6]);

  await page.getByLabel('Fill target').selectOption('slide');
  await page.getByRole('button', { name: 'Choose background' }).click();
  await page.getByRole('dialog', { name: 'Backgrounds' }).getByRole('button', { name: 'Blue background', exact: true }).click();
  await expect.poll(() => page.evaluate(() => {
    const { background, slides } = JSON.parse(localStorage.getItem('synthetic-library')).projects.at(-1).composition;
    return [background.imageId, slides[0].imageId];
  })).toEqual(['pattern', 'pattern']);

  await page.getByLabel('Project options').click();
  await page.getByRole('button', { name: 'Save as template' }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Two windows template');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Asset study', exact: true }) })
    .getByRole('button', { name: 'Duplicate', exact: true }).click();
  await page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Asset study Copy', exact: true }) })
    .getByRole('button', { name: 'Open', exact: true }).click();
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await page.getByRole('button', { name: 'Two windows', exact: false }).click();
  await propertiesToggle(page).click();
  await expect(page.getByRole('button', { name: 'Media slot 1 Photo 01.png' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Media slot 2 Photo 02.png' })).toBeVisible();

  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await createCarousel(page, /Two windows template.*2 photo slots/, 'Empty windows');
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await page.getByRole('button', { name: 'Two windows', exact: false }).click();
  await propertiesToggle(page).click();
  await expect(page.getByRole('button', { name: 'Media slot 1 Empty' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Media slot 2 Empty' })).toBeVisible();
});

test('a Decorative Frame crossing a cut exports its photo and video slots as separate slide formats', async ({ page, context }) => {
  await mockDesktop(page, false);
  await page.evaluate(() => {
    const media = (slot, photoId) => ({ kind: 'frame', id: `pair:${slot}`, photoId, crop: { x: .5, y: .5, zoom: 1 } });
    const placed = { kind: 'decorative-frame', id: 'pair', assetId: 'fixture-frame', x: 260, y: 120, w: 200, h: 180,
      slots: { left: media('left', 'photo-1'), right: media('right', 'clip') } };
    const composition = { template: 'blank-portrait', ratio: '4:5', count: 2,
      background: { color: '#efebe1' }, layers: [placed], slides: {} };
    localStorage.setItem('synthetic-library', JSON.stringify({
      version: 1, photos: [window.testDesktop.photos[0], { id: 'clip', name: 'Synthetic.mp4', path: '/shoot/Synthetic.mp4', modified: 1234 }],
      favorites: [], albums: [], zoom: 160, active: 'crossing',
      projects: [{ id: 'crossing', name: 'Crossing', updated: 1, selected: [], composition }],
    }));
  });
  // Load the saved project with the fixture catalog registered in the new app document.
  await page.reload();
  await createSyntheticClip(page);
  await page.evaluate(async () => {
    const { installCatalog } = await import('/src/asset-library/catalog.ts');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="180"><rect y="0" width="200" height="18" fill="#fff" opacity=".42"/></svg>';
    installCatalog({ collections: [], assets: [
      { id: 'fixture-frame', name: 'Video pair', type: 'frame', file: 'artwork/pair.svg', mediaSlots: [
        { id: 'left', x: .02, y: .03, width: .45, height: .9, shape: 'rectangle' },
        { id: 'right', x: .55, y: .03, width: .43, height: .9, shape: 'ellipse' },
      ] },
    ] }, { './pilot/artwork/pair.svg': async () => `data:image/svg+xml,${encodeURIComponent(svg)}` });
  });
  await page.getByRole('button', { name: 'Resume Crossing' }).click();
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Exported 2 slides to /chosen-folder');
  expect(await page.evaluate(() => window.testDesktop.exports.map(output => output.filename))).toEqual(['01.jpg', '02.mp4']);

  await page.evaluate(() => { window.testDesktop.missing = ['clip']; });
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Exported 2 slides to /chosen-folder');
  await expect.poll(() => page.evaluate(() => window.testDesktop.exports.map(output => output.filename))).toEqual(['01.jpg', '02.jpg']);
});

test('deletes one project or a selection and removes deleted projects from Home after reopening', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page);
  await importAll(page);
  await createCarousel(page, 'Blank 4:5', 'First carousel');
  await createCarouselFromProjects('Second carousel');
  await createCarouselFromProjects('Third carousel');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();

  const select = page.getByRole('button', { name: 'Select', exact: true });
  await select.click();
  await page.getByRole('button', { name: 'Select First carousel', exact: true }).click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(select).toBeFocused();
  await expect(select).toBeInViewport();

  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Delete Second carousel', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Delete project', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Deleted 1 project.');

  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Delete selected' })).toBeDisabled();
  await page.getByRole('button', { name: 'Select all', exact: true }).click();
  await expect(page.getByText('2 projects selected')).toBeVisible();
  await page.getByRole('button', { name: 'Delete selected' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Delete selected' })).toBeFocused();
  await expect(page.getByText('2 projects selected')).toBeVisible();
  await page.getByRole('button', { name: 'Delete selected' }).click();
  await dialog.getByRole('button', { name: 'Delete projects', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Deleted 2 projects.');
  await expect(page.getByRole('heading', { name: 'No saved carousels' })).toBeVisible();

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')));
  expect(saved.active).toBeUndefined();
  expect(saved.photos).toHaveLength(3);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Finished examples' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Resume / })).toHaveCount(0);

  async function createCarouselFromProjects(name) {
    await page.getByRole('button', { name: 'Projects', exact: true }).click();
    await createCarousel(page, 'Blank 4:5', name);
  }
});

test('deletes single and filtered photo selections from the Library, albums, favorites, and stored placements', async ({ page }) => {
  await mockDesktop(page);
  await importAll(page);
  await page.evaluate(() => {
    const library = JSON.parse(localStorage.getItem('synthetic-library'));
    const [one, two, three] = library.photos;
    const frame = (id, photoId) => ({ id, photoId, kind: 'frame', x: 5, y: 6, w: 70, h: 80, crop: { x: 0.2, y: 0.4, zoom: 1.5 } });
    const composition = { template: 'blank', ratio: '4:5', count: 1, background: { color: '#fff' }, slides: {},
      layers: [frame('first', one.id), frame('second', two.id), frame('third', three.id)] };
    library.projects.push({ id: 'carousel', name: 'Contact sheet', updated: 1, selected: [one.id, two.id, three.id],
      composition, previous: structuredClone(composition) });
    library.favorites = [one.id, two.id];
    library.albums = [{ id: 'album', name: 'Shortlist', photos: [one.id, two.id, three.id] }];
    localStorage.setItem('synthetic-library', JSON.stringify(library));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Delete Photo 03.png', exact: true }).click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Preview Photo 03.png' })).toBeVisible();

  await page.getByRole('button', { name: 'Favorites', exact: true }).click();
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('button', { name: 'Select Photo 01.png' }).press('Space');
  await expect(page.getByRole('button', { name: 'Select Photo 01.png' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Select all', exact: true }).click();
  await expect(page.getByText('2 photos selected')).toBeVisible();
  await page.getByRole('button', { name: 'Delete selected' }).click();
  await expect(dialog).toHaveAccessibleDescription(/Original files stay on disk/);
  await dialog.getByRole('button', { name: 'Delete from Library' }).click();
  await expect(page.getByRole('status')).toHaveText('Deleted 2 photos.');

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')));
  expect(saved.photos.map(photo => photo.id)).toEqual(['photo-3']);
  expect(saved.favorites).toEqual([]);
  expect(saved.albums[0].photos).toEqual(['photo-3']);
  expect(saved.projects[0].selected).toEqual(['photo-3']);
  for (const composition of [saved.projects[0].composition, saved.projects[0].previous]) {
    expect(composition.layers.map(frame => frame.photoId)).toEqual([undefined, undefined, 'photo-3']);
    expect(composition.layers[0]).toMatchObject({ id: 'first', x: 5, y: 6, w: 70, h: 80, crop: { x: 0.2, y: 0.4, zoom: 1.5 } });
  }

  await page.getByRole('button', { name: 'All photos', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Preview Photo/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'Delete Photo 03.png', exact: true }).click();
  await dialog.getByRole('button', { name: 'Delete from Library' }).click();
  await expect(page.getByRole('status')).toHaveText('Deleted 1 photo.');
  await expect(page.getByRole('heading', { name: 'Bring in a shoot' })).toBeVisible();
});

test('finishes an incoming photo review and extends an existing album and Shortlist', async ({ page }) => {
  await mockDesktop(page);
  await page.evaluate(() => { window.testDesktop.imported = window.testDesktop.photos.slice(1, 2); });
  await importAll(page);
  await page.getByRole('button', { name: 'New album', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('November');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.evaluate(() => { window.testDesktop.imported = window.testDesktop.photos.slice(0, 1); });
  await importAll(page);
  const reviewAlbum = page.getByRole('button', { name: 'Review album' });
  await reviewAlbum.click();
  await page.keyboard.press('s');
  await page.keyboard.press('Escape');

  await page.evaluate(() => {
    const { photos } = window.testDesktop;
    window.testDesktop.imported = [{ ...photos[1], id: 'rescanned-photo-2' }, photos[2]];
  });
  await page.getByRole('button', { name: 'Import folder' }).click();
  const importReview = page.getByRole('dialog', { name: 'Review import' });
  await importReview.getByRole('button', { name: 'Review photos', exact: true }).click();
  const review = page.getByRole('dialog', { name: 'Review photos for November' });
  await expect(review.getByRole('img', { name: 'Photo 02.png' })).toBeVisible();
  await page.keyboard.press('s');
  await expect(review.getByRole('img', { name: 'Photo 03.png' })).toBeVisible();
  await review.getByRole('button', { name: 'Finish import' }).click();

  const preview = (name) => page.getByRole('button', { name: `Preview ${name}`, exact: true });
  await expect(preview('Photo 01.png')).toBeVisible();
  await expect(preview('Photo 02.png')).toBeVisible();
  await expect(preview('Photo 03.png')).toHaveCount(0);
  await page.getByRole('button', { name: 'All photos', exact: true }).click();
  await expect(preview('Photo 02.png')).toHaveCount(1);
  await expect(preview('Photo 03.png')).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await page.getByRole('button', { name: 'November', exact: true }).click();
  await reviewAlbum.click();
  const albumReview = page.getByRole('dialog', { name: 'Review November' });
  await expect(albumReview.getByText('2 in Shortlist', { exact: true })).toBeVisible();
  await expect(albumReview.getByRole('button', { name: 'Remove from Shortlist' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(albumReview.getByRole('img', { name: 'Photo 02.png' })).toBeVisible();
  await expect(albumReview.getByRole('button', { name: 'Remove from Shortlist' })).toBeVisible();
});

test('imports every incoming photo and keeps choices made in the stack preview and comparison', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page);
  await page.evaluate(() => {
    const state = window.testDesktop;
    state.imported = state.photos.slice(0, 4);
    state.analyzeStacks = (photos) => [photos.slice(0, 3).map(({ id }) => id)];
  });
  await page.getByRole('button', { name: 'Import folder' }).click();
  const importReview = page.getByRole('dialog', { name: 'Review import' });
  await importReview.getByRole('combobox', { name: 'Destination' }).selectOption({ label: 'New album' });
  await importReview.getByRole('textbox', { name: 'Album name' }).fill('November');
  await importReview.getByRole('button', { name: 'Review photos' }).click();

  const review = page.getByRole('dialog', { name: 'Review photos for November' });
  const open = review.getByRole('button', { name: 'Compare frames', exact: true });
  const back = review.getByRole('button', { name: 'Back to review', exact: true });
  await open.click();
  await expect(review.getByText('0 in Shortlist', { exact: true })).toBeVisible();
  await back.click();
  await expect(review.getByText('0 in Shortlist', { exact: true })).toBeVisible();
  const stack = review.getByRole('group', { name: 'Preview stack frames' });
  const first = stack.getByRole('button', { name: 'Photo 01.png', exact: true });
  const third = stack.getByRole('button', { name: 'Photo 03.png', exact: true });
  await first.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(third).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(review.getByRole('img', { name: 'Photo 03.png' })).toBeVisible();
  await page.keyboard.press('t');
  await expect(review.getByText('1 of 3 shortlisted')).toBeVisible();
  await expect(third).toHaveAccessibleDescription('In Shortlist');
  await first.click();
  await open.click();

  const strip = review.getByRole('group', { name: 'Stack frames' });
  const reference = review.getByRole('group', { name: 'Reference frame', exact: true });
  const alternative = review.getByRole('group', { name: 'Comparison frame', exact: true });
  await expect(reference.getByRole('img', { name: 'Photo 01.png' })).toBeVisible();
  const stripImages = strip.locator('img');
  await expect(stripImages).toHaveCount(3);
  for (const thumbnail of await stripImages.all()) await expect(thumbnail).toBeInViewport({ ratio: 1 });
  await expect(review.getByText('Replace B · Comparison')).toBeVisible();
  await alternative.getByRole('button', { name: 'Add Photo 02.png to Shortlist' }).click();
  await expect(review.getByText('2 in Shortlist', { exact: true })).toBeVisible();
  await alternative.getByRole('button', { name: 'Remove Photo 02.png from Shortlist' }).click();
  await expect(review.getByText('1 in Shortlist', { exact: true })).toBeVisible();
  await strip.getByRole('button', { name: 'Photo 03.png', exact: true }).click();
  await expect(alternative.getByRole('button', { name: 'Remove Photo 03.png from Shortlist' })).toHaveAttribute('aria-pressed', 'true');
  await reference.getByRole('button', { name: 'Add Photo 01.png to Shortlist' }).click();
  await expect(review.getByText('2 in Shortlist', { exact: true })).toBeVisible();
  await back.click();
  await page.keyboard.press('ArrowRight');
  await expect(review.getByRole('img', { name: 'Photo 04.png' })).toBeVisible();
  await expect(review.getByText('2 in Shortlist', { exact: true })).toBeVisible();
  const finish = review.getByRole('button', { name: 'Finish import' });
  await expect(finish).toBeInViewport({ ratio: 1 });
  await finish.click();

  const tiles = page.getByRole('button', { name: /^Preview Photo/ });
  await expect(tiles).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Preview Photo 01.png' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Preview Photo 03.png' })).toBeVisible();
  await page.getByRole('button', { name: 'All photos', exact: true }).click();
  await expect(tiles).toHaveCount(4);
  await page.getByRole('button', { name: 'November', exact: true }).click();
  await page.getByRole('button', { name: 'Review album' }).click();
  const albumReview = page.getByRole('dialog', { name: 'Review November' });
  await expect(albumReview.getByText('2 in Shortlist', { exact: true })).toBeVisible();
  await albumReview.getByRole('button', { name: 'Compare frames' }).click();
  await expect(albumReview.getByRole('button', { name: 'Remove Photo 01.png from Shortlist' })).toBeVisible();
  await expect(albumReview.getByRole('button', { name: 'Remove Photo 03.png from Shortlist' })).toBeVisible();
});

test('finishes a mixed import with zero shortlisted photos and keeps its selected video in the album', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 600 });
  await mockDesktop(page);
  await page.evaluate(() => {
    const { photos } = window.testDesktop;
    window.testDesktop.imported = [...photos.slice(0, 2), {
      id: 'clip', name: 'Synthetic.mp4', path: '/shoot/Synthetic.mp4', modified: 950,
    }];
  });
  await page.getByRole('button', { name: 'Import folder' }).click();
  const importReview = page.getByRole('dialog', { name: 'Review import' });
  const startReview = importReview.getByRole('button', { name: 'Review photos', exact: true });
  await expect(startReview).toBeHidden();
  await importReview.getByRole('combobox', { name: 'Destination' }).selectOption({ label: 'New album' });
  await expect(startReview).toBeDisabled();
  await importReview.getByRole('textbox', { name: 'Album name' }).fill('November');
  await importReview.getByRole('checkbox', { name: 'Synthetic.mp4' }).check();
  await expect(startReview).toBeHidden();
  await importReview.getByRole('checkbox', { name: 'Photo 02.png' }).check();
  await startReview.click();

  const review = page.getByRole('dialog', { name: 'Review photos for November' });
  await expect(review.getByRole('img', { name: 'Photo 02.png' })).toBeVisible();
  await expect(review.getByText('1 of 1', { exact: true })).toBeVisible();
  const finish = review.getByRole('button', { name: 'Finish import' });
  await expect(finish).toBeInViewport({ ratio: 1 });
  await finish.click();

  await expect(page.getByRole('heading', { name: 'November', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Preview Synthetic.mp4' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Preview Photo/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'All photos', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Preview Photo 02.png' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Preview Photo 01.png' })).toHaveCount(0);
});

test('discards staged import Shortlist choices on Cancel and Escape', async ({ page }) => {
  await mockDesktop(page);
  await page.getByRole('button', { name: 'New album', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('November');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.evaluate(() => { window.testDesktop.imported = window.testDesktop.photos.slice(0, 1); });
  await importAll(page);
  const reviewAlbum = page.getByRole('button', { name: 'Review album' });
  await reviewAlbum.click();
  await page.keyboard.press('s');
  await page.keyboard.press('Escape');

  const importFolder = page.getByRole('button', { name: 'Import folder' });
  await page.evaluate(() => { window.testDesktop.imported = window.testDesktop.photos.slice(1, 3); });
  const importReview = page.getByRole('dialog', { name: 'Review import' });
  const review = page.getByRole('dialog', { name: 'Review photos for November' });
  for (const cancel of [() => review.getByRole('button', { name: 'Cancel' }).click(), () => page.keyboard.press('Escape')]) {
    await importFolder.click();
    await importReview.getByRole('button', { name: 'Review photos', exact: true }).click();
    await expect(review.getByText('0 in Shortlist', { exact: true })).toBeVisible();
    await page.keyboard.press('s');
    await expect(review.getByText('1 in Shortlist', { exact: true })).toBeVisible();
    await cancel();
    await expect(importFolder).toBeFocused();
    await expect(page.getByRole('button', { name: /^Preview Photo/ })).toHaveCount(1);
  }

  await page.reload();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Preview Photo/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'November', exact: true }).click();
  await reviewAlbum.click();
  const albumReview = page.getByRole('dialog', { name: 'Review November' });
  await expect(albumReview.getByRole('img', { name: 'Photo 01.png' })).toBeVisible();
  await expect(albumReview.getByText('1 in Shortlist', { exact: true })).toBeVisible();
});

test('Story still rendering releases an opened clip on read failure and uses its opening frame on retry', async ({ page }) => {
  await mockDesktop(page, false);
  await createSyntheticClip(page);
  const result = await page.evaluate(async () => {
    const { slideProduction } = await import('/src/slide-production.ts');
    const clip = window.testDesktop.imported[0];
    const broken = window.testDesktop.photos[0];
    const frame = { kind: 'frame', x: 0, y: 0, w: 360, h: 640, crop: { x: 0.5, y: 0.5, zoom: 1 } };
    const composition = {
      ratio: '9:16', count: 1, background: { color: '#101010' }, slides: [],
      layers: [{ ...frame, id: 'video', photoId: clip.id }, { ...frame, id: 'broken', photoId: broken.id }],
    };
    const missing = new Set();
    const api = window.__TAURI_INTERNALS__;
    const invoke = api.invoke;
    const revoke = URL.revokeObjectURL;
    let releaseCount = 0;
    URL.revokeObjectURL = url => { releaseCount++; revoke.call(URL, url); };
    api.invoke = (command, payload) => command === 'photo_image' ? Promise.reject(new Error('Synthetic read failure')) : invoke(command, payload);
    try {
      const production = slideProduction(composition, {
        photos: new Map([[clip.id, clip], [broken.id, broken]]), missing, refreshMissing: async () => {},
      });
      const dimensions = { width: 180, height: 320 };
      const failure = await production.previewStill(0, dimensions).catch(error => error.message);
      const releasedOnFailure = releaseCount;
      missing.add(broken.id);
      const recovered = await production.previewStill(0, dimensions);
      const pixel = [...recovered.getContext('2d').getImageData(90, 160, 1, 1).data];
      return { failure, releasedOnFailure, releasedTotal: releaseCount, pixel };
    } finally {
      URL.revokeObjectURL = revoke;
      api.invoke = invoke;
    }
  });
  expect(result.failure).toContain('Synthetic read failure');
  expect(result.releasedOnFailure).toBe(1);
  expect(result.releasedTotal).toBe(2);
  expect(result.pixel[0]).toBeGreaterThan(result.pixel[2] + 50);
});

test('a 9:16 composition previews and exports matching Story pans', async ({ page }) => {
  await mockDesktop(page, false);
  await createCarousel(page, 'Blank 4:5', 'Story sequence');
  const options = page.getByRole('button', { name: 'Export options', exact: true });
  await expect(options).toBeHidden();
  await page.locator('.project-format').click();
  const format = page.locator('#format-panel');
  await format.getByText('9:16', { exact: true }).click();
  await format.getByRole('button', { name: 'Apply format' }).click();
  await page.getByRole('button', { name: 'Add slide' }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('synthetic-library')).projects[0].composition.count)).toBe(2);
  await page.evaluate(() => {
    const library = JSON.parse(localStorage.getItem('synthetic-library'));
    library.projects[0].composition.slides = [{ color: '#b84854' }, { color: '#348dad' }];
    localStorage.setItem('synthetic-library', JSON.stringify(library));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Resume Story sequence' }).click();
  await options.click();
  await options.press('Escape');
  await expect(options).toHaveAttribute('aria-expanded', 'false');
  await expect(options).toBeFocused();
  await options.click();
  await page.getByRole('button', { name: 'Export for Stories' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export for Stories' });
  const chooser = dialog.getByRole('button', { name: 'Choose folder…' });
  await expect(chooser).toBeEnabled();
  await expect(dialog).toContainText('2 MP4s · 1080 × 1920 · 4 s each');
  const centerPixel = () => dialog.locator('canvas').evaluate(canvas =>
    [...canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data].slice(0, 3));
  expect(await centerPixel()).toEqual([184, 72, 84]);
  await dialog.getByRole('button', { name: 'Next story' }).click();
  await expect(dialog).toContainText('2 / 2');
  await expect.poll(centerPixel).toEqual([52, 141, 173]);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(centerPixel).toEqual([184, 72, 84]);
  await dialog.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(dialog).toContainText('2 / 2', { timeout: 6_000 });
  await dialog.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.setViewportSize({ width: 760, height: 600 });
  await expect(chooser).toBeInViewport();

  await page.evaluate(() => { window.testDesktop.cancelFileDialog = true; });
  await chooser.click();
  await expect(chooser).toBeEnabled();
  await expect(dialog).toBeVisible();
  await page.evaluate(() => { window.testDesktop.cancelFileDialog = false; });
  await chooser.click();
  await expect(page.getByRole('status')).toHaveText('Exported 2 stories to /chosen-folder', { timeout: 12_000 });
  await expect(options).toBeFocused();

  const clips = await page.evaluate(async () => {
    const sample = video => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const context = canvas.getContext('2d');
      context.drawImage(video, video.videoWidth / 2, video.videoHeight / 2, 1, 1, 0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    return Promise.all(window.testDesktop.exports.map(async ({ filename, bytes }) => {
      const video = document.createElement('video');
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'video/mp4' }));
      try {
        await new Promise((resolve, reject) => { video.onloadeddata = resolve; video.onerror = reject; video.src = url; });
        const start = sample(video);
        await new Promise(resolve => { video.onseeked = resolve; video.currentTime = 2; });
        return { filename, size: [video.videoWidth, video.videoHeight], duration: video.duration,
          audio: video.audioTracks.length, start, end: sample(video) };
      } finally {
        URL.revokeObjectURL(url);
      }
    }));
  });
  expect(clips.map(clip => clip.filename)).toEqual(['01.mp4', '02.mp4']);
  for (const clip of clips) {
    expect(clip.size).toEqual([1080, 1920]);
    expect(clip.audio).toBe(0);
    expect(clip.duration).toBeGreaterThan(3.8);
    expect(clip.duration).toBeLessThan(4.3);
  }
  expect(clips[0].end.every((channel, index) => Math.abs(channel - clips[1].start[index]) <= 5)).toBe(true);
  expect(clips[1].end[2] - clips[1].start[2]).toBeGreaterThan(70);
});
