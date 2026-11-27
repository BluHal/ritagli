import { dataUrl } from './render.mjs';

const mib = (bytes) => (bytes / 1024 / 1024).toFixed(2);
const kib = (bytes) => (bytes / 1024).toFixed(1);
const escape = (value) => String(value).replace(/[&<>"']/g, (char) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function count(items) {
  const results = new Map();
  for (const label of items) results.set(label, (results.get(label) ?? 0) + 1);
  return Object.fromEntries([...results.entries()].sort(([a], [b]) => a.localeCompare(b, 'en')));
}

export function statistics(entries, artwork, thumbnails) {
  const sum = (entries) => [...entries.values()].reduce((total, value) => total + value.bytes, 0);
  const artworkBytes = sum(artwork);
  const thumbnailBytes = sum(thumbnails);
  return {
    assets: entries.length,
    byType: count(entries.map(({ type }) => type)),
    byCollection: count(entries.flatMap(({ collections }) => collections)),
    bySource: count(entries.map(({ source }) => source)),
    artworkFiles: artwork.size,
    artworkBytes,
    thumbnailFiles: thumbnails.size,
    thumbnailBytes,
    totalBytes: artworkBytes + thumbnailBytes,
    reviewThresholdBytes: 15 * 1024 * 1024,
    optionalPackThresholdBytes: 75 * 1024 * 1024,
  };
}

export function closestPairs(entries) {
  const pairs = [];
  for (const [index, left] of entries.entries()) {
    for (const right of entries.slice(index + 1)) {
      if (left.type !== right.type) continue;
      const distance = [...left.perceptualHash].reduce((difference, bit, digit) =>
        difference + Number(bit !== right.perceptualHash[digit]), 0);
      if (distance <= 8) pairs.push({ ids: [left.id, right.id], distance });
    }
  }
  return pairs.sort((a, b) => a.distance - b.distance);
}

export function markdownReport(stats, nearDuplicates, entries) {
  const rows = (object) => Object.entries(object).map(([label, value]) => `| ${label.replaceAll('|', '\\|')} | ${value} |`).join('\n');
  return `# Asset Library Pilot Processing and Storage

## Runtime files

| Contents | Unique files | Bytes | MiB |
| --- | ---: | ---: | ---: |
| Artwork | ${stats.artworkFiles} | ${stats.artworkBytes} | ${mib(stats.artworkBytes)} |
| Thumbnails | ${stats.thumbnailFiles} | ${stats.thumbnailBytes} | ${mib(stats.thumbnailBytes)} |
| Total | ${stats.artworkFiles + stats.thumbnailFiles} | ${stats.totalBytes} | ${mib(stats.totalBytes)} |

The pilot review point is 15 MiB. This run is ${stats.totalBytes <= stats.reviewThresholdBytes ? 'within' : 'above'} that point. Revisit optional packs at 75 MiB. Measure installer differences separately using comparable builds.

## Coverage

### By type

| Type | Assets |
| --- | ---: |
${rows(stats.byType)}

### By collection

| Aesthetic Collection | Memberships |
| --- | ---: |
${rows(stats.byCollection)}

### By source

| Source | Assets |
| --- | ---: |
${rows(stats.bySource)}

## Processing checks

- ${entries.length} candidates passed provenance, original decoding or sanitization, and output image decoding checks.
- ${entries.filter(({ hasTransparency }) => hasTransparency).length} artwork files have transparency.
- ${entries.filter(({ type }) => type === 'frame').length} Decorative Frames have at least one visible pixel in every declared opening.
- Duplicate original SHA-256 hashes are rejected. Byte-identical optimized files are reused.

### Perceptual duplicate candidates

${nearDuplicates.length ? '| Assets | 64-bit difference hash distance |\n| --- | ---: |\n' +
nearDuplicates.map(({ ids, distance }) => `| ${ids.join(', ')} | ${distance} |`).join('\n') :
'No same-type pair had a 64-bit difference hash distance of eight or less.'}

Use the contact sheets to review similar assets, transparency, and proportions.

### Verified repeat inputs

${entries.filter(({ backgroundSeams }) => backgroundSeams).map(({ id, backgroundSeams }) =>
  `- ${id} has mean opposing-edge differences of ${backgroundSeams.horizontal}% horizontally and ${backgroundSeams.vertical}% vertically. Its contact sheet shows a tiled preview.`).join('\n') ||
'This run has no backgrounds marked as verified seamless.'}
`;
}

export function contactSheet(collection, entries, collections) {
  const rows = entries.filter(({ catalog }) => catalog.collections.includes(collection.id)).map(({ catalog, audit, rendered }) => {
    const { id, name, type, width, height, hasTransparency } = catalog;
    const { source, sourceUrl, license, author, artworkBytes, slotStats } = audit;
    const preview = dataUrl(rendered.artwork, rendered.artworkFormat);
    const image = (url, alt, label, checkerboard = hasTransparency) =>
      `<figure><div class="preview${checkerboard ? ' checker' : ''}"><img src="${escape(url)}" alt="${escape(alt)}"></div><figcaption>${label}</figcaption></figure>`;
    const tiled = `<figure><div class="preview repeat"><img src="${escape(preview)}" alt=""><img src="${escape(preview)}" alt=""><img src="${escape(preview)}" alt=""><img src="${escape(preview)}" alt=""></div><figcaption>2 × 2 repeat</figcaption></figure>`;
    const collectionNames = catalog.collections.map((id) => collections.get(id)).join(', ');
    const credit = sourceUrl ? `<a href="${escape(sourceUrl)}">${escape(source)}</a>` : escape(source);
    return `<article><div class="images">${image(preview, name, type === 'frame' ? 'Empty' : '')}
      ${rendered.preview ? image(rendered.preview, `${name} filled with synthetic landscapes`, 'With sample media') : ''}
      ${catalog.seamless ? tiled : ''}</div>
      <h2>${escape(name)}</h2><p class="id">${escape(id)}</p><dl>
      <dt>Type</dt><dd>${({ sticker: 'Sticker', background: 'Background', frame: 'Decorative Frame' })[type]}</dd>
      <dt>Collections</dt><dd>${escape(collectionNames)}</dd>
      <dt>Source</dt><dd>${credit}${author && author !== source ? ` · ${escape(author)}` : ''}</dd>
      <dt>Rights</dt><dd>${escape(license)}</dd>
      <dt>Artwork</dt><dd>${width} × ${height} px · ${kib(artworkBytes)} KiB</dd>
      ${slotStats ? `<dt>Media Slots</dt><dd>${slotStats.length}</dd>` : ''}
      </dl></article>`;
  }).join('\n');

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(collection.name)} · Ritagli Asset Library Pilot</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#e9e7e3;color:#211f1d;font:15px/1.45 system-ui,sans-serif}
main{max-width:1280px;margin:auto;padding:2.5rem 1.25rem}header{border-bottom:1px solid #b7b2aa;margin:0 0 1.5rem}
h1{font:400 clamp(2.4rem,7vw,5rem)/1.05 Georgia,serif;margin:.25rem 0 1.3rem}header p{margin:0;color:#57504b}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,285px),1fr));gap:1rem}
article{background:#fbfaf7;border:1px solid #c6c1b9;padding:1rem;break-inside:avoid}
.images{display:flex;gap:.5rem;align-items:start}.images figure{flex:1;min-width:0;margin:0}
.preview{height:15rem;display:grid;place-items:center;overflow:hidden;background:#ddd8d0}
.preview img{display:block;width:100%;height:100%;min-height:0;object-fit:contain}
.preview.repeat{grid-template:repeat(2,minmax(0,1fr))/repeat(2,minmax(0,1fr))}.preview.repeat img{object-fit:fill}
.checker{background:repeating-conic-gradient(#d4d0ca 0% 25%,#f7f4ee 0% 50%) 0 0/20px 20px}
figcaption{font-size:.8rem;color:#57504b;padding:.2rem 0}h2{font:400 1.5rem Georgia,serif;margin:.5rem 0 .15rem}
.id{font: .8rem ui-monospace,monospace;color:#57504b;margin:0;overflow-wrap:anywhere}
dl{font-size:.86rem;display:grid;grid-template-columns:max-content 1fr;gap:.15rem .65rem;margin:.75rem 0 0}
dt{color:#57504b}dd{margin:0;overflow-wrap:anywhere}a{color:inherit}nav{margin:1rem 0;display:flex;gap:.75rem;flex-wrap:wrap}
@media print{body{background:white}main{padding:0}nav{display:none}.grid{grid-template-columns:repeat(2,1fr)}.preview{height:11rem}article{print-color-adjust:exact}}
</style></head>
<body><main><header><p>Ritagli Asset Library Pilot</p><h1>${escape(collection.name)}</h1></header>
<nav aria-label="Aesthetic Collections">${[...collections].map(([id, label]) =>
  id === collection.id ? `<strong aria-current="page">${escape(label)}</strong>` : `<a href="${id}.html">${escape(label)}</a>`).join('')}</nav>
<div class="grid">${rows}</div></main></body></html>
`;
}
