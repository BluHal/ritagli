import { mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { archivedInput, downloadReviewed, reviewedInputs, sha256, slug, subprocess } from './asset-library/inputs.mjs';
import { inspectAndRender, openRenderer, prepareInput } from './asset-library/render.mjs';
import { closestPairs, contactSheet, markdownReport, statistics } from './asset-library/review.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundledInputs = join(root, 'assets/asset-library/inputs');
const bundledAudit = join(root, 'assets/asset-library/pilot-audit.json');
const json = (value) => JSON.stringify(value, null, 2) + '\n';

async function existingAudit(path, optional = false) {
  try {
    const audit = JSON.parse(await readFile(path, 'utf8'));
    return new Map(audit.assets.map((entry) => [entry.id, entry]));
  } catch (error) {
    if (optional && error.code === 'ENOENT') return new Map();
    throw error;
  }
}

function uniqueFile(files, bytes, path) {
  const hash = sha256(bytes);
  if (!files.has(hash)) files.set(hash, { path, bytes: bytes.length });
  return { hash, ...files.get(hash) };
}

async function atomicWrite(path, bytes) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = await mkdtemp(join(dirname(path), '.asset-pilot-'));
  try {
    const candidate = join(temporary, 'output');
    await writeFile(candidate, bytes);
    await rename(candidate, path);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

function contains(directory, file) {
  const path = relative(directory, file);
  return path === '' || (path !== '..' && !path.startsWith('..' + sep));
}

function validateOriginals(inputs) {
  const byId = new Map(inputs.map((entry) => [entry.asset.id, entry]));
  const successors = new Map();
  const originals = new Map();
  for (const { asset, input } of inputs) {
    if (asset.supersedes) {
      const earlier = byId.get(asset.supersedes);
      if (earlier?.asset.type !== 'frame' || earlier.asset.hidden !== true ||
          earlier.input.originalSha256 !== input.originalSha256 ||
          isDeepStrictEqual(earlier.asset.mediaSlots, asset.mediaSlots) || successors.has(asset.supersedes)) {
        throw new Error(`${asset.id}: supersedes requires a hidden Decorative Frame with the same original and different slots, and no other successor`);
      }
      successors.set(asset.supersedes, asset.id);
    }
    const group = originals.get(input.originalSha256) ?? [];
    group.push(asset);
    originals.set(input.originalSha256, group);
  }
  for (const group of originals.values()) {
    if (group.length === 1) continue;
    const first = group.find((asset) => !asset.supersedes) ?? group[0];
    const chain = new Set();
    for (let id = first.id; id && !chain.has(id); id = successors.get(id)) chain.add(id);
    const duplicate = group.find((asset) => !chain.has(asset.id));
    if (first.supersedes || duplicate) {
      throw new Error(`${duplicate?.id ?? first.id}: duplicate original from ${first.id}. Add collections to the existing asset.`);
    }
  }
}

async function build({ archive, runtime, review, definitions, assets, usesBundledInputs }) {
  if (contains(review, runtime) || contains(runtime, review)) throw new Error('runtime and review outputs must be separate');
  const auditFile = join(review, 'audit-manifest.json');
  const previous = await existingAudit(auditFile, true);
  if (usesBundledInputs) {
    for (const [id, entry] of await existingAudit(bundledAudit)) previous.set(id, entry);
  }
  const inputs = [];
  for (const asset of assets) {
    const earlier = previous.get(asset.id);
    try {
      const input = await archivedInput(archive, asset, earlier);
      if (earlier && !isDeepStrictEqual(earlier.mediaSlots, asset.mediaSlots)) {
        throw new Error('updated Media Slot geometry requires a new asset ID');
      }
      inputs.push({ asset, input, prepared: prepareInput(asset, input) });
    } catch (error) {
      throw new Error(`${asset.id}: ${error.message}`);
    }
  }
  validateOriginals(inputs);
  for (const id of previous.keys()) {
    if (!assets.some((asset) => asset.id === id)) throw new Error(`preserve retired asset ${id} with hidden: true`);
  }

  const cwebpVersion = subprocess('cwebp', ['-version']).toString().trim();
  const directory = await mkdtemp(join(tmpdir(), 'ritagli-pipeline-'));
  const entries = [];
  const artwork = new Map();
  const thumbnails = new Map();
  try {
    const { browser, page } = await openRenderer();
    try {
      for (const { asset, input, prepared } of inputs) {
        try {
          const rendered = await inspectAndRender(page, directory, asset, prepared);
          const art = uniqueFile(artwork, rendered.artwork, `artwork/${asset.id}.${rendered.artworkFormat}`);
          const thumb = uniqueFile(thumbnails, rendered.thumb, `thumbnails/${asset.id}.webp`);
          const { id, name, type, collections, tags, colors, mediaSlots, hidden, seamless } = asset;
          const { width, height, transparency } = rendered;
          const hasTransparency = Boolean(transparency.transparentPixels);
          const catalog = {
            id, name, type, collections, tags, colors, file: art.path, thumbnail: thumb.path,
            format: rendered.artworkFormat, width, height, hasTransparency, mediaSlots, hidden, seamless,
          };
          const { evidenceFiles, originalSha256, format } = input;
          const source = asset.source ?? (asset.origin === 'original' ? 'Ritagli' : new URL(asset.sourceUrl).hostname);
          const transformations = format === 'svg' ?
            ['Sanitize static SVG, remove editor metadata, and normalize intrinsic dimensions.'] :
            ['Decode with WebKit Canvas 2D in sRGB and encode WebP without metadata.'];
          if (asset.rasterCrop) transformations.push(`Crop normalized raster area ${asset.rasterCrop.join(', ')}.`);
          if (asset.removeRootElements) transformations.push(`Remove SVG root children ${asset.removeRootElements.join(', ')}.`);
          if (asset.svgViewBox) transformations.push(`Set SVG viewBox to ${asset.svgViewBox.join(' ')}.`);
          if (rendered.trim) transformations.push(`Trim transparent sticker padding to ${rendered.trim.join(', ')} after resizing.`);
          const [sourceWidth, sourceHeight] = rendered.sourceDimensions;
          if (format !== 'svg' && (width !== sourceWidth || height !== sourceHeight)) {
            transformations.push(`Output raster at ${width} × ${height} without upscaling.`);
          }
          transformations.push('Render a maximum 256 px WebP thumbnail without metadata.');
          const audit = {
            ...asset, source, originalSha256, originalBytes: input.original.length, originalFormat: format,
            evidenceFiles, transformations, width, height, hasTransparency,
            artwork: art.path, artworkSha256: art.hash, artworkBytes: art.bytes,
            thumbnail: thumb.path, thumbnailSha256: thumb.hash, thumbnailBytes: thumb.bytes,
            thumbnailDimensions: rendered.thumbInfo.thumbnail, sourceDimensions: rendered.sourceDimensions,
            alpha: { dimensions: rendered.sampleDimensions, ...transparency },
            perceptualHash: rendered.hash, slotStats: rendered.slotStats, backgroundSeams: rendered.backgroundSeams,
          };
          const earlier = previous.get(id);
          if (earlier && (earlier.artworkSha256 !== audit.artworkSha256 ||
              width * earlier.height !== height * earlier.width)) {
            throw new Error('updated optimized artwork or aspect ratio requires a new asset ID');
          }
          entries.push({ catalog, audit, rendered });
        } catch (error) {
          throw new Error(`${asset.id}: ${error.message}`);
        }
      }

      const auditEntries = entries.map(({ audit }) => audit);
      const activeCollections = definitions.filter(({ id }) => assets.some((asset) => asset.collections.includes(id)));
      const collectionNames = new Map(activeCollections.map(({ id, name }) => [id, name]));
      const stats = statistics(auditEntries, artwork, thumbnails);
      const nearDuplicates = closestPairs(auditEntries);
      const audit = { schemaVersion: 1, tools: { webkit: browser.version(), cwebp: cwebpVersion },
        stats, nearDuplicates, assets: auditEntries };
      const manifest = { collections: activeCollections, assets: entries.map(({ catalog }) => catalog) };
      for (const { catalog, rendered } of entries) {
        await atomicWrite(join(runtime, catalog.file), rendered.artwork);
        await atomicWrite(join(runtime, catalog.thumbnail), rendered.thumb);
      }
      for (const collection of activeCollections) {
        await atomicWrite(join(review, 'contact-sheets', collection.id + '.html'),
          contactSheet(collection, entries, collectionNames));
      }
      await atomicWrite(join(review, 'storage-report.md'), markdownReport(stats, nearDuplicates, auditEntries));
      await atomicWrite(auditFile, json(audit));
      await atomicWrite(join(runtime, 'manifest.json'), json(manifest));
      console.log(`Processed ${entries.length} reviewed assets. Runtime artwork and thumbnails total ${stats.totalBytes} bytes.`);
    } finally {
      await browser.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

try {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: Object.fromEntries(['archive', 'inputs', 'runtime', 'review', 'id'].map((name) => [name, { type: 'string' }])),
  });
  const [action] = positionals;
  if (!values.archive || positionals.length !== 1 || !['build', 'download'].includes(action)) {
    throw new Error('Usage: node scripts/asset-library.mjs build|download --archive <directory> [--inputs <directory>] [--runtime <directory> --review <directory> | --id <asset-id>]');
  }
  const archive = await realpath(values.archive);
  const inputs = await realpath(resolve(values.inputs ?? bundledInputs));
  const usesBundledInputs = inputs === await realpath(bundledInputs);
  const definitions = JSON.parse(await readFile(new URL('./asset-library/collections.json', import.meta.url), 'utf8'));
  const ids = definitions.map(({ id }) => id);
  if (new Set(ids).size !== ids.length || definitions.some(({ id, name }) => typeof id !== 'string' || !slug.test(id) || typeof name !== 'string' || !name.trim())) {
    throw new Error('invalid collection definitions');
  }
  const assets = await reviewedInputs(inputs, definitions, { requirePinnedOriginals: usesBundledInputs });
  if (action === 'download') {
    const asset = assets.find(({ id }) => id === values.id);
    await downloadReviewed(archive, asset);
    console.log(`Archived reviewed original for ${asset.id}.`);
  } else {
    const runtime = resolve(values.runtime ?? join(root, 'src/asset-library/pilot'));
    const review = resolve(values.review ?? join(archive, 'review'));
    await build({ archive, runtime, review, definitions, assets, usesBundledInputs });
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
