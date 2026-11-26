# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The primary user develops camera photos before importing them. They use a desktop workspace to review a full shoot, decide which images to publish, and compose an Instagram carousel.

## Product Purpose

Ritagli is an offline desktop carousel editor and a local photo library. Photographers can organize an entire shoot before deciding what to publish, or start composing immediately with media they have already chosen. A finished project produces numbered slides in reading order that preserve the composition and its transitions across slide boundaries.

## Positioning

A carousel is one editable horizontal composition. Media, text, and fills can extend across slide boundaries. Preview lets the user swipe through those boundaries, and export slices the same composition into separate files.

## Operating Context

- Ritagli is an installable desktop app for macOS and Windows. Tauri hosts the TypeScript interface in a system WebView and provides native file dialogs and local file access. The editor renders the composition with Canvas 2D. See the [desktop stack decision](docs/adr/0001-desktop-stack.md).
- The **Photo Library** is a standalone workspace shared across projects. It catalogs photos and supported clips by reference and uses generated thumbnails for browsing. Albums organize those references and can be browsed from any project.
- Photographers place media directly from the Library or an album into a **Composition**. Album membership and placement are independent. Relinking restores access to moved or disconnected originals while preserving both.
- Users can start with a blank canvas or preview a finished **Template** on Home. Applying a template creates editable content with empty photo slots. A **Custom Template** carries the edited layout and text into a new project. Project duplication also carries the placed media.
- Projects autosave locally. Users can reopen a project, refine crops and layers, swipe through the preview, and export to a folder they choose.

## Capabilities and Constraints

- Import local JPEG and PNG images and supported H.264 MP4 clips. Use originals for rendering and keep photo references, project data, and the thumbnail cache in per-user storage.
- Export one zero-padded file per slide in project order. Static slides render as JPEGs and slides with playable video render as silent MP4s. Preview simulates the swipe and uses the same composition geometry as export. Export starts with the folder picker. Empty frames and unavailable originals leave the underlying composition visible in preview and output.
- Direct Instagram publishing is a later milestone through Meta's official API for eligible professional accounts. Rendered slides need to be temporarily reachable for publishing. Project data and original library media stay local. Local export remains available offline.
- The initial scope excludes Ritagli accounts, cloud sync, RAW development, and photo adjustments beyond cropping.
- The [Product Brief](docs/PRODUCT_BRIEF.md) defines detailed behavior and the built-in catalogs. The [design direction](DESIGN.md) defines the approved experience and acceptance criteria. The [glossary](GLOSSARY.md) defines domain terminology.

## Brand Commitments

Use the product name Ritagli. Home leads with Paper Album as a finished example and also offers a photo-led layout with fewer decorative elements. Built-in assets must be original or licensed for redistribution, with source and license recorded alongside them.

## Evidence on Hand

- [Desktop validation](docs/DESKTOP_VALIDATION.md) records installed macOS testing for import, save and reopen, relinking, and mixed JPEG/MP4 export. Installed Windows validation is pending.
- [Showcase asset provenance](src/showcase/README.md) records the bundled NASA Apollo 11 photography used in offline examples.

## Product Principles

1. Keep the workflow from shoot review through local export available offline.
2. Make the Library useful on its own and let users move directly from an album or the full collection to placement.
3. Preserve editability when users apply a template, change a crop, or reuse a composition.
4. Use the same composition geometry for editing, swipe preview, and rendered slides.
