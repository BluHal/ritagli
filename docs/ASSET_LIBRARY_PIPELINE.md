# Asset Library Pipeline

The pilot catalog uses an offline runtime package in `src/asset-library/pilot`. The external archive holds untouched originals, source packages, dated evidence, and the generated review materials. Keep photos, other local project data, exports, and the archive outside the repository. The regular production build does not include the pilot.

## Reproduce the pilot

Install the locked Node dependencies with `npm ci` and the matching Playwright WebKit browser with `npx playwright install webkit`. Install Python 3 and libwebp's `cwebp` command. For example, Homebrew packages `cwebp` with `webp` on macOS. Use the WebKit and cwebp versions recorded in the audit manifest for reproducible bytes. Keep archive directory names and file paths intact.

```sh
node scripts/asset-library.mjs build --archive /path/to/asset-library-archive
node --test tests/asset-library/pipeline.test.mjs
npm run dev -- --mode asset-pilot
npm run build -- --mode asset-pilot
```

`build` reads `assets/asset-library/inputs/*.json`, publishes optimized artwork, thumbnails, and the runtime manifest, and writes the audit manifest, contact sheets, and storage report under `<archive>/review`. The `--inputs`, `--runtime`, and `--review` options override those locations. Open any collection HTML file in `review/contact-sheets` locally and use the collection links to move between sheets. Browser artwork processing runs offline. The bundled inputs require original SHA-256 pins and are checked against the committed `assets/asset-library/pilot-audit.json` baseline even with a fresh output directory. Keep the review directory between runs to check additional IDs against their first audit. Measure the change in installer size separately against comparable normal and pilot builds.

## Search supported sources

```sh
node scripts/asset-discovery.mjs ambientcg "brushed metal"
node scripts/asset-discovery.mjs met stencil
```

The script returns a bounded set of source pages from the official [ambientCG API](https://docs.ambientcg.com/api/v2/full_json/) and [Met Collection API](https://metmuseum.github.io/). It does not download artwork. Use the source pages to verify rights, provenance, and visual fit before adding an input.

## Add a reviewed asset

1. Verify the asset's original source and its explicit CC0 1.0 dedication or verifiable Public Domain status. Review source terms for modification and redistribution both in a bundle and as individually selectable artwork. Keep dated source, applicable license, and terms evidence in the archive's `evidence/` directory. For original Ritagli artwork, archive the original plus a dated authorship note.
2. Place the exact source file under `originals/`. For a source distributed as a ZIP, preserve the exact ZIP under `packages/` and extract its reviewed image without changing the bytes. PNG, JPEG, static WebP, and static UTF-8 SVG are supported source formats.
3. Add an entry to an existing or new input JSON array. Include a unique slug `id`, `name`, `type` (`sticker`, `background`, or `frame`), `collections`, `tags`, `colors`, archive-relative `original`, its `originalSha256`, `origin`, `license`, `evidence` paths, and a `modifications` array. Use `origin: "acquired"` with `license: "CC0-1.0"` or `"Public-Domain"`, `sourceUrl`, `originalDownloadUrl`, `licenseUrl`, `termsUrl`, and `acquiredAt` in YYYY-MM-DD form. Record the `author` when known and the `source` institution or service. Use `origin: "original"` and `license: "Ritagli-original"` for Ritagli artwork. Include `archivePackage`, `archivePackageSha256`, and `archivePackageMember` for a ZIP source.
4. Record approved edits in `modifications`. A vector crop uses `svgViewBox: [x, y, width, height]` in SVG user coordinates. `removeRootElements` lists SVG element names and requires exactly one matching root child per name. A raster crop uses normalized `rasterCrop: [x, y, width, height]` within the original image. The optimizer trims fully transparent padding for raster stickers. Keep frame geometry and transparent openings intact.
5. For a Decorative Frame, declare `mediaSlots` as an array of stable IDs, normalized `x`, `y`, `width`, and `height`, plus a `shape`. Use `rectangle`, `rounded`, `ellipse`, or `path`. A rounded slot has a `radius` relative to the local short side, up to 0.5. A path slot supplies SVG path data in the slot's local unit square. Leave some transparency in every opening and paint reflections into the artwork's alpha above the media. Mark a background `seamless: true` after checking both repeat directions visually.
6. Run the build, examine the contact sheets, and review near-duplicate candidates and size totals. Check transparent artwork for embedded checkerboards, light or dark halos, and excess padding. Review backgrounds at export size and tiled when applicable. Inspect frame openings empty and filled, then verify candidate artwork in the editor and export.
7. Keep stable IDs when updating names, collection memberships, tags, or colors. For new artwork or different slot geometry, add a new asset ID. Keep a retired version with `hidden: true` while redistribution permits so existing projects can still load it. When a Decorative Frame version reuses the exact original with changed slots, set `supersedes` to the preceding hidden frame's ID. The two versions can share optimized artwork and a thumbnail.

The optional `download` command fetches an already reviewed and SHA-256-pinned acquired entry. Save the dated evidence first. It downloads only the recorded HTTPS URL, checks the original or package hash, and writes missing archive files without replacing existing bytes. HTTPS redirects are supported. Retrieve the files manually when a source uses a different permitted workflow.

```sh
node scripts/asset-library.mjs download --archive /path/to/asset-library-archive --id reviewed-asset
```

## Add an Aesthetic Collection

Add an object with a stable slug `id` and a display `name` to `scripts/asset-library/collections.json`. Put the collection ID in each asset membership list and run the build. A collection with reviewed assets receives a contact sheet and a runtime definition. The same asset can appear in several collections with one artwork file and one thumbnail.

The processing report counts artwork and thumbnails once per unique file and flags 64-bit perceptual hash distances of eight or fewer bits for human review. Source SHA-256 catches exact duplicates. For near-duplicates, compare both visual distinctiveness and suitability for the catalog. A seam score describes average opposing-edge color difference and helps locate seams for visual review.
