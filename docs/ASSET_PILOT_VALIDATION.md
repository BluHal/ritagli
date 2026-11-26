# Asset Pilot Validation

Validated on November 26, 2026. The 25 candidates are available in the local `codex/asset-library-pilot` branch with `--mode asset-pilot`. They remain outside the standard build pending the owner's visual review.

## Inventory and storage

| Type | Assets | Acquired CC0 1.0 | Original Ritagli |
| --- | ---: | ---: | ---: |
| Sticker | 15 | 13 | 2 |
| Background | 5 | 5 | 0 |
| Decorative Frame | 5 | 0 | 5 |
| Total | 25 | 18 | 7 |

Each of Analog Photography, Y2K, and Frutiger Aero has five stickers. Asset membership is shared across collections. The five Decorative Frames provide seven explicit openings. The audit lists the 18 acquired assets individually. Openclipart supplied 13 SVG stickers, ambientCG supplied three textures, and Wikimedia Commons and The Metropolitan Museum of Art supplied one background each.

| Contents | Bytes | MiB |
| --- | ---: | ---: |
| Runtime artwork, 25 files | 4,056,009 | 3.87 |
| Runtime thumbnails, 25 files | 164,900 | 0.16 |
| Combined runtime artwork and thumbnails | 4,220,909 | 4.03 |
| External original files | 14,475,307 | 13.80 |
| External intact source ZIPs | 52,908,458 | 50.46 |
| External dated evidence | 706,129 | 0.67 |

The runtime total is below the 15 MiB pilot review point. The 75 MiB review point for optional packs remains in effect. The runtime catalog manifest, code, external archive, and review proofs are outside the runtime artwork and thumbnail total.

## Desktop package impact

Both release-mode Apple Silicon packages used the same source tree and local Tauri toolchain. Build mode controlled inclusion of the catalog. Both .app bundles were built unsigned for local testing. The compressed UDZO disk images used the same local packaging command and volume name.

| Measured artifact | Standard | Pilot | Increase |
| --- | ---: | ---: | ---: |
| .app regular files | 14,725,793 B | 17,169,585 B | 2,443,792 B · 2.33 MiB |
| Compressed .dmg | 5,240,708 B | 7,676,830 B | 2,436,122 B · 2.32 MiB |

The standard build excluded the pilot catalog and assets. The pilot build included them. macOS launch, catalog resolution from `tauri://localhost`, native file import, placing both original media files in Lagoon Glass, saving, and entering preview were verified in an isolated macOS WKWebView bundle. The native export folder picker did not enable Open for the selected temporary destination, so native file output remains unverified for this pilot. Windows WebView2 and NSIS package sizes remain unverified.

## Processing and visual review

- The pipeline validated 25 pinned original SHA-256 hashes, individual rights records and dated evidence, actual file types, SVG safety, decoded dimensions, and output alpha. The three extracted ambientCG color maps match their intact package members.
- Two complete builds with the same inputs reproduced the artwork, thumbnails, runtime manifest, audit, storage report, and all contact sheets byte for byte. An earlier test found a nondeterministic SVG-filter thumbnail. The final pipeline uses software-backed Canvas rendering for SVG preprocessing.
- No exact source duplicates or same-type perceptual candidates within eight bits were detected. Review included source artwork, optimized alpha previews, and the 11 offline collection contact sheets, which all decoded successfully.
- The processed card and frame proofs show transparent areas against a checkerboard. The seven openings include rectangle, rounded rectangle, circular and irregular paths. Sample media stays inside each mask, empty areas expose the composition below, and Lagoon Glass preserves reflections over both slots.
- Ivory Stock is marked seamless after tiled inspection. Brushed Steel and Warm Carton use cover behavior in this pilot.
- Source and candidate decisions, rejected examples, acquisition restrictions and remaining material gaps are recorded in the [discovery report](ASSET_PILOT_DISCOVERY.md).

## Editor and export verification

- TypeScript, 12 model tests, 10 pipeline tests, and the 31-test WebKit workflow suite passed. The latest targeted editor tests cover both background scopes and verify that retired artwork continues to render while hidden from selectors.
- Automated checks cover masking, aspect-locked resizing, missing-media guides confined to the editor, crop undo and redo, independent frame slots, project duplication, empty custom-template slots, stable IDs, and frame motion across slide cuts. An automated video case exports a JPEG slide and a silent MP4 slide from the same frame across a cut.
- The compiled pilot catalog opened in headless WebKit with remote HTTP requests blocked from first navigation. All three selectors were exercised with the actual bundled files. The layout was visually checked at 1340 × 850 and 760 × 600.
- With networking disabled after placement, the compiled frontend exported a 1080 × 1350 H.264 MP4 using Lagoon Glass with a photo and video. The clip decoded in WebKit, lasted 1.228 seconds, and contained zero audio tracks. Repeating the export after marking the video unavailable produced a 1080 × 1350 JPEG. Visual comparison confirmed that the missing opening revealed the artwork below, with the photo slot, rounded mask, and foreground reflection intact. This test used an IPC fixture for reading and writing synthetic files.

Original sources and archived evidence live outside the repository. Optimized candidates, thumbnails and both manifests are versioned on the pilot branch. Reproduction and extension instructions are in the [pipeline guide](ASSET_LIBRARY_PIPELINE.md).
