# Asset library acquisition and integration

## Problem Statement

Ritagli's built-in stickers and textures are drawn in code. The editor has plain photo frames and grids, but it lacks a curated library of image-backed stickers, backgrounds, and frames. Photographers need graphics that complement photographs and video and remain usable throughout an offline editing and export workflow. Maintainers need to verify redistribution rights, reproduce runtime files, and keep old compositions visually stable as the catalog expands.

## Solution

Build a curated, offline asset library with separate selectors for stickers, backgrounds, and Decorative Frames. Share Aesthetic Collections across the three selectors. Begin with an end-to-end pilot of about 25 assets and present the assets, contact sheets, and validation findings for review.

**The pilot is awaiting explicit authorization from the project owner.** Specification approval and the tracker label do not authorize acquisition or implementation. After the pilot, explicit owner approval is required before full acquisition or publication of pilot assets into the production catalog.

## User Stories

1. As an editor, I want to open the sticker picker from Sticker, so that I can find decorations while composing.
2. As an editor, I want a separate Decorative Frame picker, so that I can find containers with suitable Media Slots.
3. As an editor, I want to choose an image background from the fill controls, so that I can apply it to the composition or one slide.
4. As an editor, I want the same collection names across pickers, so that I can find compatible graphics in each category.
5. As an editor, I want an asset to appear in every relevant collection, so that I can discover it from several aesthetics.
6. As an editor, I want to search by name, tag, and color and sort the results, so that I can narrow down a collection.
7. As an editor, I want to favorite assets in the graphical catalog, so that I can find them again without searching.
8. As an editor, I want to move, rotate, and resize a transparent sticker, so that I can place it precisely around a photograph.
9. As an editor, I want an image background to continue across slide cuts, so that a swipe preserves the composition.
10. As an editor, I want to apply a background to one slide, so that I can vary a sequence.
11. As an editor, I want to use a verified seamless background as a repeating texture, so that it can cover a wide composition.
12. As an editor, I want to fill a Decorative Frame with photos or supported clips, so that I can combine photography, motion, and graphics.
13. As an editor, I want to replace and crop media independently in each slot, so that edits to one opening preserve the others.
14. As an editor, I want to move and rotate a Decorative Frame as a unit, so that all its slots and artwork stay aligned.
15. As an editor, I want a Decorative Frame to resize proportionally, so that its design and openings retain their shape.
16. As an editor, I want irregular openings and translucent effects to render correctly, so that the artwork feels physically integrated with my media.
17. As an editor, I want an empty opening to reveal the layers underneath in preview and export, so that I can leave it empty intentionally.
18. As an editor, I want the bundled catalog available offline on first launch, so that I can work without a connection.
19. As an editor, I want saved projects and custom templates to retain the artwork version I placed, so that later catalogs preserve my work.
20. As an editor, I want custom templates to retain Decorative Frames with empty slots, so that I can reuse a layout with fresh media.
21. As an editor, I want the same masks, crops, overlays, and background alignment in preview and export, so that the delivered carousel matches my edits.
22. As a curator, I want to review individual asset rights and source terms before acquisition, so that Ritagli can redistribute accepted files.
23. As a curator, I want a record of searches, access limits, and rejections, so that I can follow up on gaps without repeating unsuccessful searches.
24. As a curator, I want to compare transparent previews, frame composites, and asset metadata on contact sheets, so that I can assess visual quality and coherence.
25. As a maintainer, I want original files, evidence, and transformation history, so that I can reproduce and audit the runtime library.
26. As a maintainer, I want exact and perceptual duplicate checks, so that overlapping collections do not inflate the download.
27. As a maintainer, I want deterministic processing and validation, so that I can rerun the pipeline without introducing duplicate entries or inconsistent outputs.
28. As a maintainer, I want to add collections through catalog metadata, so that adding an aesthetic requires no architectural change.
29. As a maintainer, I want to measure catalog size and actual installer impact, so that I can decide when optional packs make sense.
30. As the project owner, I want to approve the pilot before any larger acquisition, so that the evidence and visual quality can inform the next batch.

## Implementation Decisions

### Catalog and distribution

- Bundle optimized runtime files and thumbnails with the desktop app, starting with the approved pilot. Load local artwork through the existing application asset delivery path. Measure unique runtime files and thumbnails together and measure the actual change in installer size separately for each platform where a comparable build is available. Use 15 MiB as the pilot review threshold and revisit optional packs at 75 MiB of bundled catalog files. Treat both as review points.
- Use separate editor selectors for stickers, Decorative Frames, and backgrounds. Reuse the existing Sticker, Frame, and fill entry points and the approved interaction patterns. Share collection definitions and catalog filtering logic. Search across display names, tags, and colors. Keep graphical favorites separate from Photo Library favorites.
- Use stable catalog IDs in saved projects and custom templates. Metadata edits retain the ID. Artwork, aspect ratio, or slot geometry changes get a new ID. Retired versions remain locally resolvable by existing projects and templates while absent from the selectors, for as long as redistribution permits. Preserve the option of future packs without introducing a network dependency in this phase. If packs are introduced, a project using installed artwork must still reopen and export offline.
- Maintain separate runtime catalog and audit manifests linked by asset ID. Record name, type, collections, tags, colors, runtime and thumbnail references, format, dimensions, transparency, applicable slot metadata, and visibility in the catalog. One file may serve several collections. Keep approved runtime inputs, thumbnails, manifests, and reproducible tooling in version control. Keep original third-party downloads, original Ritagli source artwork, and dated evidence in an external archive selected via a pipeline argument. Preserve intact originals and verify archived hashes. Keep pilot candidates outside the production catalog pending approval.

### Editor and rendering

- Preserve code-drawn stickers, existing solid fills and procedural textures, plain frames, and grids. Add catalog-backed graphics through the existing project model and Canvas 2D rendering path shared by editor, previews, thumbnails, and export. Reuse placement transforms and layer history for stickers and Decorative Frames.
- Resolve a Decorative Frame as one layer with its own fixed aspect ratio. Define slots using stable IDs, normalized bounds, and explicit masks. Support rectangular, rounded rectangular, circular or elliptical, and irregular vector apertures. Slot placement and cropping remain independent. Reuse existing photo and video selection, replacement, cropping, and missing-original behavior. Preserve placed media on project duplication. Clear the slots when saving a custom template.
- Clip media to each explicit slot, then draw the artwork and any foreground overlay under the same frame transform. Preserve translucency, shadows, and reflections. Keep editor guides out of preview and export. Unfilled or unavailable slots reveal the underlying composition where the artwork is transparent. Maintain slot and artwork alignment across slide cuts. Include slot media in existing project reference and export-motion checks.
- Support image backgrounds at composition and slide scope through existing fill controls. Anchor a composition-wide background to one coordinate origin across slide cuts. Fit photographic and other untiled backgrounds proportionally with cover cropping. Repeat only assets verified as seamless. Existing slot fills remain available.

### Acquisition, evidence, and processing

- Accept third-party assets only under an explicit CC0 1.0 dedication or independently verifiable Public Domain status. Verify the asset declaration and applicable source terms for commercial use, modification, redistribution, app bundling, and delivery as an individual selectable graphic. Check the underlying original source for aggregator discoveries. Reject uncertain status, provenance, or terms, as well as recognizable trademarks, copyrighted material, unauthorized extracts, watermarks, signatures, and unwanted branding. A discovery label such as free, royalty-free, open source, or attribution-free is insufficient evidence.
- Prefer official APIs, official downloads, public repositories, and institutional archives. Respect access requirements, usage limits, and automation restrictions. Use a permitted alternative or skip the source if automation is unavailable. Discuss any paid service before adopting it.
- Record source page and original download URL, author or institution where known, license identifier and declaration, references to dated evidence and source terms, acquisition date, original SHA-256, origin, transformation history, and modification details. Use only verified facts. Record original Ritagli artwork under its actual origin and applicable rights. Create replacement artwork independently without tracing copyrighted designs. The pilot may use five original SVG Decorative Frames if eligible third-party options are inadequate. Acquired sticker and background files must substantively exercise the acquisition path.
- Process only reviewed candidates. Inspect file signatures or decoded types. Reject unsupported files and unsafe SVG content. Sanitize SVG and prohibit scripts, executable content, and unsafe external references. Preserve transparency and aspect ratio, trim unnecessary padding, and strip unnecessary metadata. Detect exact duplicates using SHA-256 and flag perceptual near-duplicates for manual review.
- Prefer SVG for vector artwork, alpha WebP for realistic stickers and raster frames, and WebP for backgrounds and thumbnails, subject to desktop WebView verification. Use approximately 512–1024 px for raster stickers, 2048–4096 px for backgrounds, up to 2048 px for raster frames, and approximately 256 px for thumbnails. Keep adequate export detail without upscaling. Use deterministic paths, stable asset and slot IDs, and reproducible encoder settings. Reuse existing tooling where practical and keep the workflow independent of paid services unless approved.
- Inspect visual quality manually. Check transparent edges for halos, checkerboards baked into the artwork, and excess padding. Check backgrounds for artifacts, crops, seams when tiled, and fidelity at export size. Check frame proportions, openings, and overlay alpha against representative media. Prefer distinctive and compatible artwork over near-identical variants.

### Pilot and subsequent expansion

- Pilot target: five Y2K stickers, five Frutiger Aero stickers, five Analog Photography stickers, five backgrounds across the priority collections, and five Decorative Frames across the priority collections. Use real downloaded or independently created graphics. Cover multiple independently editable openings, at least one irregular aperture, and a partially transparent reflection over media. The same frame may cover several cases.
- Deliver originals and evidence in the archive, optimized assets and thumbnails, catalog and provenance manifests, slot definitions, scripts, automated validation, contact sheets, a discovery report, a validation and storage report, counts by type, collection, and source, rejected candidates with reasons, gaps for manual creation, and instructions for adding assets and collections. Contact sheets show the artwork, name, ID, type, collections, source, license or original status, dimensions, and optimized file size. Show transparent art on checkerboard and each frame both empty and composited.
- Stop after pilot validation and present the deliverables to the project owner. After approval, address feedback, amend the specification if needed, decompose work into reviewable issues, and acquire collection batches with provenance checks, deduplication, compositing validation, and batch contact sheets. The approximate long-term target is 180 stickers, 60 backgrounds, and 60 Decorative Frames. Quality and useful variety take precedence over count.

### Collections and discovery

Use English keyword combinations and expand by object, color, material, historic terminology, shape, and spelling. Search individual items and packs. Pair seeds with CC0, CC0 1.0, Public Domain, SVG, transparent PNG, alpha channel, isolated, cutout, seamless, tileable, overlay, frame template, or transparent center where relevant. Keywords help discovery. Verify rights at the source before acquisition.

| Priority | Collection | Representative discovery seeds |
| --- | --- | --- |
| 1 | Analog Photography | 35mm film canisters, photo corners, analog film grain, light leaks, slide mounts, instant photo borders, film strips |
| 1 | Y2K | Chrome stars, liquid metal, iridescent butterflies, holographic foil, flip phone screens, chrome picture frames |
| 1 | Frutiger Aero | Early-2000s glossy icons, aqua orbs, glass globes, clear water, tropical fish, translucent glass windows |
| 1 | Minimal | Line doodles, geometric marks, cream paper, linen, gallery frames, circular masks |
| 1 | Travel Journal | Postage stamps, tickets, luggage tags, antique maps, kraft paper, postcard frames |
| 1 | Japanese Stationery | Washi tape, woodblock motifs, shoji paper, chiyogami, Japanese postcard frames, 和紙 素材, 和柄 素材, 写真 フレーム 透過, パブリックドメイン |
| 2 | Botanical | Pressed flowers, ferns, botanical engravings, herbarium specimens, floral paper, wreath frames |
| 2 | Editorial | Torn paper, vintage print, paper clips, label fragments, halftone, ripped paper windows |
| 2 | Purikura | Hand-drawn hearts, pastel sparkles, gingham, photobooth strips, プリクラ フレーム, かわいい フレーム, 手書き ハート 素材, キラキラ 素材 透過 |
| 2 | Digicam | Battery icons, pixel timestamps, sensor noise, LCD pixels, camera viewfinders |
| 3 | Grunge | Distressed stars, copied-paper texture, torn tape, brush strokes, scratched film borders |
| 3 | Vaporwave | Classical busts, floppy disks, pixel palms, neon grids, VHS noise, CRT frames |
| 3 | McBling | Rhinestone hearts, glitter bows, silver charms, pink foil, crystal frames |
| 3 | Graphic / Brutalist | Bold arrows, registration marks, halftone circles, modular grids, asymmetric cutouts |

Start with Openclipart, SVG Repo, Public Domain Pictures, Openverse, Wikimedia Commons, ambientCG, Poly Haven, Smithsonian Open Access, Public Domain Image Archive, Rawpixel Public Domain, OpenGameArt, and NASA Visible Earth where relevant. Use the original commission's collection-specific keyword lists as expanded search seeds. Record explored sources and exact queries, successful and unsuccessful results, promising alternatives, licensing and access constraints, and reasons for rejecting specific assets.

## Testing Decisions

- Exercise the acquisition pipeline as a command using archived inputs and synthetic edge cases. Check malformed or unsafe inputs, licensing evidence completeness, consistent hashes and outputs across two runs, asset and thumbnail decoding, transparency, duplicate detection, deterministic identifiers, slot metadata, and size totals. Review perceptual duplicate flags and visual quality manually.
- Extend the existing project and browser workflow checks at the user-visible entry points. Use synthetic media to select assets, compose across slide cuts, use separate pickers, crop and replace media independently, undo edits, save and reopen offline, duplicate projects, and apply custom templates. Include existing projects and retired catalog IDs in compatibility checks. Verify backgrounds at both scopes and empty or unavailable slots in export.
- Exercise the shared render path through preview and actual JPEG and silent MP4 export. Use a frame with a photo and a video in separate slots, a nonrectangular mask, a partially transparent overlay, and a frame crossing a slide cut. Compare crop, aspect ratio, clipping, artwork alignment, seam continuity, and output without guides. Report separately which installed desktop WebViews and installer sizes were verified and which require another platform.
- Produce per-collection contact sheets and review output at useful sizes. Use the visual review and provenance report to support the owner's pilot approval.

## Out of Scope

- Acquisition, asset creation, and application implementation until the project owner explicitly authorizes the pilot.
- Full acquisition and production catalog acceptance until the project owner approves the completed pilot.
- Application publishing or distribution, remote pack delivery, new cloud services, and unrelated editor changes.

## Further Notes

The existing Photo Library remains the source of user media. Keep personal photos, local project data, caches, and exported carousels outside the repository. Use synthetic media for verification. Follow the approved design direction and visually verify the implemented selectors and editor behavior.
