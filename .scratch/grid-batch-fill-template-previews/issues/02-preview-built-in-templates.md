# Preview every built-in Template before creating a project

**Status:** resolved

## Parent

[Specification](../spec.md)

## What to build

From the catalog, open a populated offline swipe preview of each built-in Template. Use the preview to choose the layout before creating a project.

## Acceptance criteria

- [x] All nine built-in Templates preview every slide with a readable position indicator, exact aspect ratio, slide count, and photo-slot count. Count a slot spanning a cut once.
- [x] Open and close the preview with pointer and keyboard and reach the final slide. Return to the catalog with its context intact.
- [x] Use the same geometry, cuts, text, and decorations in the preview and applied project. Applying clears the sample Placements and leaves editable layers.
- [x] Use local sample artwork with recorded rights or original Ritagli artwork. Start visual review with Paper Album and Wide to Detail. Check offline operation, Home Preview, and controls at 760 × 600.

## Blocked by

None (can start immediately).

## Comments

Implemented in 0201f5e on [codex/ritagli-spec-17](https://github.com/BluHal/ritagli/tree/codex/ritagli-spec-17).

The catalog previews all nine built-in Templates with bundled sample photos, accurate metadata, and navigation through each slide. Applying keeps the editable layout and clears the sample Placements. Closing returns focus and scroll position to the catalog.

All nine were exercised offline in WebKit. Paper Album and Wide to Detail were inspected at 760 × 600 and 1340 × 850. Paper Album was also checked in the macOS bundle through slide 5, including focus restoration.

The installed Windows build opened Paper Album from the catalog and reached its fifth slide. [Installed Windows run](https://github.com/BluHal/ritagli/actions/runs/45971408503)

[Original GitHub record](https://github.com/BluHal/ritagli/issues/19)
