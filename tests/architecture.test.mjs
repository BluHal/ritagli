import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { compositionGesture } from '../src/composition-gesture.ts';
import { commitPhotoImport } from '../src/photo-import.ts';
import { photoReviewSession } from '../src/photo-review-session.ts';
import { batchFillPlan, reconcileBatchSelection, sameBatchDestinations } from '../src/placement-browsing.ts';
import { defaultCrop, emptyLibrary, newProject, templates } from '../src/project.ts';

const photo = (id, path = id + '.png') => ({ id, path: '/synthetic/' + path, name: path, modified: 1 });

test('reviewed import resolves Original IDs before updating Album and Placement', () => {
  const library = emptyLibrary();
  const original = photo('original', 'same.png');
  library.photos.push(original);
  const album = { id: 'album', name: 'Shoot', photos: [original.id], shortlist: [] };
  library.albums.push(album);
  const collision = photo('original', 'different.png');
  const clip = photo('clip', 'clip.mp4');
  const skipped = photo('skipped');

  const result = commitPhotoImport(library, [photo('candidate', 'same.png'), collision, clip, skipped],
    { album }, new Set(['candidate', collision.id]));

  const added = library.photos.find(entry => entry.path === collision.path);
  assert.notEqual(added.id, original.id);
  assert.deepEqual(album.shortlist, [original.id, added.id]);
  assert.deepEqual(album.photos, [original.id, added.id, clip.id]);
  assert.deepEqual(result.placementEntries, [original, added, clip]);
  assert.equal(result.reused, 1);
  assert.equal(result.memberships, 2);
  assert.equal(library.photos.length, 4);
});

test('late Photo Stack results discard malformed groups and retain review progress', () => {
  const session = photoReviewSession({ photos: ['a', 'b', 'c', 'd'].map(id => photo(id)), shortlisted: [], newPhotoIds: ['a'] });
  assert.deepEqual(session.act('choose'), { currentPhotoId: 'b', shortlisted: ['a'], reviewedPhotoIds: ['a'] });
  session.regroup([null, ['d', 'd'], ['a', 'missing'], ['a', 'b'], ['b', 'c']]);
  assert.deepEqual(session.state.frames.map(({ id }) => id), ['a', 'b']);
  assert.equal(session.state.photo.id, 'b');
  assert.equal(session.state.newCount, 0);
  assert.equal(session.state.total, 3);
  assert.deepEqual(session.inspect(1, true).shortlisted, ['a', 'b']);
});

test('Batch Fill detects changed destinations and keeps the order of remaining Originals', () => {
  const { composition } = newProject(templates[0]);
  const cells = ['a', 'b', 'c', 'd'].map(id => ({ id, kind: 'frame', x: 0, y: 0, w: 1, h: 1, crop: defaultCrop() }));
  const grid = { id: 'grid', kind: 'grid', x: 0, y: 0, w: 320, h: 320, layout: 'offset-vertical', gap: 0, dividers: {}, cells };
  composition.layers = [grid];
  const initial = batchFillPlan(composition, cells[0]);
  assert.equal(sameBatchDestinations(initial, batchFillPlan(composition, cells[0])), true);
  initial.targets[1].frame.photoId = 'occupied';
  const updated = batchFillPlan(composition, cells[0]);
  assert.equal(sameBatchDestinations(initial, updated), false);
  assert.deepEqual(updated.targets.map(({ frame }) => frame.id),
    initial.targets.filter(({ frame }) => !frame.photoId).map(({ frame }) => frame.id));
  const index = new Map(['first', 'second', 'third'].map(id => [id, photo(id)]));
  const batch = { plan: initial, selected: ['second', 'third', 'first'] };
  assert.deepEqual(reconcileBatchSelection(batch, index, new Set(['third']), updated.targets.length), ['second', 'first']);
});

test('Composition move reports the snapped geometry until the guide releases', () => {
  const { composition } = newProject(templates[0]);
  const frame = { id: 'frame', kind: 'frame', x: 20, y: 25, w: 100, h: 110, crop: defaultCrop() };
  const point = { x: 0, y: 0 };
  const move = compositionGesture(composition, frame, point, point, 1);

  assert.equal(move(-17, 0).layer.x, 0);
  assert.equal(move(-11, 0).guides.x.position, 0);
  const released = move(-6, 0);
  assert.equal(released.guides.x, undefined);
  assert.equal(released.layer.x, 14);
  assert.equal(frame.x, 20);
});
