import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { newProject, templates, applyTemplate, restoreComposition, slideSize, emptyLibrary, importTransfer, setSlideCount, assignPhoto, readTransfer, makeTransfer, saveTemplate, editGeometry, mediaIntersectsSlide } from '../src/project.ts';
import { installCatalog } from '../src/asset-library/catalog.ts';

test('a new Portrait project has four 1080 × 1350 slides and starts with four empty slots', () => {
  const project = newProject(templates[0]);
  assert.equal(project.composition.count, 4);
  assert.deepEqual(slideSize(project.composition), { width: 1080, height: 1350 });
  assert.equal(project.composition.layers.filter((layer) => layer.kind === 'frame' && !layer.photoId).length, 4);
});

test('layouts preserve selection and can restore the original crop and placement', () => {
  const project = newProject(templates[0]);
  project.selected = ['photo-a', 'photo-b'];
  assert.equal(project.composition.layers[0].kind, 'frame');
  assignPhoto(project.composition.layers[0], 'photo-a');
  project.composition.layers[0].crop = { x: 0.7, y: 0.25, zoom: 1.8 };
  const original = structuredClone(project.composition);
  applyTemplate(project, templates[1]);
  assert.deepEqual(project.selected, ['photo-a', 'photo-b']);
  assert.ok(project.composition.layers.every((layer) => !layer.photoId));
  restoreComposition(project);
  assert.deepEqual(project.composition, original);
});

test('the catalog has the documented ratios, slide counts, and empty photo slots', () => {
  assert.deepEqual(templates.map(({ name, ratio, count, layers }) =>
    [name, ratio, count, layers.filter((layer) => layer.kind === 'frame').length]), [
    ['Portrait', '4:5', 4, 4],
    ['Magazine', '4:5', 5, 6],
    ['Diptychs', '1:1', 4, 8],
    ['Travel Journal', '4:5', 6, 8],
    ['Contact Sheet', '4:5', 5, 10],
    ['Paper Album', '4:5', 5, 9],
    ['Wide to Detail', '4:5', 5, 7],
    ['Photo Dump', '4:5', 7, 14],
    ['Monthly', '4:5', 8, 20],
    ['Torn Postcards', '4:5', 4, 6],
    ['Travel Collage', '4:5', 14, 19],
    ['Single Portrait', '4:5', 1, 1],
    ['Diagonal Portraits', '4:5', 1, 2],
    ['Side-by-Side Portraits', '4:5', 1, 2],
    ['Stacked Landscapes', '4:5', 1, 2],
    ['Single Landscape', '4:5', 1, 1],
    ['Single Square', '4:5', 1, 1],
    ['Bordered Portrait', '4:5', 1, 1],
    ['Bordered Stacked Landscapes', '4:5', 1, 2],
    ['Bordered Landscape', '4:5', 1, 1],
    ['Bordered Square', '4:5', 1, 1],
    ['Inset Snapshot', '4:5', 1, 1],
    ['Stacked Film Windows', '4:5', 1, 2],
  ]);
  assert.ok(templates.every(({ layers }) => layers.every(layer => !layer.photoId)));
  const monthly = templates.find(({ id }) => id === 'monthly');
  assert.equal(monthly.layers.filter((layer) => layer.kind === 'text').length, 5);
  assert.deepEqual(slideSize(newProject(templates[2]).composition), { width: 1080, height: 1080 });
});

test('removing a last slide retains prior geometry and adding it back leaves it blank', () => {
  const { composition } = newProject(templates[0]);
  composition.layers[0].x = 280;
  setSlideCount(composition, 1);
  assert.equal(composition.layers.length, 1);
  assert.equal(composition.layers[0].w, 290);
  assert.equal(composition.layers[0].visibleWidth, 80);
  setSlideCount(composition, 2);
  assert.equal(composition.layers[0].visibleWidth, 80);
  assert.equal(composition.count, 2);
});

test('a portable project keeps current and previous photo references', () => {
  const project = newProject(templates[0]);
  const photo = { id: 'photo-a', path: '/shoot/a.jpg', name: 'a.jpg', modified: 2 };
  assignPhoto(project.composition.layers[0], photo.id);
  applyTemplate(project, templates[1]);
  const file = makeTransfer(project, [photo, { ...photo, id: 'other' }]);
  assert.deepEqual(readTransfer(JSON.parse(JSON.stringify(file))), { version: 1, project, photos: [photo] });
  assert.throws(() => readTransfer({ ...file, project: { ...project, composition: { ...project.composition, count: -1 } } }));
});

test('transferring a project uses existing path references and keeps its crop', () => {
  const project = newProject(templates[0]);
  const photo = { id: 'source-photo', path: '/shoot/a.jpg', name: 'a.jpg', modified: 2 };
  assignPhoto(project.composition.layers[0], photo.id);
  project.composition.layers[0].crop.zoom = 2.1;
  project.selected = [photo.id];
  const library = emptyLibrary();
  library.photos.push({ ...photo, id: 'local-photo' });
  const imported = importTransfer(library, JSON.parse(JSON.stringify(makeTransfer(project, [photo]))));
  assert.equal(library.photos.length, 1);
  assert.deepEqual(imported.selected, ['local-photo']);
  assert.equal(imported.composition.layers[0].photoId, 'local-photo');
  assert.equal(imported.composition.layers[0].crop.zoom, 2.1);
  assert.notEqual(project.id, imported.id);
});

test('grid layouts retain placed media when cells are temporarily hidden', async () => {
  const { gridFrames } = await import('../src/project.ts');
  const grid = { id: 'grid', kind: 'grid', x: 0, y: 0, w: 300, h: 300, layout: 'two-by-two', gap: 6, dividers: {}, cells: [] };
  assignPhoto(gridFrames(grid)[3], 'photo-four');
  grid.layout = 'two-columns';
  assert.equal(gridFrames(grid).length, 2);
  grid.layout = 'two-by-two';
  assert.equal(gridFrames(grid)[3].photoId, 'photo-four');
});

test('custom templates preserve styling and clear media even in hidden grid cells', async () => {
  const { gridFrames, saveTemplate } = await import('../src/project.ts');
  const original = newProject(templates[5]);
  const grid = { id: 'grid', kind: 'grid', x: 310, y: 20, w: 300, h: 300, layout: 'two-by-two', gap: 6, dividers: {}, cells: [] };
  assignPhoto(gridFrames(grid)[3], 'clip');
  grid.layout = 'two-columns';
  original.composition.layers.push(grid);
  original.composition.slides[1] = { color: '#eeeeee' };
  const copy = newProject(saveTemplate(original.composition, 'Saved'));
  const copiedGrid = copy.composition.layers.at(-1);
  assert.equal(copiedGrid.x, 310);
  assert.equal(copiedGrid.gap, 6);
  assert.equal(copiedGrid.cells[3].photoId, undefined);
  assert.equal(grid.cells[3].photoId, 'clip');
  assert.equal(copy.composition.slides[1].color, '#eeeeee');
});

test('removing the final slide clips grids and preserves hidden cell placements', async () => {
  const { gridFrames } = await import('../src/project.ts');
  const { composition } = newProject(templates[0]);
  composition.count = 2;
  const grid = { id: 'grid', kind: 'grid', x: 310, y: 20, w: 140, h: 200, layout: 'two-columns', gap: 0, dividers: {}, cells: [] };
  assignPhoto(gridFrames(grid)[1], 'missing');
  composition.layers = [grid];
  setSlideCount(composition, 1);
  assert.deepEqual(gridFrames(grid).map((frame) => frame.photoId), [undefined]);
  assert.equal(grid.cells[1].photoId, 'missing');
  setSlideCount(composition, 2);
  assert.equal(gridFrames(grid).length, 1);
});

test('decorative frame media survives transfer and is cleared from reusable templates', () => {
  const project = newProject(templates[0]);
  const photo = { id: 'decorative-photo', path: '/fixture.jpg', name: 'fixture.jpg', modified: 0 };
  const slot = { id: 'graphic:window', kind: 'frame', x: 20, y: 20, w: 90, h: 90,
    photoId: photo.id, crop: { x: 0.2, y: 0.5, zoom: 1.4 } };
  project.composition.layers.push({
    id: 'graphic', kind: 'decorative-frame', assetId: 'retired-frame-v1',
    x: 10, y: 10, w: 120, h: 120, slots: { window: slot },
  });
  const transferred = readTransfer(structuredClone(makeTransfer(project, [photo])));
  assert.deepEqual(transferred.photos, [photo]);
  const restored = transferred.project.composition.layers.at(-1);
  assert.equal(restored.assetId, 'retired-frame-v1');
  assert.deepEqual(restored.slots.window, slot);
  const reusable = saveTemplate(project.composition, 'Reusable frame').layers.at(-1);
  assert.equal(reusable.assetId, 'retired-frame-v1');
  assert.equal(reusable.slots.window.photoId, undefined);
  assert.deepEqual(reusable.slots.window.crop, { x: 0.5, y: 0.5, zoom: 1 });
  assert.equal(slot.photoId, photo.id);
});

test('catalog layer resizing uses the original ratio for inspector edits and two-axis drags', (t) => {
  installCatalog({ collections: [], assets: [{ id: 'wide', width: 600, height: 200 }] }, {});
  t.after(() => installCatalog({ collections: [], assets: [] }, {}));
  const composition = { ratio: '1:1', count: 1, pageHeight: 100 };
  for (const kind of ['decorative-frame', 'catalog-sticker']) {
    const layer = { id: kind, kind, assetId: 'wide', x: 0, y: 0, w: 80, h: 80, visibleWidth: 60 };
    editGeometry(composition, layer, { w: 1 });
    assert.ok(Math.abs(layer.w - 36) < 1e-9);
    assert.ok(Math.abs(layer.h - 12) < 1e-9);
    assert.equal(layer.visibleWidth, undefined);
    editGeometry(composition, layer, { h: 1000 });
    assert.ok(Math.abs(layer.w - 200) < 1e-9);
    assert.ok(Math.abs(layer.h - 200 / 3) < 1e-9);
    editGeometry(composition, layer, { w: 90, h: 105 });
    assert.ok(Math.abs(layer.w - 112.5) < 1e-9);
    assert.ok(Math.abs(layer.h - 37.5) < 1e-9);
  }
});

test('decorative slot slide membership follows the parent rotation and clipping', () => {
  const slot = { id: 'rotated:video', kind: 'frame', x: 79, y: 10, w: 8, h: 10 };
  const parent = { id: 'rotated', kind: 'decorative-frame', x: 75, y: 0, w: 40, h: 100, slots: { video: slot } };
  const composition = { layers: [parent] };
  assert.equal(mediaIntersectsSlide(composition, slot, 0, 100), true);
  assert.equal(mediaIntersectsSlide(composition, slot, 1, 100), false);
  parent.rotation = Math.PI / 2;
  assert.equal(mediaIntersectsSlide(composition, slot, 0, 100), false);
  assert.equal(mediaIntersectsSlide(composition, slot, 1, 100), true);
  parent.visibleWidth = 3;
  assert.equal(mediaIntersectsSlide(composition, slot, 1, 100), false);
});
