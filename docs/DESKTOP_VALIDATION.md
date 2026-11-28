# Desktop validation

## macOS on Apple silicon

The release app and disk image were built locally. The installed-style app was opened with WKWebView, and its native folder picker imported a synthetic JPEG and PNG by reference. A PNG was placed through the project photo picker. The native export confirmation reported three empty slots before the app wrote `01.jpg` through `04.jpg` at 1080 × 1350.

A separate release-profile run used an isolated app-data directory and scripted file-dialog responses. The app used real Tauri commands and WKWebView rendering. The fixture included 20 distinct synthetic 6000 × 4000 images and enough hard-linked paths to bring the library to 2,000 entries. The first visible thumbnail appeared after 166 ms in a cold application cache. Each frame-rate sample covers 70 consecutive animation-frame intervals on the test display.

| Operation | Average | 95th percentile gap | Longest gap |
| --- | ---: | ---: | ---: |
| Scroll the photo grid while thumbnails load | 60 fps | 19 ms | 20 ms |
| Drag the crop of a Monthly photo spanning two slides | 61 fps | 18 ms | 18 ms |

The native run reimported the folder without duplicates, reopened the saved Portrait, previewed with the arrow keys, filled all 20 Monthly slots, preserved the selection across a template switch, restored the previous composition, and relinked all 2,000 records after the source folder was moved. It exported numbered 4:5 and 1:1 JPEGs and handled unavailable originals separately from empty slots.

The automated Playwright WebKit tests use a simulated desktop connection. They compare the pixels immediately on both sides of a slide boundary in the preview and decoded JPEGs, exercise drag and keyboard navigation, and verify project selection, favorites, albums, and template switching. The Rust tests cover local file scanning, thumbnail caching, atomic snapshots, folder relinking, and non-overwriting export.

### JPEG thumbnail loading

An isolated release-profile Tauri run imported 1,674 paths linked to eight distinct synthetic 6000 × 4000 JPEGs. Both decoders used the same interface. The native command handled the folder scan and image requests, and WKWebView measured from the scripted folder selection until the thumbnails appeared. Results are medians of three imports per condition. The first viewport contained 12 thumbnails.

| Thumbnail cache | Decoder | First thumbnail | All visible thumbnails |
| --- | --- | ---: | ---: |
| Empty | Full image decode | 276 ms | 600 ms |
| Empty | Apple Image I/O | 191 ms | 350 ms |
| Populated | Full image decode | 115 ms | 144 ms |
| Populated | Apple Image I/O | 112 ms | 150 ms |

A WebKit regression test holds four requests in progress while jumping to the end of a 1,674-photo grid. When those requests finish, the next four serve the newly visible area.

### Photo placement and maximum picker zoom

The editor and the picker at maximum zoom share a 1250-pixel rendition. A
WebKit regression test holds the sharp response while switching to maximum
zoom, checks that the existing thumbnail remains on screen, then places the
same photo. The canvas paints the thumbnail and both views reuse the one sharp
request.

On an Apple M4 Pro running macOS 27.2.1, five direct Apple Image I/O runs created
a 1250-pixel rendition from synthetic 6000 × 4000 files. JPEG decoding and
encoding took 45–116 ms. A partially transparent PNG took 194–243 ms. These
measurements cover rendition generation. The 500 ms input-to-render target
still needs first-placement and maximum-zoom measurements in an active native
window with cold and populated application caches, followed by Windows
validation.

### Video placement and maximum picker zoom

Playwright WebKit exercised both flows on the same Mac with real H.264
decoding. The test bridge read the entire MP4 over localhost in place of
Tauri IPC. Each measurement covers three runs from the input to a rendered
frame. The short 1080p fixture is 8.5 KiB. The 4K fixture is padded to 125 MiB
with an MP4 free-space box to exercise near-limit file transfer.

| Fixture | Maximum zoom, cold poster cache | Reopened at maximum zoom, cached poster | First canvas frame, cold | Canvas after viewing the poster |
| --- | ---: | ---: | ---: | ---: |
| 1080p | 142–159 ms | 32–33 ms | 110–112 ms | 99–100 ms |
| 4K, 125 MiB | 227–1,227 ms | 31–33 ms | 213–220 ms | 207–226 ms |

Two of the three cold 4K poster runs finished below 500 ms. The third took
1,227 ms. Reopening the picker reused its decoded poster. Placement still read
the entire MP4 after the poster appeared. Native timings with the actual Tauri
bridge remain pending on macOS and Windows.

## Windows

The Microsoft Windows installer and the WebView2 workflow remain unverified. Repeat the native import, relink, Monthly stress test, and export checks on Windows before confirming the stack across both target platforms.

## Ritagli beta validation

Environment: macOS 27.2.1 (26B131), Apple silicon. The release bundle was built with
`npm run tauri -- build --bundles app --ci --config '{"identifier":"app.contactsheet.editor.beta-validation"}'`.
Copy the app to a temporary directory before launching it. The alternate identifier keeps
the test library and thumbnail cache separate from the normal Ritagli installation.

| Check | Result |
| --- | --- |
| Packaged macOS app | Built and launched an isolated copy of the release at `48ae82a`. Rebuilt the package at `933a713` after review fixes. |
| Native file and folder import | Imported a synthetic PNG and MP4 through the folder picker, then a synthetic JPEG through the file picker. |
| Alpha compatibility | Opened a Portrait transfer generated using the project model from `5ed6d4a`. The four-slide project appeared in the installed editor. |
| Save, reopen, and relink | Relaunched the app, reopened the two-slide mixed project, moved its MP4, and relinked it through the native replacement-folder picker. The saved library points to the new path. |
| Mixed local export | Exported a video slide followed by a blank slide. AVFoundation decoded `01.mp4` at 1080 × 1350, with a duration of 1.005 seconds. `02.jpg` was also 1080 × 1350. The clip and exports stayed on disk. |
| Beta stress runs | The current Playwright suite exercises the 1,674-photo library and 20-placement Monthly workflow. Installed-app timing for the beta remains pending. |
| Windows | Installed WebView2 validation remains pending. |

The installed test exposed an additional case for project transfer. The same source was
registered twice when the library used the canonical macOS path and the transfer supplied
its `/tmp` alias. Moving the shared source then produced an ambiguous relink. The moved
MP4 with one registered reference relinked successfully.

The final automated suite passed 10 project tests, 13 Playwright WebKit tests and six
Rust tests. Installed preview-to-export pixel matching and mixed playback with clips of
different durations remain to be measured. MP4 posters currently decode through WKWebView.

## Product-wide redesign validation

The integration branch `codex/ritagli-redesign` passed the production build, 27 Playwright
WebKit workflows, nine project tests, and six Rust tests at `20c366a`. The WebKit
workflows use a simulated Tauri bridge. They cover selective import and Album reuse,
direct placement and return from import, pre-redesign project compatibility, recovery of
unavailable photos and clips, reversible crop adjustments, swipe Preview, and decoded
offline JPEG and MP4 output. The editor and showcase were inspected at 1340 × 850 and
760 × 600.

An intermediate isolated release was launched on macOS. It opened the system folder
picker and entered import review. The final isolated macOS release was also packaged.
Completing import, writing an export, and revealing its destination in Finder in the
installed redesign are pending interactive verification. The installed Windows WebView2
workflow is pending a Windows test environment. These checks are tracked in
[BluHal/ritagli #10](https://github.com/BluHal/ritagli/issues/10) and
[the redesign spec](https://github.com/BluHal/ritagli/issues/1).

## Desktop editor stability

[Spec #13](https://github.com/BluHal/ritagli/issues/13) is implemented on
`codex/ritagli-editor-stability`. The editor changes through `7acc533` passed
the production build, 31 Playwright WebKit workflows, nine project tests, and six
Rust tests. The simulated Tauri bridge used synthetic Originals. The five-slide
workflow auditions three Originals from a 50-item Album, adjusts the selected
frame across a cut, and compares Preview with decoded offline JPEGs after
reopening the project. Paper Album and the photo-led editor were inspected at
1340 × 850 and 760 × 600.

Isolated macOS release bundles used the real WKWebView and local Tauri bridge.
The interactive checks covered contextual adjustment and replacement, Preview
navigation and focus restoration, reopening the saved project, and export
through the system folder picker. The export wrote `01.jpg` through `05.jpg` at
1080 × 1350. Compact checks covered Add, slide-format cancellation, and switching
between Photos and Properties with a filter and selection in place. The final
bundle reopened the test Composition and replaced the Original in its crossing
frame while preserving the saved crop.

An intermediate Windows x64 release NSIS installer built and installed on Windows
Server 2025. The final installed validation build used the system WebView2 at 760 × 600 and
passed checks for Add, format cancellation and focus, panel switching, media
adjustment, three replacements, pointer and horizontal-wheel Preview navigation,
and reopening. [Installed editor run](https://github.com/BluHal/ritagli/actions/runs/45926995678)

The native Select Folder dialog opens on Windows. The runner could not confirm
the destination reliably through Windows UI Automation. A separate pass supplied
the folder response to the installed app and verified that WebView2 and the real
Rust export wrote and decoded `01.jpg` through `05.jpg` at 1080 × 1350.
Confirmation through the Windows folder dialog remains pending in spec #13.
[Installed export run](https://github.com/BluHal/ritagli/actions/runs/45928466554)

## Batch Fill and built-in Template previews

The implementation of [spec #17](https://github.com/BluHal/ritagli/issues/17)
starts from the editor-stability branch. The production build, 40 browser WebKit
workflows, nine project tests, and six Rust tests passed at `f303b72`. The
browser scenarios use synthetic Originals and cover offline use at 760 × 600,
including keyboard access to Grid cells, mixed photo and clip batches, missing
Originals, all nine Template previews, and replacement and restoration.

An isolated macOS release bundle ran the compact editor with the real WKWebView,
local files, and Tauri bridge. Paper Album reached its final slide and restored
catalog focus. A partial Batch Fill preserved the occupied placement and crop,
undid and redid as one edit, and saved the assigned Originals. The Grid cell
controls in Properties and picker cancellation focus were also checked. Change
template previewed Wide to Detail, canceled and confirmed replacement, then
restored the original saved Grid and crop.

The Windows x64 NSIS package installed on Windows Server 2025. Using the system
WebView2 at 760 × 600, native UI Automation exercised Paper Album through its
final slide, a partial Batch Fill with ordered assignments and undo/redo, and
Wide to Detail with canceled and confirmed replacement. The saved project
restored the earlier Grid and its occupied crop. [Installed Windows run](https://github.com/BluHal/ritagli/actions/runs/45971408503)
