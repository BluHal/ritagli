# Ritagli desktop beta

**Status:** ready-for-agent

## Problem Statement

Ritagli's desktop alpha can import photos, compose an Instagram carousel, and export JPEGs. The workflow depends on discovering separate controls and making a Project Selection before filling a Template. The editor also makes it hard to see the carousel as one piece, adjust the contents of a frame independently, and give a project the character of a handmade album. A photographer needs to open the app, find a useful starting point, work directly on the page, and trust that their saved project, preview, and exported slides agree.

## Solution

Ship the first locally verified beta of Ritagli on macOS. Windows remains a desktop target with a separate installed-build validation milestone. Open on a dark, editorial Home with recent projects and a Template showcase led by Paper Album. Let people browse a finished example, create an editable project from it, and compose photos, video, text, frames, stickers, and Grids on a continuous horizontal canvas. Keep editing and saving local. Export the finished carousel in order with JPEG for static slides and MP4 for slides that contain video.

## User Stories

1. As a photographer returning to Ritagli, I want Home to show my recent projects, so that I can resume a carousel quickly.
2. As a first-time user, I want a direct route to the Photo Library and import, so that I can bring together media stored in different folders.
3. As a photographer looking for ideas, I want Paper Album featured beside a photo-led example with fewer decorations, so that I can see the range of the editor.
4. As a photographer browsing Templates, I want to see the aspect ratio, slide count, and slot count, so that I can judge what suits my shoot.
5. As a photographer choosing a Template, I want to swipe through a finished example, so that I can see how its images and details work together.
6. As a photographer ready to start, I want choosing a Template to open a new project with empty media slots and editable design elements, so that I can use my own material right away.
7. As a photographer with a specific layout in mind, I want to start with a blank canvas, so that I can arrange the project from scratch.
8. As a photographer editing a project, I want approximately the first two slides in view at a usable scale, so that I can judge the first transition while working.
9. As a photographer building across slides, I want the Composition to appear as one continuous image, so that I can place elements freely across slide boundaries.
10. As a photographer checking the sequence, I want to fit the entire carousel on screen, so that I can judge the visual rhythm.
11. As a photographer preparing an export, I want to reveal and hide the slide cuts, so that I can check where a cut passes through a photo or caption.
12. As a photographer using a desktop workspace, I want a dark interface with clear selected states and recognizable controls, so that I can focus on the album.
13. As a photographer focused on the page, I want the Photo Library panel to start closed and open when needed, so that the canvas gets the available space.
14. As a photographer browsing a shoot, I want import by file or folder, favorites, albums, and search to stay available, so that I can work with my existing Photo Library.
15. As a photographer with many images, I want an optional saved Project Selection, so that I can narrow the candidates for a carousel.
16. As a photographer filling a Template, I want to drag a photo or clip from the Photo Library into a slot, so that I can place it quickly.
17. As a photographer filling a Template via clicks, I want to pick from the library after clicking an empty slot, so that I can place media without dragging or building a Project Selection first.
18. As a photographer adding a loose print or clip, I want Media to place my choice directly on the canvas, so that I can compose freely.
19. As a photographer planning the layout first, I want Frame to insert an empty frame in my chosen style, so that I can arrange it before choosing media.
20. As a photographer adding an element, I want it selected immediately, so that I can edit it in the same step.
21. As a photographer working without a selection, I want the bottom toolbar to show Media, Text, Sticker, Frame, and Grid, so that I know how to add each kind of element.
22. As a photographer editing an element, I want that toolbar to show actions relevant to the selection, so that I can find controls without moving around the editor.
23. As a photographer choosing an option such as a crop ratio, media item, or grid layout, I want the toolbar to expand in place, so that I can keep the Composition in view.
24. As a photographer positioning a frame, I want to move, resize, and rotate it directly on the canvas, so that I can see the placement while I work.
25. As a photographer scaling a photo or clip, I want its original proportions preserved and overflow clipped, so that the subject stays undistorted.
26. As a photographer fine-tuning framing, I want to click an already selected filled frame or Grid cell again and drag its contents, so that I can move the media while the frame stays fixed.
27. As a photographer cropping by eye, I want eight handles on the media itself, so that I can set the visible source area without resizing the outer frame.
28. As a photographer choosing a standard crop, I want illustrated presets for 1:1, 2:3, 3:4, 4:3, 4:5, 9:16, and 16:9, so that I can recognize and apply the shape at a glance.
29. As a photographer comparing two shots, I want to replace the current media while retaining the frame's position, size, rotation, order, border, and crop treatment, so that I can try another image without rebuilding the layout.
30. As a photographer refining a print, I want to change its border, duplicate it, or delete it, so that I can edit the page once it is assembled.
31. As a photographer annotating the album, I want Text to put the caret on the canvas at insertion, so that I can start writing immediately.
32. As a photographer styling a caption, I want quick styles and controls for font, alignment, size, position, opacity, and color, so that I can make a date, title, or note fit the page.
33. As a photographer decorating a page, I want original tape, photo corners, labels, paper scraps, and pen marks that I can move, turn, resize, or remove, so that I can give the album character.
34. As a photographer making a collage, I want the 26 regular and asymmetric Grid layouts from the prototype references, so that I can choose an arrangement suited to my images.
35. As a photographer filling a Grid, I want to pick, drag in, replace, reframe, and crop media independently in each cell, so that each part of the collage can show a different subject or clip.
36. As a photographer moving a collage, I want to move and resize a Grid as a group, so that its arrangement stays together.
37. As a photographer adjusting a collage, I want to drag its dividers and set the gap width, so that I can give particular images more room.
38. As a photographer trying another Grid layout, I want placed media to follow the cell order, so that I can compare layouts without refilling all the cells.
39. As a photographer managing overlapping elements, I want a dedicated Layers button beside the toolbar, so that I can locate, select, and reorder layers without trying to click through overlaps.
40. As a photographer experimenting with a Composition, I want Undo and Redo arrows that treat continuous drags as single edits, so that I can backtrack predictably.
41. As a photographer planning the output, I want a project-wide choice of 4:5, 3:4, 9:16, 1:1, or Custom, so that I can use the right slide shape.
42. As a photographer changing a composed project, I want to preview the new format with placement, scale, and crop retained, so that I can see how the cuts change before applying it.
43. As a photographer adjusting the story length, I want to add and remove slides at the end without reflowing earlier slides, so that I can extend or shorten the carousel safely.
44. As a photographer comparing Templates, I want to keep my Project Selection and restore the old Composition after a template switch, so that I can try a different layout.
45. As a photographer reopening a project, I want autosave to restore its Composition and placed media, so that I can pick up where I left off.
46. As a photographer using a project from the alpha, I want its images and layout to survive the beta upgrade, so that I can keep working.
47. As a photographer revisiting a finished layout, I want to save it as a Custom Template with empty media slots, so that I can reuse the layout for a different shoot.
48. As a photographer reusing a Custom Template, I want existing captions, decorations, and their placement to remain editable, so that I can adapt them in place.
49. As a photographer iterating on the same album, I want to duplicate the project with its media already placed, so that I can try a separate version.
50. As a photographer checking the final look, I want a dedicated preview with one resting slide and neighboring slides visible during a swipe, so that I can inspect transitions before export.
51. As a photographer exporting a mixed Composition, I want one correctly numbered file for every slide in a folder I choose, so that I can select the finished carousel in order.
52. As a photographer exporting motion, I want an MP4 for each slide containing video and a JPEG for each static slide, so that photo and video can appear together in the carousel.
53. As a photographer exporting a designed page, I want text, stickers, layers, and crops to match the preview in the output, so that what I share looks like what I composed.
54. As a photographer with intentionally empty slots, I want a warning I can proceed past, so that I can export the Composition as designed.
55. As a photographer with moved source files, I want Ritagli to identify and relink missing originals used by the Composition, so that I can restore accurate previews and exports.
56. As a macOS or Windows user, I want an installable beta that imports, plays, saves, and exports locally, so that I can use the editor without an internet connection.
57. As a photographer setting the page material, I want to apply colors and textures to the carousel, a slide, or an empty slot, so that I can create a consistent paper background across the cuts.

## Implementation Decisions

- Keep the existing desktop architecture described in the desktop stack ADR. Tauri provides the installable macOS and Windows app and the native filesystem boundary. Use the existing TypeScript workflow and Canvas 2D renderer as the starting point. Keep authoring, autosave, and export local, with editable state separate from the rendered output.
- Treat the approved POC as the interaction and art-direction reference. Use the default Workbench layout as a starting point for the beta shell. The three-way prototype switcher is evaluation tooling. The design uses an editorial dark workspace, clear selection outlines, a copper accent for key actions, and paper and print details concentrated in the album and its examples. Use original or appropriately licensed sample assets that work offline.
- Keep the original built-in catalog, with Paper Album as the Home example and a quieter photo-led Template beside it. Paper Album demonstrates layered photos, captions, stickers, and continuity across cuts. Viewing the filled example is read-only. Choosing Use this template creates an independent, autosaved project with editable frames, captions, labels, and stickers.
- Retain Photo Library behavior for existing photos and extend import, thumbnail and preview handling, file references, and missing-original reporting to supported video. Preserve existing favorites, albums, search, sort, and relink workflows. Position the optional library panel beside the editor and start it closed. Placing media from the expanded toolbar or library works without a Project Selection. Changes to a Project Selection preserve previously placed media.
- Keep one continuous coordinate space for the Composition. Hide cuts by default, reveal them on demand, and omit editor guides from preview and export. Keep the project format separate from crop ratios. Project format preview updates page bounds and cuts while preserving placement, scale, and crop. Applying a new format is one undoable edit. Resolve valid custom dimensions consistently between preview and export and keep aspect handling well-defined for legacy projects.
- Keep the bottom-centered contextual toolbar and the separate Layers button in stable positions. Expand the toolbar in place for media selection, frame styles, crop presets, Grid layout and spacing, text styling, and project format. Use a dedicated carousel preview. Retain direct gestures for moving the selected element, resizing proportionally, and rotating it. Selection affordances vary by element type.
- Separate frame geometry from the media assigned to it and from the source crop and reframing state. Clicking an already selected filled frame or cell enters reframing. Crop presents eight media handles and seven outlined ratio diagrams. Preview and output clip overflow while preserving source proportions. Replacing media retains geometry, border, stack position, and crop treatment. Reapply a named crop ratio on the replacement source while retaining its relative framing where possible.
- Model a Grid as a movable and resizable group with editable dividers and gaps and independent media assignments and crop settings per cell. Use the 26 reference layouts. When changing layouts, map media in cell order and preserve temporarily hidden assignments so switching back can recover them. Layer stacking treats the Grid as a group.
- Use one ordered layer stack for the Composition. Select and reorder layers from the Layers panel, support explicit forward and backward actions, and keep selection and canvas stacking consistent. Treat drag, rotate, crop, divider, layout, replacement, and format operations as undoable edits at user gesture boundaries. Text entry stays separate from destructive canvas shortcuts.
- Save Custom Templates as snapshots that preserve layout, text, decoration, fills, and cut-spanning geometry. New projects from Templates start with empty photo and video slots. Duplicating a project is the path for copying media assignments as well. Keep the existing template-switch recovery behavior.
- Extend project serialization in a backward-compatible way. Load existing snapshots and transferable project files with the semantics they already had. Keep storing original media by reference and keep autosave and relinking recoverable. Use synthetic fixtures for tests and keep user media, thumbnail caches, project data, and exported files outside the repository.
- Share composition geometry, cropping, layer ordering, and fills between the editor, preview, and render pipeline. Export with original source media at one project-wide aspect ratio. Use 1080 × 1350, 1080 × 1440, 1080 × 1920, and 1080 × 1080 for the four standard project formats and respect the chosen Custom ratio. Render static slides as JPEG and slides containing video as MP4, with graphic layers composited above or alongside the media as authored. Name files in slide order with zero-padded numbers and the matching extension. Preserve the existing empty-slot warning and missing-source recovery, and report write or encoding failures.
- Select the video format and playback and encoding strategy during implementation against the macOS and Windows validation targets. Document what input clips are supported and how playback behaves when videos of different lengths share a slide. Validate the chosen behavior with synthetic fixtures.

## Testing Decisions

- Use the production editor workflow as the main automated test seam. Extend the existing Playwright desktop-bridge workflow with a synthetic Paper Album example and original-resolution photo and video fixtures. Exercise Home, create, place, edit, undo and redo, autosave, reopen, preview, and export through the same entry points a user uses.
- Compare user-visible behavior and decoded output. Check slide order, per-slide file types and dimensions, scene crops and overlay stacking, and continuity across a cut. For motion, compare equivalent preview and MP4 frames at known positions with a tolerance appropriate for encoding. The existing Portrait workflow and Monthly seam comparison are prior art.
- Add focused coverage at existing project and render boundaries only for behavior that is difficult to observe reliably through the editor. Examples include compatibility with saved alpha projects, preservation of media and crop on replacement and layout switches, and exact crop or aspect geometry. Use the existing native filesystem tests for import, relinking, autosave, and safe output behavior.
- Gate the first beta on an installed macOS build tested with isolated data and synthetic files. Repeat the installed-build checks on Windows when a Windows environment is available and record that result before declaring Windows verified. Test opening an alpha project, native file and folder import and relinking, real video playback and mixed JPEG/MP4 export, and continuity and responsiveness on the existing large-library and Monthly stress workflows. Keep documented platform results distinct from Playwright results.

## Out of Scope

- Direct Instagram publishing, Meta sign-in, publishing permissions, and temporary hosting. This is a follow-on after editor, preview, and local JPEG/MP4 export work.
- Ritagli accounts, cloud sync, a community Template feed, and direct sharing of Custom Templates through an online service.
- Expanded sticker packs sourced online, RAW development, advanced photo adjustments, and advanced video timeline and audio editing.
- Replacing the installed desktop application with the POC web page, shipping the POC variant switcher, or reproducing another app's interface or third-party Template artwork.

## Further Notes

- The accepted browser prototype is preserved locally on `prototype/ritagli-beta` at `e6d532e`. It captures the dark interface, Paper Album entry flow, continuous canvas, independent reframing and cropping, contextual toolbar, Grid layouts, and layer stack.
- The Product Brief, glossary, Template reference notes, and desktop stack ADR provide supporting product and engineering context. Native Windows validation is still pending in the alpha baseline.
- The beta shares its local rendering output with the later Instagram publishing flow. Keep publication eligibility and remote transfer outside beta acceptance so the editor and export can be verified fully offline.
