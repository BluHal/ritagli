# Ritagli

An offline carousel editor and local photo library for macOS and Windows. Organize photos and video clips by reference, compose them across slides, and export numbered JPEGs and silent MP4s.

## Start a development session

Open this folder as the agent's workspace and use [Development Prompt](docs/DEVELOPMENT_PROMPT.md) to start the session. The [Product Brief](docs/PRODUCT_BRIEF.md) defines the agreed behavior, the [design direction](DESIGN.md) records the redesign and its acceptance criteria, and the [Agent Instructions](AGENTS.md) define the repository's language rules.

The [desktop stack decision](docs/adr/0001-desktop-stack.md) records the agreed starting stack and the checks required to confirm it on macOS and Windows.

## Folders

| Folder | Purpose |
| --- | --- |
| `docs/` | Product requirements and development handoff |
| `src/` | Application source |
| `tests/` | Tests and small synthetic fixtures |
| `assets/templates/` | Built-in layouts and gallery previews |
| `assets/textures/` | Built-in textures and their previews |

## Run locally

Install Node.js 24 or newer, a current stable Rust toolchain, and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform. Then run:

```sh
npm ci
npm run tauri -- dev
```

Run `npm run tauri -- build` on macOS to create an app and disk image, or on Windows to create an NSIS installer. The packages are written under `src-tauri/target/release/bundle/`. The installed app runs offline. Its photo references, projects, and thumbnail cache are stored in the system's per-user app-data and cache folders.

## Verification

```sh
npm run typecheck
npm test
npx playwright install webkit
npm run test:e2e
cargo test --manifest-path src-tauri/Cargo.toml
```

See [desktop validation](docs/DESKTOP_VALIDATION.md) for the measured macOS workflow and remaining platform checks.
