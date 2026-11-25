# Product Brief

## Goal

Build an installable, offline carousel editor for macOS and Windows. The primary user develops camera photos before importing them. A desktop workspace gives them room to review a full shoot, choose what to publish, and compose a continuous Instagram carousel. Accounts, cloud sync, direct publishing, RAW development, and photo adjustments beyond cropping are outside the initial scope.

## Primary workflow

1. Import a shoot into the photo library and review the images at a comfortable size.
2. Browse the template catalog to create a project or start with a blank canvas. Show the aspect ratio, slide count, and number of photo slots on each template preview.
3. Open Project Photos in the editor and choose photos for this project from the photo library. Save the selection with the project and allow edits to it later.
4. Open a template with empty photo slots. Clicking a slot opens a picker limited to the project's selected photos. Clicking a filled slot can replace the photo. Support dragging photos from the project selection onto the canvas as well.
5. Refine the composition, swipe through the preview, and export the slides to disk.

## Photo library

- Register JPEG and PNG files from file pickers or Finder and File Explorer drag and drop. Import folders recursively. Reimporting a folder adds new paths without duplicating existing library entries.
- Store file references and small generated thumbnails. Retain the original files at their current locations. Use original image data for export.
- Provide an All Photos view with filename search, favorites and missing-original filters, sorting by file modification date or name, zoomable thumbnails, user-created albums, a Favorites view, and a large preview navigable with arrow keys. A photo may belong to multiple albums. Global favorites and project selections are independent.
- Identify missing originals in the library and in projects. Let the user choose a replacement folder to relink its photos together while preserving album membership and project edits.

## Projects and editing

- Show saved carousels in a Projects view. Autosave the selection, template, and composition so the project can reopen where the user left off. Support project duplication for reusing edited layouts.
- Offer a basic transferable project file as a lower priority. It stores edits and photo references. The receiving computer can relink the separately available originals.
- Show a continuous horizontal canvas with slide boundaries visible during editing. A photo or texture can span a boundary. Support moving, resizing, and layering photo frames. Cropping adjusts the image inside the frame and remains editable.
- Treat the applied template as an editable starting point. Allow adding, moving, resizing, and removing frames, editing titles and captions, and changing simple borders and fills.
- Changing the template from within a project asks for confirmation, retains the selected photos, and opens the new layout with empty slots. In this flow, prioritize layouts with room for the selection and keep the full catalog available. The user can restore the prior composition. Allow adding blank slides at the end and removing slides from the end without reflowing earlier slides.
- Removing a photo from the project selection preserves any placements and crops in the composition. Support dragging to reorder layers and pressing Delete to remove the selected layer.

## Built-in templates

Build nine original layouts. The initial art direction, including Monthly, can be refined after trying it with real photos.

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

## Colors and textures

Offer a built-in color palette, a custom color picker, and eight textures with adjustable intensity. A user can fill the whole carousel, one slide, or an empty photo slot. A carousel-wide background should continue across slide boundaries. Applying a color or texture inside a slot marks it as filled for export.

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

- Simulate the horizontal swipe of an Instagram carousel with one slide resting in view at a time. Support pointer dragging, trackpad scrolling, and arrow keys. Show neighboring slides during the transition so the user can inspect continuity.
- Export one JPEG per slide, left to right with zero-padded filenames such as `01.jpg`, to a user-selected folder. Use 1080 × 1350 px for 4:5 and 1080 × 1080 px for 1:1. Use the same composition geometry and fills in preview and export.
- If photo slots are empty, warn before export and allow the user to proceed. Empty slots show the underlying composition without editor guides. If an original used by the carousel is unavailable, identify it and allow relinking before export.
