# Fill multiple Grid cells from the Photo Library

**Status:** resolved

## Parent

[Specification](../spec.md)

## What to build

From an empty Grid cell, open Batch Fill to choose Originals in order and populate multiple cells through one editor action. Keep single placement and Replace media available.

## Acceptance criteria

- [x] From an empty cell in an asymmetric Grid, show the exact destinations and selected/available count. Start at the active cell, then proceed top to bottom and left to right at the same height, skipping occupied cells without wrapping.
- [x] Preserve the order of selection across library browsing, support photos and supported clips in the same batch, exclude unavailable Originals, and cap selection at capacity. Allow partial batches and cancellation.
- [x] Confirm in one undoable edit. Check undo and redo, preservation of earlier cells and occupied Originals and crops, independent editing of resulting Placements, and saved project reopening.
- [x] Keep Album and browse position. Check the picker offline with pointer and keyboard at 760 × 600.

## Blocked by

None (can start immediately).

## Comments

Implemented on [codex/ritagli-spec-17](https://github.com/BluHal/ritagli/tree/codex/ritagli-spec-17) in a118dbd and 0ce0007.

Batch Fill starts at the active empty Grid cell. The picker shows the ordered destinations and capacity, skips occupied cells, and commits the selection as one undoable edit. Grid cells are reachable from Properties using the keyboard. The picker retains Album and browse position, and asks for a new confirmation if a selected Original becomes unavailable.

The compact offline WebKit scenarios cover mixed photos and clips, partial batches, order, capacity, cancellation, undo/redo, browse position, independent editing, reopening, and recovery focus. In the macOS bundle, a partial batch, undo/redo, saved cell assignments, and the occupied crop were verified.

The installed Windows build verified ordered partial Batch Fill, undo/redo, and preservation of the occupied crop. [Installed Windows run](https://github.com/BluHal/ritagli/actions/runs/45971408503)

[Original GitHub record](https://github.com/BluHal/ritagli/issues/18)
