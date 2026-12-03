# Ritagli design direction

**Status — approved product direction for the redesign.** The acceptance criteria below translate the agreed direction into observable behavior. The [product context](PRODUCT.md) defines the audience and product constraints. The [Product Brief](docs/PRODUCT_BRIEF.md) specifies behavior and catalogs. The [design review](DESIGN-REVIEW.md) records the beta evidence and the proposals considered during the discussion.

## Identity

Ritagli is an offline carousel editor and a standalone Library for local photos and video. A photographer can import and organize a whole shoot, then compose a story from it over several projects. Someone with a finished selection can begin composing immediately. The creative center is a continuous horizontal composition that can carry photographs, captions, and other layers across slide cuts.

The visual direction is a dark editorial worktable. The interface is quiet and precise, with a neutral surround for judging photographs. Let large images, the rhythm of a sequence, and the treatment of the artwork provide character. Paper Album can show layered prints and handwriting. A photo-led carousel should feel equally at home with the same editor chrome.

## Product structure

| Area | Primary job |
| --- | --- |
| **Home** | Explain the product on a fresh install and help returning users resume. Show a finished Paper Album sequence and a quieter photo-led example. Make **Import** and **New carousel** easy to find. When projects exist, give recent work a direct resume action and a recognizable thumbnail of the actual composition. |
| **Library** | Import by reference, inspect the collection, and manage albums without opening a project. An album can serve several carousels. Album membership does not determine which media is placed in any one composition. |
| **Projects** | Find and reopen saved work. Keep project duplication and file transfer distinct from saving and applying custom templates. |
| **New carousel** | Start blank or choose a built-in or custom template. Home also provides a direct route to browse the catalog. **Home**, **Library**, and **Projects** are the standing global destinations. |
| **Editor** | Work on one project. Browse the full Library or an album beside the canvas and place media directly. The per-project shortlist is retired. |
| **Preview and Export** | Preview shows how the carousel swipes once posted. Close it to return to the same editor position and selection. Export goes straight to the folder picker and reports the result after writing. |

## Shared interaction and visual rules

- **Keep the user's place.** Preserve the active frame or grid cell when choosing or importing media for it. Reopen the picker in the same Album or full Photo Library scope, with the same filters, sort, and browse position. Replacing an Original preserves the Placement's geometry, stacking, styling, and crop. On a compact window, keep one auxiliary work panel open at a time and preserve its state when the user switches panels.
- **Keep command locations predictable.** Add stays reachable while an element is selected. Contextual commands identify the active target. A drag in normal frame selection moves the frame. A labeled mode makes it clear when a drag moves media inside its frame. Done applies the draft as one undoable edit. Escape discards it and restores selection focus.
- **Give the composition room.** Keep the canvas continuous and show cuts on demand. Use a compact position indicator with the slide count and jump targets. Reserve the workspace for editing and keep the swipe preview read-only.
- **Give actions and states a consistent meaning.** Use shared patterns for primary and secondary actions, selection, keyboard focus, warnings, and errors across Home, Library, Projects, and the editor. Distinguish states with label, shape, or icon as well as color. Buttons, menus, and pickers should offer the same cues when they do the same job.
- **Operational feedback.** Report relinking, export, and save failures in dismissible notices over the workspace. Show source scanning failures in the import review, where the user can dismiss the failed review and choose another source. Routine autosaves stay quiet. Export confirmation identifies the destination and includes Reveal folder.
- **Numeric fields.** Use a single underline and right-aligned tabular numerals. Keep direct entry and stepping with the Up and Down arrow keys. Highlight the underline and show a visible outline for keyboard focus.
- **Keep movement tied to the task.** Dragging tracks input directly. Panel and mode changes should make the new context and focus apparent. Swipe movement should preserve the relationship between neighboring slides. Reduced motion should preserve the same navigation and feedback.
- **Keep recovery in the Library and editor.** Unavailable originals disappear from normal placement choices. Their references, album memberships, and existing placements remain recoverable. When the medium cannot render, preview and export show the underlying composition. Recovery cues belong to the editor and Library.
- **Make intentional blank space possible.** The folder picker is the first export step. Empty frames, intentionally empty slides, and unavailable originals do not trigger export review or confirmation. Report the actual save result and offer a way to reveal the destination.

## Project editor

- **Project header.** While editing, the project header takes the place of global navigation. The Projects button, editable name, slide format, and project menu sit on the left. Add stays in the right-hand command group with Undo and Redo, panel toggles, Preview, and the primary Export action. Add offers Media, Text, Sticker, Frame, and Grid. Opening or dismissing it preserves the selection. Inserting selects the new element.
- **Slide format.** The format control opens a draft popover anchored to the header. Proportional rectangles show the presets, and width and height fields appear for Custom. The canvas previews the draft with slide cuts visible by default. Apply format commits one undoable edit. Cancel or Escape restores the original format and canvas position and returns focus to the format control.
- **Position controls.** Directly below the continuous canvas, previous and next flank a picker that shows the current slide and total and can jump directly to any slide. Add slide sits alongside them. Show cuts and Fit entire carousel sit at the opposite end. Selection, insertion, and draft editing keep this row at a fixed height and position.
- **Contextual editing.** Anchor common commands to the selected element when the canvas has room. Empty frames and grid cells offer Choose media. Placed media offers Adjust and replacement commands. Text offers direct editing, stickers offer rotation, and grids open their layout settings. Properties always offers the selected target’s commands and precision controls. Reframe and Crop open in Properties and show Reset, Cancel, and Done alongside the controls for the current draft.
- **Optional panels.** Photos opens the Photo Library on the left. Properties, Layers, and Fill share the area on the right. At compact widths (960 px and below), panel toggles show icons with accessible names, and the editor shows at most one side panel at a time. Switching panels preserves the selection, current album, filters, and scroll position.

## Acceptance criteria

| Scenario | Observable result |
| --- | --- |
| First launch and return | Home shows the finished Paper Album and photo-led example with direct import and creation actions. After a carousel is saved, Home offers a direct resume action with artwork from that project. The global Library can be opened and used with no project open. |
| Import part of a shoot | From Import, choose photos or clips from a selected folder, then register selected items or all supported items shown. Library only, an existing album, and a newly named album are valid destinations. Originals remain on disk at their existing paths. |
| Reimport into another album | Import 30 of 50 files, then import all 50 into an album. The first 30 references are reused, 20 new references are registered, and the album contains all 50. A previously registered item can join another album without another Library entry. |
| Reuse an album across projects | Browse one 50-item album from two separate projects. Place different subsets in each by clicking or dragging, without a separate selection step. The album still contains all 50 items. Returning to the browser for another placement preserves the album and browse position. |
| Import during placement | Open an empty frame or grid cell in a project with no usable media. Import available media and return to the same target to place it. Canceling the import returns to the original context. |
| Temporary loss of originals | Disconnect a source folder or drive containing photo and video originals already placed in a project. They are unavailable for new placements, existing album memberships and edits remain, and relinking or restoring the source makes the original placements render again. |
| Compose and crop | Select a frame and reach Add without clearing the selection first. Drag the selected frame in normal mode. Enter the media adjustment mode using a labeled control. Escape restores the prior crop and Done commits one undoable change, with the frame itself fixed during the adjustment. |
| Work at minimum window size | At 760 × 600, switch between Photos and Properties, Layers, or Fill with the current target and browsing position intact. Add, Preview, Export, slide navigation, and the active mode exit remain reachable. Focus stays visible as the draft or panel changes. |
| Preview a seam and return | Open Preview while working on slide 3 and swipe past slide 4. The preview shows one slide at rest and the neighboring slide during movement. It offers no editing controls. Closing it restores the position and selection from before Preview opened. |
| Export a deliberately sparse carousel | Export a project with a blank slide, an unfilled frame, and an unavailable original. The first step is the folder picker. One numbered file per slide is written in order. Output and preview show the same composition, including any frame styling, with no editor overlays or missing-media markers. An unavailable clip contributes no motion. |
| Confirm delivery | A successful export identifies the destination and offers a way to reveal it in the file manager. A write failure reports the error instead of reporting success. Complete the same flow offline. |

Use synthetic fixtures for the workflow checks and verify the redesign in the macOS and Windows desktop WebViews. Include a layered Paper Album and a photo-led composition when reviewing the common visual system. Historical beta results are recorded separately. [Desktop validation](docs/DESKTOP_VALIDATION.md)

## Boundaries and decisions still open

- Typography remains a major design decision. Evaluate editorial headings and working text at actual desktop sizes, including the minimum window. Typeface, scale, weights, and the exact palette remain open. The numerical proposals in the review are exploration inputs.
- The placement of individual commands, responsive transitions, and the detailed visual design of the shared components remain open within the interaction rules above.
- The [desktop stack decision](docs/adr/0001-desktop-stack.md) still governs the macOS and Windows implementation. The redesign introduces no new architecture choice. Direct Instagram publishing remains a later milestone, with local preview and export available offline.

## Public homepage and wordmark

The public homepage carries the slate worktable, ivory type, and mint actions into a compact editorial introduction. Its masthead pairs the original cut-paper symbol with a custom, hand-spaced serif Ritagli wordmark.

Let the finished Paper Album span the full viewport width. The five slides come from Ritagli’s built-in Apollo 11 showcase and reveal how a photograph continues across a slide cut. Horizontal trackpad gestures, touch swipes, and keyboard scrolling move the strip within its own frame. A vertical mouse wheel over the strip moves it sideways while there are slides in that direction. The page can scroll normally outside the strip and at its limits. The strip follows input directly, including with reduced motion. Follow the sequence immediately with a capture of the real editor showing the same composition.

Give the side-by-side comparator the largest capture in the Photo Library section. Show how synchronized zoom and pan support Shortlist choices during Album review. Use separate captures for browsing an Album and opening its Shortlist in the editor’s photo picker.

The release section communicates current availability. The notarized public beta for Apple silicon Macs is in preparation, with Windows planned for later.

The [approved strip concept](.impeccable/mocks/decision/strip.webp) guided the layout. Desktop and mobile previews verified the layout and horizontal navigation.
