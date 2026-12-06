# Ritagli

Ritagli is an offline desktop app for turning a photo shoot into an Instagram carousel. Review your shots in the local library, lay them out on one continuous canvas, and export the finished slides in order. A photo can run across two slides, so you can compose the whole sequence before deciding where it should break.

![The Ritagli editor with the Paper Album carousel open, using NASA Apollo 11 photographs](site/media/editor.webp)

## Availability

The public beta for Apple silicon Macs is in preparation. You can build the app from source on macOS or Windows using the instructions below. The installed app has been tested on Apple silicon and the Windows x64 installer has been exercised with WebView2. Platform-specific results and remaining checks are recorded in [Desktop validation](docs/DESKTOP_VALIDATION.md).

## How it works

1. **Import and review a shoot.** Choose files or scan a folder and its subfolders. The library accepts JPEG and PNG images, plus H.264 MP4 clips up to 128 MiB. Organize your files with albums and favorites, then review an album and bring its shortlist into the editor. On a Mac with [local analysis configured](docs/PHOTO_STACK_VALIDATION.md#local-analysis), Photo Stacks group similar frames for side-by-side comparison with linked zoom and pan.
2. **Build the carousel.** Start from a blank project or preview a layout such as Paper Album, Wide to Detail, or Torn Postcards. Place photos and clips in frames or directly on the canvas. Add text, stickers, textures, and grids, or fill several grid cells from one selection. Move and crop each placement independently. Projects autosave, and you can duplicate a project or save its layout as a reusable template.
3. **Preview and export.** Check the sequence in a swipeable preview, then choose a folder. Ritagli writes one numbered file per slide in order, for example `01.jpg` and `02.mp4`. Static slides export as JPEGs. Slides with playable video export as silent MP4s using the platform’s webview. Direct Instagram publishing is planned. Upload exported files from Instagram for now. See [video behavior and compatibility](docs/VIDEO.md).

| Slide format | Export size |
| --- | --- |
| 4:5 | 1080 × 1350 px |
| 3:4 | 1080 × 1440 px |
| 9:16 | 1080 × 1920 px |
| 1:1 | 1080 × 1080 px |
| Custom | 1080 px wide, with height derived from the ratio |

For a 9:16 project, **Export for Stories** writes one silent, four-second MP4 per slide. Each clip after the first pans in from the previous slide. Placed videos contribute their opening frame to the Stories export.

## Where your files live

Ritagli keeps references to your originals at their existing paths. It stores projects and library records in `library.json` under the system’s per-user app-data directory, and generated thumbnails in the app cache. Editing and export work offline and require no account.

If you move a folder or disconnect a drive, Ritagli keeps the affected placements and lets you relink the originals. A saved project file contains the edits and references to its media. To move a project to another computer, bring the originals separately and relink them as needed. The library can also copy selected originals or an entire shortlist to a new folder.

## Build from source

Install Node.js 24 or newer and a current stable Rust toolchain. On macOS, install the Xcode Command Line Tools. On Windows, install the Microsoft C++ Build Tools with the Desktop development with C++ workload and make sure WebView2 is available. See the [Tauri platform prerequisites](https://v2.tauri.app/start/prerequisites/).

```sh
git clone https://github.com/BluHal/ritagli.git
cd ritagli
npm ci
npm run tauri -- dev
```

Run `npm run tauri -- build` to create a macOS app and disk image or a Windows NSIS installer on the corresponding platform. Tauri writes installers under `src-tauri/target/release/bundle/`. For the static project homepage, run `npm run dev` and open `http://127.0.0.1:5173/site/`. See the [homepage notes](site/README.md) for its standalone build command.

## Development

The desktop app uses Tauri 2 and Rust for local file access, thumbnails, and native dialogs. The interface is TypeScript and Vite, and Canvas 2D draws the composition for editing, preview, and export. The app runs in WKWebView on macOS and WebView2 on Windows. See the [desktop stack decision](docs/adr/0001-desktop-stack.md).

| Path | What you’ll find |
| --- | --- |
| [`src/`](src/) | Interface, project model, canvas renderer, and export logic |
| [`src-tauri/`](src-tauri/) | Desktop shell and native file operations |
| [`assets/`](assets/) | Artwork and documentation for built-in layouts, frames, and textures |
| [`tests/`](tests/) | Project and browser tests plus optional analysis and asset-pipeline checks |
| [`site/`](site/) | Static project homepage and screenshots |

```sh
npm run build
npm test
npx playwright install webkit
npm run test:e2e
cargo test --manifest-path src-tauri/Cargo.toml
```

The build includes a TypeScript check. Playwright exercises the UI in WebKit with a simulated desktop bridge. Use `npm run tauri -- dev` for native file and dialog checks. The [Photo Stack validation notes](docs/PHOTO_STACK_VALIDATION.md#automated-checks) and [asset pipeline guide](docs/ASSET_LIBRARY_PIPELINE.md) cover their respective optional test setups.

Before changing product behavior, layouts, or textures, read the [Product Brief](docs/PRODUCT_BRIEF.md) and the [design notes](DESIGN.md). See the [local issue tracker guide](docs/agents/issue-tracker.md) for specs and task tracking. Use synthetic test media and keep personal photos, app data, thumbnail caches, and exports outside the repository.

## Credits and licensing

The example carousels and screenshots use [NASA Apollo 11 photographs](src/showcase/README.md). The repository also records the sources for the [built-in layouts](assets/templates/README.md), [retro camera artwork](assets/frames/README.md), and [generated textures](assets/textures/README.md). The [asset pilot guide](docs/ASSET_LIBRARY_PIPELINE.md) documents provenance for the separate experimental catalog.

A repository-wide license has yet to be published.
