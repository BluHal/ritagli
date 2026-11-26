import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../../scripts/asset-library.mjs', import.meta.url));
const transparentSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20"><path d="M5 5H35V15H5Z" fill="blue"/></svg>';
const frameSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20"><path d="M0 0H40V20H0Z M3 3H37V17H3Z" fill="blue" fill-rule="evenodd"/></svg>';
const catalogAsset = {
  id: 'blue-mark', name: 'Blue Mark', type: 'sticker', collections: ['minimal'],
  tags: ['mark'], colors: ['blue'], original: 'originals/blue-mark.svg',
  origin: 'original', license: 'Ritagli-original', author: 'Ritagli',
  evidence: ['evidence/2026-11-26-blue-mark.txt'], modifications: [],
};

async function sandbox(t, assets = [catalogAsset]) {
  const directory = await mkdtemp(join(tmpdir(), 'ritagli-asset-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  for (const folder of ['inputs', 'originals', 'evidence']) {
    await mkdir(join(directory, folder));
  }
  await writeFile(join(directory, 'inputs', 'assets.json'), JSON.stringify(assets));
  await writeFile(join(directory, catalogAsset.original), transparentSvg);
  await writeFile(join(directory, catalogAsset.evidence[0]), 'Synthetic test fixture.');
  const run = (...args) => spawnSync(process.execPath, [
    cli, 'build', '--archive', directory, '--inputs', join(directory, 'inputs'),
    '--runtime', join(directory, 'runtime'), ...args,
  ], { encoding: 'utf8' });
  return { directory, run };
}

test('processing a reviewed graphic produces a reproducible runtime manifest and review files', async (t) => {
  const { directory, run } = await sandbox(t);
  const first = run();
  assert.equal(first.status, 0, first.stderr);
  const manifestPath = join(directory, 'runtime', 'manifest.json');
  const manifest = await readFile(manifestPath, 'utf8');
  assert.deepEqual(JSON.parse(manifest).assets[0], {
    id: 'blue-mark', name: 'Blue Mark', type: 'sticker', collections: ['minimal'],
    tags: ['mark'], colors: ['blue'], file: 'artwork/blue-mark.svg',
    thumbnail: 'thumbnails/blue-mark.webp', format: 'svg', width: 40,
    height: 20, hasTransparency: true,
  });
  const thumbnailPath = join(directory, 'runtime', 'thumbnails', 'blue-mark.webp');
  const thumbnail = await readFile(thumbnailPath);
  assert.equal(thumbnail.subarray(8, 12).toString(), 'WEBP');
  const reviewPath = join(directory, 'review', 'audit-manifest.json');
  const audit = await readFile(reviewPath);
  assert.deepEqual(await readdir(join(directory, 'review', 'contact-sheets')), ['minimal.html']);
  assert.equal(run().status, 0);
  assert.equal(await readFile(manifestPath, 'utf8'), manifest);
  assert.deepEqual(await readFile(thumbnailPath), thumbnail);
  assert.deepEqual(await readFile(reviewPath), audit);
});

test('processing rejects an acquired entry that lacks dated proof of its terms', async (t) => {
  const { run } = await sandbox(t, [{
    ...catalogAsset, origin: 'acquired', license: 'CC0-1.0', acquiredAt: '2026-11-26',
    sourceUrl: 'https://example.test/graphic', originalDownloadUrl: 'https://example.test/graphic.svg',
    licenseUrl: 'https://example.test/terms',
  }]);
  const { status, stderr } = run();
  assert.equal(status, 1);
  assert.match(stderr, /acquired asset needs an HTTPS termsUrl/);
});

test('processing rejects a reviewed asset whose archived bytes changed', async (t) => {
  const { run } = await sandbox(t, [{ ...catalogAsset, originalSha256: '0'.repeat(64) }]);
  const { status, stderr } = run();
  assert.equal(status, 1);
  assert.match(stderr, /original SHA-256 does not match reviewed archive/);
});

test('bundled inputs enforce original pins and use the committed audit with fresh review output', async (t) => {
  const { directory } = await sandbox(t);
  const scripts = join(directory, 'scripts');
  const bundled = join(directory, 'assets', 'asset-library');
  const inputs = join(bundled, 'inputs');
  await mkdir(scripts);
  await mkdir(inputs, { recursive: true });
  await copyFile(cli, join(scripts, 'asset-library.mjs'));
  await symlink(fileURLToPath(new URL('../../scripts/asset-library', import.meta.url)),
    join(scripts, 'asset-library'), 'dir');
  const fixture = join(inputs, 'fixture.json');
  const run = () => spawnSync(process.execPath, [
    join(scripts, 'asset-library.mjs'), 'build', '--archive', directory,
    '--review', join(directory, 'fresh-review'),
  ], { encoding: 'utf8' });
  await writeFile(fixture, JSON.stringify([catalogAsset]));
  assert.match(run().stderr, /reviewed original SHA-256 is required/);

  const originalSha256 = createHash('sha256').update(transparentSvg).digest('hex');
  await writeFile(fixture, JSON.stringify([{ ...catalogAsset, originalSha256 }]));
  await writeFile(join(bundled, 'pilot-audit.json'), JSON.stringify({
    assets: [{ id: catalogAsset.id, originalSha256: '0'.repeat(64) }],
  }));
  const { status, stderr } = run();
  assert.equal(status, 1);
  assert.match(stderr, /changed original requires a new asset ID/);
});

test('processing rejects executable SVGs, external links, and entity declarations', async (t) => {
  const { directory, run } = await sandbox(t);
  for (const [snippet, message] of [
    ['<script>alert(1)</script>', /unsafe SVG element script/],
    ['<use href="https://example.test/image.svg#shape"/>', /unsafe SVG reference/],
    ['<path onload="alert(1)" d="M0 0H1V1Z"/>', /unsafe SVG attribute onload/],
    ['<!DOCTYPE svg [<!ENTITY load SYSTEM "https://example.test/">]>', /unsafe SVG declaration/],
  ]) {
    await writeFile(join(directory, catalogAsset.original), transparentSvg.replace('</svg>', snippet + '</svg>'));
    const { status, stderr } = run();
    assert.equal(status, 1);
    assert.match(stderr, message);
  }
});

test('a shared graphic uses memberships instead of duplicate originals', async (t) => {
  const { directory, run } = await sandbox(t, [
    catalogAsset,
    { ...catalogAsset, id: 'blue-mark-copy', collections: ['travel-journal'], original: 'originals/blue-mark-copy.svg' },
  ]);
  await writeFile(join(directory, 'originals', 'blue-mark-copy.svg'), transparentSvg);
  const { status, stderr } = run();
  assert.equal(status, 1);
  assert.match(stderr, /duplicate original from blue-mark/);
});

test('a Decorative Frame cannot declare an opening beyond its artwork bounds', async (t) => {
  const { run } = await sandbox(t, [{
    ...catalogAsset, type: 'frame',
    mediaSlots: [{ id: 'opening', x: 0.8, y: 0, width: 0.5, height: 1, shape: 'rectangle' }],
  }]);
  const { status, stderr } = run();
  assert.equal(status, 1);
  assert.match(stderr, /Media Slot bounds must fit the frame/);
});

test('a frame contact sheet includes its empty aperture and an irregular sample-media composite', async (t) => {
  const slots = [{ id: 'open-center', x: 0, y: 0, width: 1, height: 1, shape: 'path',
    path: 'M .25 .25 L .75 .3 L .6 .75 L .3 .7 Z' }];
  const { directory, run } = await sandbox(t, [{ ...catalogAsset, type: 'frame', mediaSlots: slots }]);
  await writeFile(join(directory, catalogAsset.original), frameSvg);
  const { status, stderr } = run();
  assert.equal(status, 0, stderr);
  const audit = JSON.parse(await readFile(join(directory, 'review', 'audit-manifest.json'), 'utf8'));
  assert.deepEqual(audit.assets[0].mediaSlots, slots);
  assert.ok(audit.assets[0].slotStats[0].visiblePixels > 0);
  const review = await readFile(join(directory, 'review', 'contact-sheets', 'minimal.html'), 'utf8');
  assert.match(review, /Empty/);
  assert.match(review, /With sample media/);
  assert.match(review, /data:image\/png;base64,/);
});

test('a hidden frame and its slot-geometry successor can share the exact original', async (t) => {
  const slot = { id: 'open-center', x: .1, y: .2, width: .8, height: .6, shape: 'rectangle' };
  const retired = { ...catalogAsset, id: 'frame-retired', type: 'frame', hidden: true, mediaSlots: [slot] };
  const replacement = { ...retired, id: 'frame-current', hidden: false, supersedes: retired.id,
    mediaSlots: [{ ...slot, x: .2, width: .6 }] };
  const { directory, run } = await sandbox(t, [retired, replacement]);
  await writeFile(join(directory, catalogAsset.original), frameSvg);
  const { status, stderr } = run();
  assert.equal(status, 0, stderr);
  const { assets } = JSON.parse(await readFile(join(directory, 'runtime', 'manifest.json'), 'utf8'));
  const old = assets.find(({ id }) => id === retired.id);
  const current = assets.find(({ id }) => id === replacement.id);
  assert.equal(old.hidden, true);
  assert.equal(current.hidden, false);
  assert.deepEqual(old.mediaSlots, retired.mediaSlots);
  assert.deepEqual(current.mediaSlots, replacement.mediaSlots);
  assert.equal(old.file, current.file);
  assert.equal(old.thumbnail, current.thumbnail);
});

test('runtime size totals count each optimized file only once', async (t) => {
  const { directory, run } = await sandbox(t, [
    catalogAsset,
    { ...catalogAsset, id: 'blue-mark-copy', name: 'Mark Alternate', original: 'originals/blue-mark-copy.svg' },
  ]);
  const rawAlternate = transparentSvg.replace('<path', '<!-- another source serialization --><path');
  await writeFile(join(directory, 'originals', 'blue-mark-copy.svg'), rawAlternate);
  const { status, stderr } = run();
  assert.equal(status, 0, stderr);
  const audit = JSON.parse(await readFile(join(directory, 'review', 'audit-manifest.json'), 'utf8'));
  const manifest = JSON.parse(await readFile(join(directory, 'runtime', 'manifest.json'), 'utf8'));
  assert.equal(manifest.assets[0].file, manifest.assets[1].file);
  assert.equal(manifest.assets[0].thumbnail, manifest.assets[1].thumbnail);
  assert.equal(audit.stats.artworkFiles, 1);
  assert.equal(audit.stats.thumbnailFiles, 1);
  assert.equal(audit.stats.totalBytes, (await readFile(join(directory, 'runtime', manifest.assets[0].file))).length +
    (await readFile(join(directory, 'runtime', manifest.assets[0].thumbnail))).length);
  assert.deepEqual(audit.nearDuplicates, [{ ids: ['blue-mark', 'blue-mark-copy'], distance: 0 }]);
});
