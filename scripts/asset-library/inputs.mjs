import { createHash } from 'node:crypto';
import { readFile, readdir, realpath, stat, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

export const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const hashPattern = /^[0-9a-f]{64}$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const archivePath = /^[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9_][a-z0-9._-]*)+$/i;
const types = ['sticker', 'background', 'frame'];
const shapes = ['rectangle', 'rounded', 'ellipse', 'path'];
const limit = 80 * 1024 * 1024;

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function subprocess(command, args, input) {
  const result = spawnSync(command, args, { input, maxBuffer: limit });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(result.stderr.toString().trim() || `${command} exited with status ${result.status}`);
  }
  return result.stdout;
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

function stringList(value, name, nonempty = false) {
  expect(Array.isArray(value) && (!nonempty || value.length) &&
    value.every((entry) => typeof entry === 'string' && entry.trim()) &&
    new Set(value).size === value.length, `invalid ${name}`);
}

function validDate(value) {
  if (typeof value !== 'string' || !datePattern.test(value)) return false;
  const date = new Date(value);
  return !Number.isNaN(+date) && date.toISOString().slice(0, 10) === value;
}

function fileReference(value, folder) {
  expect(typeof value === 'string' && archivePath.test(value) && value.startsWith(folder + '/'),
    `invalid archive path in ${folder}`);
}

function https(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

function normalizedBox([x, y, width, height]) {
  return x >= 0 && y >= 0 && width > 0 && height > 0 &&
    x + width <= 1.000000001 && y + height <= 1.000000001;
}

function validateSlots(slots) {
  expect(Array.isArray(slots) && slots.length, 'frame requires at least one Media Slot');
  const ids = new Set();
  for (const slot of slots) {
    expect(slot && typeof slot === 'object' && typeof slot.id === 'string' && slug.test(slot.id) && !ids.has(slot.id),
      'Media Slots require unique stable IDs');
    ids.add(slot.id);
    const box = [slot.x, slot.y, slot.width, slot.height];
    expect(box.every(Number.isFinite) && normalizedBox(box), 'Media Slot bounds must fit the frame');
    expect(shapes.includes(slot.shape), 'unsupported Media Slot shape');
    if (slot.shape === 'rounded' || slot.radius !== undefined) {
      expect(slot.shape === 'rounded' && Number.isFinite(slot.radius) && slot.radius > 0 &&
        slot.radius <= 0.5, 'rounded Media Slot needs a radius between 0 and 0.5');
    }
    if (slot.shape === 'path' || slot.path !== undefined) {
      expect(slot.shape === 'path' && typeof slot.path === 'string' && slot.path.length <= 8192 &&
        /^\s*[Mm][0-9EeMmZzLlHhVvCcSsQqTtAa.,\s+-]+$/.test(slot.path),
      'invalid Media Slot path');
    }
  }
}

function validateAsset(asset, collections, requirePinnedOriginals) {
  expect(asset && typeof asset === 'object' && typeof asset.id === 'string' && slug.test(asset.id),
    'asset requires a stable slug ID');
  expect(typeof asset.name === 'string' && asset.name.trim(), 'asset requires a name');
  expect(types.includes(asset.type), 'unsupported asset type');
  stringList(asset.collections, 'collections', true);
  expect(asset.collections.every((id) => collections.has(id)), 'unknown Aesthetic Collection');
  stringList(asset.tags, 'tags', true);
  stringList(asset.colors, 'colors', true);
  stringList(asset.modifications, 'modifications');
  stringList(asset.evidence, 'evidence', true);
  fileReference(asset.original, 'originals');
  for (const evidence of asset.evidence) fileReference(evidence, 'evidence');
  if (requirePinnedOriginals) expect(typeof asset.originalSha256 === 'string', 'reviewed original SHA-256 is required');
  if (asset.originalSha256 !== undefined) expect(hashPattern.test(asset.originalSha256), 'invalid original SHA-256');
  if (asset.hidden !== undefined) expect(typeof asset.hidden === 'boolean', 'invalid asset visibility');
  if (asset.supersedes !== undefined) {
    expect(asset.type === 'frame' && typeof asset.supersedes === 'string' &&
      slug.test(asset.supersedes) && asset.supersedes !== asset.id, 'invalid superseded Decorative Frame ID');
  }
  if (asset.seamless !== undefined) {
    expect(asset.type === 'background' && typeof asset.seamless === 'boolean', 'seamless applies to backgrounds');
  }

  for (const key of ['source', 'author']) {
    expect(asset[key] === undefined || (typeof asset[key] === 'string' && asset[key].trim()), `invalid ${key}`);
  }
  const urls = ['sourceUrl', 'originalDownloadUrl', 'licenseUrl', 'termsUrl'];
  for (const key of urls) {
    expect(asset[key] === undefined || https(asset[key]), `invalid HTTPS ${key}`);
  }
  if (asset.origin === 'acquired') {
    expect(['CC0-1.0', 'Public-Domain'].includes(asset.license), 'acquired license must be CC0 or Public Domain');
    expect(validDate(asset.acquiredAt), 'acquired asset needs a valid date');
    expect(asset.evidence.every((entry) => [...entry.matchAll(/\d{4}-\d{2}-\d{2}/g)].some(([date]) => validDate(date))), 'acquired asset needs dated evidence');
    for (const key of urls) {
      expect(https(asset[key]), `acquired asset needs an HTTPS ${key}`);
    }
  } else {
    expect(asset.origin === 'original' && asset.license === 'Ritagli-original', 'invalid original artwork rights');
  }

  if (asset.type === 'frame') validateSlots(asset.mediaSlots);
  else expect(asset.mediaSlots === undefined, 'Media Slots are reserved for Decorative Frames');
  if (asset.archivePackage !== undefined || asset.archivePackageMember !== undefined ||
      asset.archivePackageSha256 !== undefined) {
    fileReference(asset.archivePackage, 'packages');
    expect(typeof asset.archivePackageMember === 'string' &&
      /^[a-z0-9_][a-z0-9._-]*$/i.test(asset.archivePackageMember), 'invalid ZIP package member');
    expect(hashPattern.test(asset.archivePackageSha256), 'invalid ZIP package SHA-256');
  }

  if (asset.removeRootElements !== undefined) {
    stringList(asset.removeRootElements, 'SVG root removals', true);
    expect(asset.removeRootElements.every((element) => /^[a-zA-Z]+$/.test(element)), 'invalid SVG root removal');
  }
  if (asset.svgViewBox !== undefined) {
    expect(Array.isArray(asset.svgViewBox) && asset.svgViewBox.length === 4 &&
      asset.svgViewBox.every(Number.isFinite) && Math.min(...asset.svgViewBox.slice(2)) > 0, 'invalid SVG viewBox');
  }
  if (asset.rasterCrop !== undefined) {
    expect(Array.isArray(asset.rasterCrop) && asset.rasterCrop.length === 4 &&
      asset.rasterCrop.every(Number.isFinite) && normalizedBox(asset.rasterCrop), 'invalid raster crop');
  }
  if (asset.svgViewBox || asset.removeRootElements || asset.rasterCrop) {
    expect(asset.modifications.length > 0, 'reviewed artwork changes need a modification description');
  }
}

export async function reviewedInputs(directory, definitions, { requirePinnedOriginals = false } = {}) {
  const collections = new Set(definitions.map(({ id }) => id));
  const files = (await readdir(directory)).filter((name) => name.endsWith('.json')).sort();
  const assets = new Map();
  for (const path of files) {
    const entries = JSON.parse(await readFile(join(directory, path), 'utf8'));
    expect(Array.isArray(entries), `${path}: expected an array`);
    for (const entry of entries) {
      try {
        validateAsset(entry, collections, requirePinnedOriginals);
        expect(!assets.has(entry.id), 'duplicate asset ID');
        assets.set(entry.id, entry);
      } catch (error) {
        throw new Error(`${path} / ${entry?.id ?? 'entry'}: ${error.message}`);
      }
    }
  }
  expect(assets.size > 0, 'no reviewed asset entries');
  return [...assets.values()].sort((a, b) => a.id.localeCompare(b.id, 'en'));
}

async function loadFile(archive, path) {
  const file = await realpath(resolve(archive, path));
  expect(relative(archive, file) === path, `archive file must be stored at ${path} without links`);
  const info = await stat(file);
  expect(info.isFile() && info.size > 0 && info.size <= limit, `invalid archived file size for ${path}`);
  return readFile(file);
}

export async function readEvidence(archive, asset) {
  return Promise.all(asset.evidence.map(async (path) => ({ path, sha256: sha256(await loadFile(archive, path)) })));
}

function pngAnimation(bytes) {
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const name = bytes.toString('ascii', offset + 4, offset + 8);
    if (name === 'acTL') return true;
    offset += 12 + length;
  }
  return false;
}

export function formatOf(bytes) {
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
    expect(!pngAnimation(bytes), 'unsupported animated PNG');
    return 'png';
  }
  if (bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'jpeg';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') {
    const isAnimated = bytes.toString('ascii', 12, 16) === 'VP8X' && Boolean(bytes[20] & 2);
    expect(!isAnimated, 'unsupported animated WebP');
    return 'webp';
  }
  if (/^\s*<(?:\?xml\s|!--|!DOCTYPE svg\b|(?:\w+:)?svg\b)/i.test(bytes.toString('utf8', 0, 1024))) return 'svg';
  throw new Error('unsupported artwork signature');
}

function pinnedHash(asset, original, previous) {
  const hash = sha256(original);
  const pinned = asset.originalSha256 ?? previous?.originalSha256;
  expect(!pinned || pinned === hash, 'original SHA-256 does not match reviewed archive');
  if (asset.originalSha256 && previous) {
    expect(previous.originalSha256 === hash, 'changed original requires a new asset ID');
  }
  return hash;
}

function packageMember(asset, bytes) {
  expect(sha256(bytes) === asset.archivePackageSha256, 'package SHA-256 does not match reviewed archive');
  return subprocess('python3', ['-c', `
import io, sys, zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
    name = sys.argv[1]
    if z.namelist().count(name) != 1:
        sys.exit('expected one reviewed ZIP member')
    member = z.getinfo(name)
    if not 0 < member.file_size <= 80 * 1024 * 1024:
        sys.exit('invalid ZIP member size')
    sys.stdout.buffer.write(z.read(member))
`, asset.archivePackageMember], bytes);
}

export async function archivedInput(archive, asset, previous) {
  const evidenceFiles = await readEvidence(archive, asset);
  const original = await loadFile(archive, asset.original);
  const originalSha256 = pinnedHash(asset, original, previous);
  const format = formatOf(original);
  if (asset.archivePackage) {
    const bytes = await loadFile(archive, asset.archivePackage);
    expect(packageMember(asset, bytes).equals(original), 'original differs from the reviewed ZIP member');
  }
  return { evidenceFiles, original, originalSha256, format };
}

async function receiveDownload(url) {
  for (let redirects = 0; redirects < 5; redirects++) {
    expect(https(url), 'source download attempted a non-HTTPS redirect');
    const response = await fetch(url, { signal: AbortSignal.timeout(45000), redirect: 'manual' });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      url = new URL(location, url).href;
      continue;
    }
    expect(response.ok && response.body, `source download failed with HTTP ${response.status}`);
    let size = 0;
    const chunks = [];
    for await (const chunk of response.body) {
      size += chunk.length;
      expect(size <= limit, 'source download exceeded 80 MiB');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  throw new Error('source download exceeded the HTTPS redirect limit');
}

async function saveDownload(archive, path, bytes) {
  const destination = join(archive, path);
  await mkdir(dirname(destination), { recursive: true });
  expect(await realpath(dirname(destination)) === dirname(destination), 'download destination contains a link');
  try {
    await writeFile(destination, bytes, { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    expect((await loadFile(archive, path)).equals(bytes), `refusing to replace different archived data at ${path}`);
  }
}

export async function downloadReviewed(archive, asset) {
  expect(asset?.origin === 'acquired', 'download requires a reviewed acquired asset ID');
  expect(asset.originalSha256, 'download requires a reviewed original SHA-256');
  try {
    await archivedInput(archive, asset);
    return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await readEvidence(archive, asset);
  const bytes = await receiveDownload(asset.originalDownloadUrl);
  const original = asset.archivePackage ? packageMember(asset, bytes) : bytes;
  pinnedHash(asset, original);
  formatOf(original);
  if (asset.archivePackage) await saveDownload(archive, asset.archivePackage, bytes);
  await saveDownload(archive, asset.original, original);
}
