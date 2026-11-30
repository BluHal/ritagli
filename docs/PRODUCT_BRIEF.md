# Product Brief

This brief describes the approved product behavior. See the [design direction](../DESIGN.md) for shared interaction rules and acceptance criteria and the [desktop validation](DESKTOP_VALIDATION.md) for evidence from the beta.

## Goal

Build an installable carousel editor for macOS and Windows with offline editing and local export. The primary user develops camera photos before importing them. A desktop workspace gives them room to review a full shoot, choose what to publish, and compose a continuous Instagram carousel. Offer direct Instagram publishing from a project when online. Ritagli accounts, cloud sync, RAW development, and photo adjustments beyond cropping are outside the initial scope.

## Navigation and Home

Home, Library, and Projects are global destinations. The editor is the workspace for one open project. New carousel starts a blank project or opens the built-in and custom template catalog. Provide direct access to the catalog from Home.

Home gives returning users a direct way to resume a recent project with a recognizable thumbnail of their work. The Photo Library is also useful without an open project, for reviewing and organizing shoots stored across folders.

Let users swipe through a finished example from the Home template showcase or any built-in template in the catalog. Show the aspect ratio, slide count, and number of photo slots, counting a slot that crosses a cut once. Use sample photos and captions to show how the slides work together. When the user chooses Use this template, create a project with matching geometry, editable text and decorations, and empty photo slots. Use the same preview when browsing built-in templates from Change template. Ask for confirmation before replacing the existing composition.

Feature Paper Album as the lead example on Home, alongside a photo-led layout with fewer decorative elements. Paper Album should show the range of a handmade album through a connected sequence of photos, captions, and stickers. Vary the density across slides and carry selected images across slide boundaries.

## Visual direction

Use a dark editorial workspace with a neutral editor. Apply common action, selection, focus, and feedback rules throughout the app. Let the photographs and compositions carry the visual character, especially in the examples on Home.

## Primary workflow

1. Review an imported shoot in the Photo Library and organize it into albums as needed. Users with media already chosen can start in the editor and import when they need to place it.
2. Start with a blank canvas or browse the template catalog. Show the aspect ratio, slide count, and number of photo slots on each template preview.
3. Open the Photo Library beside the canvas when needed. Keep the library panel hidden by default. Browse the full collection or choose an album, and preserve that browse context between placements.
4. Place media directly by dragging it into a slot or opening the picker from the slot. Both paths are available when the project opens. Click a filled frame to select it and show its editing actions.
5. Refine the composition. Use Preview when needed to check how the carousel swipes, and export the slides directly to disk. Instagram publishing is a later milestone.

## Photo library

- Accept JPEG and PNG files and [supported MP4 clips](VIDEO.md) from file pickers or Finder and File Explorer drag and drop. Find supported media in selected folders recursively. Show the candidates before import, and let the user select individual items or import all supported items shown from the chosen source.
- Offer Library only, an existing album, or a new named album as the destination. Show which candidates are already in the Library or the destination album. Reuse existing entries when an original is already registered and add its album membership when requested.
- Store file references and generated thumbnails. Originals stay at their existing paths, and Ritagli uses available originals for rendering.
- Provide filename search, favorites, sorting by file modification date or name, zoomable thumbnails, albums, and a large preview with arrow-key navigation. An item can belong to more than one album. Removing it from an album leaves its Library entry and placements intact.
- Review the photos in an Album and build a reusable Shortlist. Save the current photo and choices, mark new arrivals, and provide keyboard access to every review and comparison action. Both the Library and the editor can browse either the Shortlist or the full Album.
- Copy selected original photos from the Library, an Album, or a Shortlist. The Shortlist view can also copy the entire Shortlist. Create a new named folder inside the chosen destination, report unavailable originals, and open the copy folder in the system file manager for sharing.
- Offer review of incoming photos when importing to an Album. Completing the review registers every reviewed photo in the Photo Library and adds the chosen photos to the Album and its Shortlist. Canceling leaves the staged import unapplied. Clips use the regular import flow.
- Group nearby, visually similar photos into Photo Stacks when local analysis is available. Keep individual review available while analysis runs. Compare two frames with synchronized zoom and pan, and choose any number of photos from the stack.
- Show unavailable originals in a recovery context and exclude them from normal placement choices. Retain their Library entries, album memberships, and placements through an unavailable-file check. Offer folder relinking. If the original becomes available again, the existing placement can render with its saved geometry and crop.

## Projects and editing

- Provide Undo and Redo arrow buttons in the editor to step backward and forward through project edits. Treat a continuous edit gesture, such as dragging an element, as one change.
- Offer 4:5, 3:4, 9:16, 1:1, and Custom aspect ratios in the project properties. The selected ratio applies to each slide in the project. Preview changes to an existing project’s ratio before applying them. Keep each element’s placement, scale, and crop while the canvas and slide cuts change. Applying the change is undoable.
- Show saved carousels in a Projects view. Autosave the project and composition so users can reopen their work. Support project duplication for reusing edited layouts.
- Offer a basic transferable project file as a lower priority. It stores edits and photo references. The receiving computer can relink the separately available originals.
- Show the carousel as one continuous horizontal composition in the editor, with no gaps or visible dividers between slides in the default view. A photo or texture can span a slide boundary. On first opening a project, frame the first two slides together at a workable scale, or the single slide if there is only one. Provide compact slide-position navigation with direct jump targets, a Fit Entire Carousel action, and a Show Cuts toggle. Keep the cut guides hidden by default and omit them from previews and rendered output. Slice the composition into individual slides for export and publishing.
- Keep Add reachable with or without a selected element. Its actions are Media, Text, Sticker, Frame, and Grid. Media accepts photos and video. Select each newly inserted element and show contextual commands that identify the target.
- Let users move selected elements directly on the canvas. Show handles for resizing and rotation. Dragging a selected frame in the normal editor moves the frame. Use an explicit, keyboard-reachable command to reframe or crop media inside the fixed frame. A double-click on a filled frame or cell can provide a shortcut. Show eight handles for Crop and illustrated presets for 1:1, 2:3, 3:4, 4:3, 4:5, 9:16, and 16:9. Done applies the draft adjustment as one undoable change. Escape discards the draft adjustment and returns to the selection.
- Snap unrotated grids, directly placed media, and frames to slide edges and centerlines during canvas move and resize gestures, even when slide cuts are hidden. Show temporary alignment guides while snapping is active. Continuing to drag beyond the release distance lets the layer cross a slide edge.
- Media inserts the chosen photo or video directly on the canvas. Frame offers a plain frame and the Retro cameras collection. Insert the chosen frame before filling its opening.
- Text enters direct editing mode on the canvas immediately after insertion. Offer quick styles for handwritten notes, labels, and titles. Text editing commands include font, alignment, size, position, opacity, and color.
- Include a small original sticker set for Paper Album: paper tape, photo corners, place and date labels, paper scraps, and pen marks. Let users move, rotate, and resize each sticker on the canvas. Expand the collection later with externally sourced stickers licensed for redistribution.
- Offer grid presets with regular and asymmetric arrangements. Insert a grid as a group of frames with independently editable photo or video content in every cell. Let users move and resize the group, change its layout, adjust the gap width, and drag the dividers directly on the canvas to change cell sizes.
- Offer Batch Fill from an empty grid cell alongside single-cell placement. Assign items from the Photo Library in selection order, starting at the active cell and continuing from top to bottom and left to right at the same height. Skip occupied cells and stop at the end of the grid. Show the target cells and the number of available places before confirming. Allow up to that many photos and supported clips in one selection, including partial fills. Apply the batch as one undoable edit and preserve the album and browse position.
- Let users move, resize, rotate, layer, duplicate, and delete a selected photo frame, and edit its border. Keep the source aspect ratio when scaling media. Crop overflow at canvas and frame boundaries. Cropping adjusts the visible area inside the frame. Replace Photo opens the photo picker and changes only the photo reference, preserving the frame geometry, layer position, border, and crop settings.
- Treat the applied template as an editable starting point. Keep its frames, captions, labels, and stickers editable in the new project. Allow adding, moving, resizing, and removing frames and stickers, editing titles and captions, and changing simple borders and fills.
- Let users save an edited composition as a custom template that can start a new project. Open new projects with empty photo slots while preserving frame geometry, including frames spanning slide boundaries. Preserve existing text and its placement as editable content. Duplicate a project to reuse its composition with the placed photos.
- Changing the template from within a project asks for confirmation and opens the new layout with empty slots. Keep the full catalog available and allow the user to restore the prior composition. Allow adding blank slides at the end and removing slides from the end without reflowing earlier slides.
- Provide a layer stack that selects items on the canvas and supports reordering, bringing layers forward, sending them backward, and pressing Delete to remove the selected layer. The contextual trash control removes the selected layer and supports Undo.

## Built-in templates

Build nine original layouts. Start the art direction review with Paper Album and Wide to Detail. The initial art direction, including Monthly, can be refined after trying it with real photos.

| Template | Aspect ratio | Slides | Photo slots | Composition |
| --- | --- | ---: | ---: | --- |
| Portrait | 4:5 | 4 | 4 | One large shot per slide with alternating margins |
| Magazine | 4:5 | 5 | 6 | Title cover, large photos, and paired details |
| Diptychs | 1:1 | 4 | 8 | Two images per slide for visual pairings |
| Travel Journal | 4:5 | 6 | 8 | Place and date on the opening, followed by wide views and details |
| Contact Sheet | 4:5 | 5 | 10 | Small bordered sequences alternating with larger shots |
| Paper Album | 4:5 | 5 | 9 | Overlapping photos, paper background, and short captions |
| Wide to Detail | 4:5 | 5 | 7 | Wide opening scene followed by progressively tighter views |
| Photo Dump | 4:5 | 7 | 14 | Dense collage with varied photo sizes and cross-slide transitions |
| Monthly | 4:5 | 8 | 20 | Four weeks with five photos each, arranged as two photos on one slide and three on the next |

Monthly shows an editable month title on the first slide and editable week labels. The standard slide controls let users extend a month when needed.

The bundled catalog also includes Travel Collage, a 14-slide layout with 19 photo slots, and 12 single-slide layouts. These use editable frames with empty photo slots.

Torn Postcards is an original 4:5 layout with four slides and six photo slots. It combines full-height photos that overlap across slide cuts with two inset photos. Use the Border style control to apply torn paper to selected sides or a perforated stamp edge to all four sides of a plain frame. Border color and width also apply to these styles.

## Colors and textures

Offer a built-in color palette, a custom color picker, and eight textures with adjustable intensity. A user can fill the whole carousel, one slide, or an empty photo slot. A carousel-wide background should continue across slide boundaries. A color or texture applied inside a slot is part of the composition and appears in preview and export.

| Texture | Visual direction |
| --- | --- |
| Cotton paper | Soft matte fibers |
| Recycled paper | Fine, scattered flecks |
| Linen | Subtle woven grain |
| Film grain | Fine monochrome grain |
| Matte plaster | Low-contrast trowel marks |
| Light watercolor | Soft, diffuse wash |
| Matte brushed steel | Muted metal with a fine directional grain |
| Brutalist concrete | Raw, board-formed gray concrete with small pores and faint formwork lines |

Use Pinterest for texture references and record any access limits. The public guides below inform the material direction. Individual texture pins were unavailable during planning. Create original assets or use assets licensed for redistribution, with the source and license recorded beside them. [Pinterest surface textures](https://guide.pinterest.com/home-decor/modern-wall-textures/) · [Pinterest watercolor ideas](https://guide.pinterest.com/diy-and-crafts/watercolor-easter-card-ideas/) · [Pinterest metal finishes](https://guide.pinterest.com/home-decor/list-of-metals-and-their-colors/)

## Preview and export

- Preview is a read-only simulation of the horizontal swipe of an Instagram carousel. One slide rests in view at a time, with neighboring slides visible during the transition. Support pointer dragging, trackpad scrolling, and arrow keys. Open at the current slide and return to the original editor position and selection on close.
- Export opens the folder picker directly. Write one file per slide, left to right with zero-padded filenames. Write JPEG for a static slide and silent MP4 for a slide with playable video. Composite the slide’s photos, text, stickers, and other layers into its output. Use 1080 × 1350 px for 4:5, 1080 × 1440 px for 3:4, 1080 × 1920 px for 9:16, and 1080 × 1080 px for 1:1. Use the project’s custom aspect ratio when Custom is selected. Use the same composition geometry and fills in preview and export.
- In a 9:16 project, **Export for Stories** appears under Export options. Preview the portrait sequence with manual navigation or automatic playback, then choose a local folder. Write one numbered, silent 1080 × 1920 MP4 per slide, each four seconds long. The first clip shows the first slide. Each later clip starts on the preceding slide and pans to its own slide over 0.7 seconds. Use the opening frame of placed videos in the Stories preview and output.
- Empty frames and unavailable originals render as the underlying composition in preview and output. Export proceeds without a review or confirmation for either condition. Editor guides and recovery indicators stay out of rendered slides. Report the destination and result after writing, make the folder easy to reveal, and report actual write failures.

## Instagram publishing

Add direct publishing after the editor, carousel preview, and local JPEG and MP4 export are working. Use the same slide rendering for local export and publishing.

- Publish the rendered slides in project order as one Instagram carousel through Meta's official Content Publishing API. Support photo-only, video-only, and mixed carousels.
- Connect an eligible Instagram professional account and request its publishing permission. Keep local export available for manual publishing and offline use.
- Meta must be able to fetch the rendered files during publishing. The integration needs a way to make those files temporarily reachable over the internet. Project files and original library media remain local. [Meta Content Publishing documentation](https://developers.facebook.com/documentation/instagram-platform/content-publishing)
