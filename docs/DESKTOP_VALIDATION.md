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

## Windows

The Microsoft Windows installer and the WebView2 workflow remain unverified. Repeat the native import, relink, Monthly stress test, and export checks on Windows before confirming the stack across both target platforms.
