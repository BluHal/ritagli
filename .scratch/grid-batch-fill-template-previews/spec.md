# Spec: Batch Fill for Grids and full previews for built-in Templates

**Status:** resolved

## Problem Statement

A photographer arranging a shoot in a Grid has to reopen the Photo Library picker for each cell, even when they already know which photos and clips belong together. The single-cell flow works for individual edits but makes sequences slow to assemble.

A photographer browsing the built-in Template catalog can see a short layout thumbnail and metadata. To evaluate the full sequence, including what happens at slide cuts, they usually have to create or change a project. The finished, swipeable examples already available on Home show the kind of preview the catalog needs.

## Solution

Add Batch Fill alongside single-cell placement. From an empty Grid cell, select photos and supported clips in order, see the destination cells, and confirm in one undoable edit. Preserve the Album and browse position.

Give every built-in Template a finished preview that can be swiped from first slide to last before the photographer chooses Use this template. Reuse that preview from Change template and keep confirmation before replacing an existing Composition. Apply the same editable Composition shown in the example with its photo slots empty.

The authorized Decorative Frame pilot is tracked in #12. It starts with a three-opening film strip, torn paper with an irregular aperture, and a camera screen with a translucent reflection.

## User Stories

1. As a photographer filling a Grid, I want to start Batch Fill from an empty cell, so that I can choose the first destination.
2. As a photographer placing one Original, I want the single-cell picker and direct placement to remain available, so that I can make a quick individual edit.
3. As a photographer working from a shoot, I want to pick several Originals from the Photo Library or an Album in one session, so that I can work through related shots together.
4. As a photographer arranging a sequence, I want the order of my selection to determine assignment, so that I can match each Original to its intended cell.
5. As a photographer using an asymmetric Grid, I want the destination order to follow the cells from top to bottom and left to right at the same height, so that I can predict the sequence.
6. As a photographer starting partway through a Grid, I want earlier cells to remain untouched, so that I can fill only the latter part.
7. As a photographer with an existing Placement in the Grid, I want Batch Fill to skip occupied cells, so that their Originals and crops stay intact.
8. As a photographer comparing layouts, I want to see the specific target cells before confirming, so that I can check the assignment at a glance.
9. As a photographer picking a batch, I want the picker to show the selection count and capacity, so that I know how many Originals will fit.
10. As a photographer with extra candidates, I want selection capped at the available cells, so that the picker accounts for every selected item.
11. As a photographer leaving intentional space, I want to confirm a partial batch, so that I can leave a cell empty.
12. As a photographer mixing stills and motion, I want to select photos and supported clips together, so that I can compose the whole Grid in one pass.
13. As a photographer trying an arrangement, I want to cancel the selection before confirming, so that I can retain the current Composition.
14. As a photographer comparing two arrangements, I want to undo and redo a batch as one edit, so that I can compare the full result.
15. As a photographer continuing through a shoot, I want my Album and browse position preserved, so that I can pick up where I left off.
16. As a photographer fine-tuning a batch, I want to crop and replace any resulting Placement independently, so that I can adjust each cell.
17. As a returning photographer, I want filled cells to reopen with their assigned Originals, so that I can continue the saved edit.
18. As a photographer working offline, I want Batch Fill and Template previews available locally, so that I can compose without a connection.
19. As a photographer choosing a Template, I want its exact aspect ratio, slide count, and photo-slot count up front, so that I can judge its fit for my shoot.
20. As a photographer considering a longer sequence, I want to swipe through every slide before applying the Template, so that I can judge its pacing and ending.
21. As a photographer judging continuity, I want to see artwork move across slide cuts, so that I can see how the composition reads when swiped.
22. As a photographer comparing different layouts, I want to close an example and return to the catalog, so that I can inspect another Template.
23. As a photographer applying a Template, I want matching slide geometry, editable captions and decorations, and empty photo slots, so that I can recreate the example's structure with my own Originals.
24. As a photographer changing a Template, I want to see the full example while my project is intact, so that I can decide whether to replace the Composition.
25. As a photographer changing my mind, I want to cancel the replacement confirmation or restore the prior Composition after applying, so that I can recover my original edit.
26. As a keyboard user, I want labeled controls for selection, confirmation, cancellation and preview navigation, so that I can complete either flow without dragging.
27. As a photographer in a compact window, I want the targets, selection count, and preview controls visible and reachable, so that I can use these workflows at the supported minimum size.

## Implementation Decisions

- Build on the current Grid cell, Photo Library picker, and project history paths. Keep Batch Fill explicitly distinct from single-cell placement and Replace media. Use the existing Photo Library rules for supported and available Originals.
- Derive destinations from the active Grid, starting with the active empty cell and following the current layout's visual reading order. Skip occupied cells. Stop at the end of that Grid and leave all earlier cells untouched.
- Map Originals in selection order, regardless of the Library sort order. Show the intended targets and a selected/available count, cap selection at the available count, and allow confirmation from one item up to that cap. Confirm once through project history. Preserve the Album and browse position. Cancel leaves the Composition untouched.
- Keep resulting Placements accessible through the usual independent crop, replace, and save/reopen workflows.
- Reuse the existing Home swipe Preview and the continuous Composition rendering path for built-in catalog examples. Show every slide and keep its position legible. Count each unique fillable position once, including a frame spanning a cut.
- Use the same Template geometry, cuts, and editable decoration in the finished example and the applied project. Use local sample photos with recorded redistribution rights or original Ritagli media. Applying clears sample Placements. Preserve the approved nine layouts and begin the visual review with Paper Album and Wide to Detail.
- Route Use this template to project creation in the normal catalog and to the existing replacement confirmation in Change template. Preview and canceled replacement leave the existing project intact. Confirmed replacement retains the existing restoration path.
- Use the approved shared patterns for controls, focus, selection context, and compact windows. Preserve the offline Tauri and Canvas 2D architecture. Related editor context is tracked in #13.

## Testing Decisions

- Exercise public workflows in the existing browser suite using synthetic photo and supported video fixtures. Assert visible editor state, saved project behavior, and preview/export results through normal entry points. Reuse the established Grid-cell picker, Album context, template showcase, swipe, and undo/redo scenarios.
- From an empty cell in the middle of an asymmetric Grid, choose Originals in an order different from their Album sort order. Include an occupied cell and an earlier empty cell. Check target mapping before confirmation, the cap, partial fill, rejection of unavailable Originals through the existing picker, and cancellation. Verify the occupied Placement and crop survive untouched.
- Confirm a mixed batch and undo and redo it once each. Check that Album and scroll position remain available on reopening the picker, that each resulting Placement can be edited independently, and that reopening the project preserves the assignments.
- Open a long built-in Template from the catalog and reach its final slide. Check exact metadata, a cross-cut layer counted once, and parity of the example with the applied Composition, including empty slots and editable text and decoration. Check direct Home preview as a regression.
- From Change template, preview and cancel, then separately open the replacement confirmation and cancel it. Finally confirm replacement and exercise the existing restoration path.
- Verify pointer and keyboard paths at the supported minimum window size and visually inspect the rendered editor and catalog. Include offline access. Track installed macOS and Windows WebView verification separately when a platform is unavailable.
- The asset pilot uses the existing Preview and ordered JPEG/MP4 export paths for compositing checks at slide cuts. Its test matrix and review deliverables live in #12.

## Out of Scope

- Batch Fill across separate Grids, across a whole Template, or inside a Decorative Frame.
- Finished examples for Custom Templates.
- Middle-slide insert, delete, duplicate or reorder, and drag snapping.
- Replacement of the asset library pilot specification in #12, full asset acquisition, or promotion of pilot assets into the production catalog before review.

## Further Notes

The SCRL Android benchmark demonstrated a two-photo fill in one asymmetric Grid and finished swipeable Template examples. Ritagli's selection order, capacity, undo, and replacement confirmation are product decisions for its desktop workflow. Use original Ritagli compositions and artwork with recorded provenance.

## Implementation tickets

- [Ticket 01](issues/01-grid-batch-fill.md)
- [Ticket 02](issues/02-preview-built-in-templates.md)
- [Ticket 03](issues/03-preview-before-template-replacement.md)

## Comments

Implemented tickets 01, 02, and 03 on [codex/ritagli-spec-17](https://github.com/BluHal/ritagli/tree/codex/ritagli-spec-17), based on the editor-stability branch.

The production build, 40 browser WebKit workflows, nine project tests, and six Rust tests passed. The browser workflows use synthetic Originals and include offline and 760 × 600 checks. An isolated macOS release bundle exercised catalog navigation, Batch Fill with undo/redo and preserved saved crops, and Change template with confirmation, cancellation, and restoration.

The Decorative Frame pilot remains tracked in #12.

The compact Windows x64 NSIS build passed native UI Automation in WebView2 for catalog preview, ordered Batch Fill and undo/redo, and Template replacement, cancellation, and restoration. [Installed Windows run](https://github.com/BluHal/ritagli/actions/runs/45971408503)

[Original GitHub record](https://github.com/BluHal/ritagli/issues/17)
