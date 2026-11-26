# Ritagli product design review

**Status — historical review.** This document records beta observations and proposals made before the design discussion. See the [approved design direction](DESIGN.md) and [Product Brief](docs/PRODUCT_BRIEF.md) for the resulting decisions.

## 1. Current experience

Ritagli has a distinctive editing model. A photographer can lay out one continuous sequence, carry a photo or caption over a cut, and check how that gesture reads when swiped one slide at a time. The surrounding experience makes that model harder to reach than it should be. Reviewing a shoot, finding a photo for a particular frame, resuming a draft, and verifying an export each use different controls and different signals about the same work.

The primary user already develops their photos elsewhere. They arrive with a shoot, often with several near-duplicates and no fixed story length. Their job is to find a sequence worth sharing, get the crops and pacing right, and leave with a set of files they can post in order. A returning user may instead arrive with a half-built carousel or a draft to reuse. Treat these as two entrances to the same workflow.

### What works

- **Paper Album demonstrates a real outcome.** The finished Apollo 11 example and the quieter Portrait example establish two expressions of the same product. Paper Album earns its detail through the photographs, captions and cross-slide layout. The continuous canvas and optional cut guides give users room to make similar decisions themselves.
- **The core is forgiving.** Local autosave, undo/redo, non-destructive reframing, a recoverable template change, and folder relinking give people room to experiment. Favorites, Project Selection, and placements already have independent lifecycles in the model.
- **Proof and output share the same geometry.** The one-slide swipe is a meaningful check on the composition. Existing WebKit tests verify seams in preview and decoded JPEGs, including a cross-boundary placement in Monthly.

| Surface or moment | Current experience and consequence |
| --- | --- |
| Home and first run | Paper Album shows the strongest expression of the product. The separate **Start blank** action, the **Templates** tab and the two examples split the start decision. A new user with a shoot has to infer that **Library** is also a starting point. Returning users see recent names as buttons that give little visual help with recognition. |
| Library, Favorites and Albums | All Photos has search, filters, sort, thumbnail size and a large arrow-key preview. Favorites and album views lose the browse controls. The large preview supports favoriting, while putting a photo in a project selection happens elsewhere. The empty Library says JPEGs and PNGs even though supported MP4s can also be imported. |
| Start, choose or change a template | The catalog shows useful ratio, slide and slot counts, but small placeholder strips look more alike than finished examples and display at most four slides. Home offers a swipe preview. Choosing a catalog card takes the user to naming or a replacement confirmation, with little room to judge a longer sequence. Applying Paper Album leaves sample copy such as “APOLLO 11” in the editable artwork after its sample photos disappear. |
| Projects and reuse | Project cards use the gallery’s placeholder rendering, even when the composition contains photos. The count describes the shortlist, and the preview omits later slides. **Duplicate**, **Save project file**, and the editor’s **Save as template** require users to infer three different outcomes. |
| Editor and placement | The page initially has room to breathe, with a labeled insertion dock and immediate slot affordances. Selecting an element swaps the whole dock. Properties, layer order, fill scope and canvas navigation live in different regions with occasional duplicated controls. An empty slot in a fresh library leads through **Edit selection** to **Open library** and loses the return path to the slot. |
| Crop, grid, text and fill | Crop and reframe change what dragging does. Crop exposes many peer actions, two variants of “Done,” and controls split between the dock and Layers. The 26 grid presets are listed by name, making a spatial choice depend on text. Layer rows offer a keyboard foothold, but grid cells, crop panning and divider adjustments lack comparable alternatives. Fill offers useful whole-carousel, slide and frame scopes. |
| Format, preview and export | Format change has a preview before commit. Swipe preview works with keys and shows the project at some distance from the editing chrome, but exposes little orientation beyond a counter. Export names missing originals and distinguishes them from empty slots. After relinking, export must be restarted. Completion is a footer message with a count and no destination or way to reveal the files. |
| Minimum window | At 760 × 600, an expanded Crop dock requires horizontal scrolling to reach later actions. In a resized state the header’s trailing commands were outside the viewport. With Photos and Layers or Fill open, the independent review found the canvas and slide navigation overlapping the inspector by about 37 CSS pixels. The current minimum-window regression checks panel visibility and canvas width, which can pass in this state. |

### Where confidence drops

A first-time template user gets a strong first impression from the finished example, then an abrupt handoff to empty frames and sample captions. An empty Library turns the first placement into a navigation detour. The repeat photographer who has already found the right photos gets a second valley when the placement picker returns to an unfiltered grid. The creative high point is seeing a crop carry across a cut in swipe preview. The journey ends quietly at exactly the moment when the user needs certainty about the resulting files.

For a keyboard-first editor, the layer stack, arrow-key preview, action buttons and undo shortcuts are a start. A full edit still depends on screen-space operations such as selecting a grid cell, moving media inside a frame and moving a grid divider. For a high-volume photographer, the decisive tests are returning to the same position in a large shoot and placing several shortlisted photos without reopening an unrelated view.

## 2. Systemic problems, in order of impact

| Priority | Problem | Evidence and consequence | Design response |
| --- | --- | --- | --- |
| P1 | **Photo choice loses context between review and placement.** | With one item shortlisted, the slot picker still showed the entire 20-item fixture with no browse toolbar. The tray initially showed 20 photos beside a count of zero. The user must remember where a photo was found and what the count refers to. | Give Library, in-editor browsing and the picker a shared browsing model. Make scope, membership and placement legible. Preserve the insertion target through import or source changes. |
| P1 | **Editing modes and command ownership are ambiguous.** | Clicking a selected frame changes the meaning of the drag. Crop exposed 13 peer choices in the dock, including seven presets and two ways to finish or deselect. Layers duplicates some edit controls while other properties can only be found there. Escape did not consistently exit Crop. | Keep insertion, view navigation and project commands stable. Name the current editing mode and its target. Put persistent properties and one clear exit in predictable places. |
| P1 | **The canvas has an incomplete interaction model at compact sizes and without dragging.** | Panels compete with the canvas at the advertised minimum. Labeled layer rows expose part of the scene, while important child cells and adjustments still depend on the pointer. Keyboard activation of **Crop media** dropped focus to the page body when the dock changed. | Design compact panel behavior and a semantic layer/cell navigator together. Keep key commands in view and expose the same edit via a keyboard and a non-drag pointer path. |
| P1 | **Starting, resuming and reusing are treated as unrelated destinations.** | Home’s finished example, the catalog’s skeletal cards and Projects’ skeletal thumbnails tell different stories about the same layout. New and returning users have different tasks but the current entry points give little help deciding among them. | Use one creation flow and one shared sequence representation. Give projects, templates and transferred files distinct identities and action copy. |
| P1 | **Confidence is lost between proof, recovery and delivery.** | The final render may be mixed JPEG and MP4. The output destination and ordered files appear nowhere in the success state. Relinking closes the blocker but loses the pending export. | Give preview and export a common slide index and a visible output plan. Keep recovery in context and end with a durable result. |
| P2 | **Visual roles change with the surface.** | The app moves from mint utility controls to peach at Home and lilac in the editor, with different button shapes and label treatments. Similar meanings use different emphasis, while selection, focus and primary action can compete. | Give the shell one set of semantic roles. Let examples and user compositions carry the variation in art direction. |

The stale import hint, album add icon and truncated control labels can be fixed locally. They should use the same vocabulary and command rules as the broader redesign. Keeping the current surfaces and restyling their cards would leave the contextual breaks intact.

## 3. Recommended direction

### A dark editorial worktable built around the sequence

Ritagli should feel like a precise, quiet tool for arranging photographs into a story. It should have the warmth of an independent photo publication and the confidence of a well-made desktop editor. Show real material at useful scale. Reserve the texture, handwriting, collage and visual surprise for the artwork. Give the interface enough restraint that a plain full-bleed carousel feels just as intentional as Paper Album.

The signature interaction is **moving between a continuous composition and the cuts a viewer will swipe**. A recognizable sequence strip follows that action from example to draft to proof. Under artwork, its numbered positions help the user jump to a cut, find a layer that crosses it, or locate an export issue. In the editor the canvas remains continuous with guides off by default. In proof, one slide rests at a time and its neighbor appears during the swipe. Keep the same slide number through the handoff and return. This also gives the novel interaction a discoverable keyboard path.

**First viewport.** On a fresh install, pair a substantial two-slide Paper Album opening with short copy that explains the continuous composition and visible entry points for **New carousel** and **Import media**. Show Portrait nearby as the simpler expression. For a returning user, give the latest real draft a recognizable thumbnail and a direct resume action above or alongside the example. In the editor, the first spread occupies the working area while the command bar and the sequence map frame it. Paper Album remains the lead example. Its position and the prominence of recent work should be tested at both window sizes.

### Experience principles

1. **Let the photographs establish hierarchy.** Use scale for the image or composition at the center of the task. Give low-frequency controls quieter placement.
2. **Preserve the user's place.** Retain slide, layer, source, scroll and focus when the user moves between the editor, a source browser and proof. Keep project view state independent from content edits.
3. **Keep scopes explicit.** A Favorite belongs to the Library, a Project Selection belongs to a project and a placement belongs to the Composition. Show the current object and the effect of each command in its label or immediate context.
4. **Make editing reversible and delivery inspectable.** Group continuous gestures into single undo steps. Reveal which cuts and files the output will contain before writing them, then show where they landed.
5. **Use the desktop well.** Support direct manipulation, trackpad and mouse, shortcuts and keyboard navigation. Keep local files and the offline workflow visible in the model.

### Reference principles

- Lightroom Classic links the thumbnail grid, large inspection view and selection actions, so the user can keep judging a shoot at the right scale. Carry that continuity into the Library and project media browser. A full rating system or compare mode needs independent evidence. [Adobe’s browse and compare guide](https://helpx.adobe.com/lightroom-classic/desktop/viewing-photos/browse-compare-photos.html)
- Final Cut Pro’s timeline index links a readable list and a spatial editing surface through the playhead. Apply the same principle to Ritagli’s layer and slide navigation. The organizing coordinate here is slide position, with cross-slide spans shown where they aid navigation. [Apple’s timeline index guide](https://support.apple.com/guide/final-cut-pro/view-your-project-in-the-timeline-index-ver4e30596/12.4/mac/26.6)

## 4. Information architecture and workflows

### Proposed structure

| Location | Job | Navigation and ownership |
| --- | --- | --- |
| **Home** | Resume a draft or see what Ritagli can make | Recognizable recent work, the finished Paper Album and Portrait examples, and two clear ways to start. Use the same project and template previews as their dedicated views. |
| **Library** | Import, inspect and organize originals | All media, Favorites and Albums share browsing controls. The missing-original view and relink command live here. A temporary project context can expose **Add to [project]** and **Return to [project]**. |
| **Projects** | Find, resume and reuse drafts | Open by clicking the artwork or name. Group duplication and project-file actions in a secondary menu. A real cover and last-edited date help recognition. Show missing media if relevant and use counts that identify what they measure. |
| **New carousel** | Choose a starting composition | One entry from Home, Library and Projects. Offer **Blank** and the full catalog, with built-in and custom templates clearly labeled. Deep-link Home examples to the same detail view. Give the catalog a direct link from Home and test whether it also earns a permanent navigation item. |
| **Project** | Compose, preview and export | A focused editor with an explicit return to Projects. Project name, local save state, undo/redo, Preview and Export have stable positions. The canvas, slide navigator, media browser and inspector use one active project, and preview/export remain within it. |

**Choose a shoot first.** Import files or folders in Library with feedback on new, already registered and skipped items. Start from a browseable contact sheet or large inspection view and apply Library favorites there. From selected items or the current album, **New carousel** can seed an optional shortlist after showing the proposed number of photos. For existing projects, add candidates in project context. A shared browser carries search, sort, album, thumbnails and missing states into the editor. **Project selection** and **All media** are explicit scopes with counts. Place from either. Clearing a shortlist entry updates membership and preserves every placement.

**Choose a layout first.** Move from a full template example to the matching editable layout. The detail view shows ratio, slide count, slot count and a complete swipe or numbered strip. Explain the handoff in one line, for example “Start with this layout and add your own media.” Mark editable sample copy in the editor as part of onboarding. A new blank carousel starts with one slide and a visible format. Consider allowing quick creation with an editable default name so naming comes when the project has meaning. A project that needs media can import from the empty slot or browser and return to that slot. The primary path works without building a shortlist.

**Compose and refine.** Keep a stable, labeled **Add** group for Media, Text, Sticker, Frame and Grid, available when an object is selected. The recommendation changes the brief's current dock replacement pattern and requires a decision. A compact command strip names the active target and surfaces its primary edit. Organize the inspector under **Properties** and **Layers**, with layer and grid cell identity shared with the canvas. Put project format with project-level actions, append/remove with sequence navigation, and Fill with its actual target. Keep dedicated insert, replace and clear actions. Replace media preserves the placement properties promised by the product.

**Check, recover and deliver.** Open **Preview** at the current cut, with a numbered position, keyboard controls and an easy return to the same canvas position. Format preview should make the proposed ratio and changed cuts visible before apply. **Export** opens a compact review that shows slide order, dimensions, JPEG or silent MP4 per slide and any output warnings. Missing originals link to affected files and cuts, block export, and return to this review after relinking. Empty slots identify affected cuts and allow deliberate continuation. Use the system folder picker for destination. Keep progress, cancel or retry behavior truthful to the native operation. End with a visible result that names the folder and file range and offers **Show in Finder** or **Show in File Explorer**. If direct Instagram publishing reaches scope later, it can share the reviewed sequence and preflight and add its own account and upload states.

**Reuse with a clear outcome.** **Duplicate project** carries placed media and edits. **Save as template** preserves the editable layout and text for new projects with empty slots. A **project file** carries edits and references for transfer and can require relinking originals on another machine. In a template replacement flow, show shortlist count against slot count, explain what gets replaced, and offer immediate undo or restore with the same project identity.

## 5. Shared visual and interaction language

### Visual system proposal

| Element | Proposed rule |
| --- | --- |
| Surfaces | Use three neutral elevations. Begin color studies with a neutral graphite canvas surround **#1A1A1A**, a tool surface **#242322**, and raised surfaces **#2E2C2A**. Prefer one-pixel rules and spacing for structure. Use shadow sparingly where a raised sheet or actual paper edge needs separation. |
| Color roles | Warm chalk **#F2EEE8** for primary text, warm gray **#BCB5AC** for secondary text, muted copper **#EBAF88** for commitment and active chrome. Test selection with an outline and state marker. On artwork, use a light/dark double edge and handles readable against both bright and dark photos. Give warnings, errors and success their own icon and text. Validate pairings before promoting candidate colors to tokens. |
| Type | Use a quiet, familiar compact sans for controls, body and file names. Start with system UI sans and tabular figures for slide numbers, dimensions and zoom. Use a restrained editorial serif for Home’s lead example and section headings with enough breathing room. A Georgia baseline and a locally bundled editorial serif are viable typography tests. Start at 14 px for working text, 12 px for secondary metadata, 18–22 px for operational headings, and 32–44 px for editorial display where there is room. Faces used inside compositions are a separate content choice. |
| Rhythm and density | Start with a 4 px base and 8, 12, 16, 24 and 32 px steps. Default to approximately 36 px working controls, a 32 px dense variant with explicit hit targets, one icon grid and 6 px control corners. Reserve larger corners for dialogs or raised panels. Tighten grouping before shrinking type. Let sequences and photos have generous working space. |
| Image presentation | Use aspect-faithful thumbnails, a visible selected marker and predictable filename placement. Derive project covers from the actual composition and mark cached/missing states where relevant. Use finished examples where available and clearly identified layout schematics where they are the honest representation. Avoid bright gradients as a default placeholder. |
| Voice | Prefer short verbs, named objects and useful next steps. Use **media** when a control accepts photos and videos. Keep Photo Library as the domain term while validating whether **Library** suffices in the shell. Use “3 shortlisted” and “2 empty frames” where those are the real counts. Use a single action name across all presentations of the same command. |

### Component behaviors

| Shared pattern | Behavior |
| --- | --- |
| Sequence preview and navigator | Reuse a labeled sequence strip for template artwork, draft covers, editor navigation and export proof. Compact editor mode may use numbered cuts with a thumbnail popover. Active and affected cuts have labels as well as treatment. Slides keep their identity when a layer spans multiple cuts. |
| Media browser | Reuse one selection model and thumbnail anatomy with explicitly different intents for browse, shortlist, add to album and place. Preserve query/filter state on return and distinguish active item, favorite, shortlist membership, current placement and missing original. Give large previews access to the current selection action where it applies. |
| Project command bar and overflow | Keep project identity and high-frequency actions anchored. Group secondary commands and use menu labels that describe the result. Surface **Undo** close to a reversible high-impact edit. Disabled commands explain prerequisites when the reason is unclear. |
| Selection, crop and properties | Distinguish **Move frame**, **Reframe media** and **Crop media** in the mounted interface. Synchronize frame/cell focus between canvas and Layers. Make the cursor, handles, mode label and relevant fields agree. Give a focused crop operation one clear completion control. Decide whether Escape cancels a draft or exits an already-applied edit, then apply that rule consistently and document it in context. |
| Grid, sticker and frame pickers | Let shape and material carry choices. Show miniature diagrams for grids with named presets and grouped counts. Use the same preview and name in the picker and an applied property. Expose drag equivalents for gap, dividers and order through labeled buttons or numeric fields, including at the cell level. |
| Menus, panels and dialogs | Name the panel and its scope. Preserve the invoking control and restore focus on close. Use a sheet/dialog for focused proof or a consequential confirmation, and a panel for ongoing work. Give controls a shared default, hover, focus, active, selected, loading and disabled grammar. |
| Status and recovery | Put save status by project identity. Show loading and completion where import, placement or export began. Reserve live announcements for meaningful changes and coalesce progress updates. Missing originals, unavailable thumbnails, an empty Library and no search results each need different copy and next actions. |

### Motion, compact layout and accessibility

- Direct movement should track the pointer immediately and commit as one undoable gesture. Use brief 120–180 ms panel and selection transitions where they explain what opened or changed. Give swipe position priority over decorative motion, with restrained settling, no bounce at the ends and a reduced-motion alternative. Reduce or remove animated travel while preserving position, focus and progress feedback.
- Use both sides of the canvas on wide desktop windows when needed. Keep the Library hidden at first editor entry. In the compact 760 × 600 window, show one auxiliary pane at a time and preserve its state when switching. Move secondary commands into a labeled overflow before the header is clipped. Keep Preview, Export, mode exit and slide navigation visible. Recompute framing around the current slide when a panel changes size.
- Make visible focus, meaningful status, full keyboard task paths, single-pointer alternatives to dragging, and high zoom part of the component contract. Aim for WCAG 2.2 AA for the WebView UI, including text/controls contrast, focus visibility and a 24 × 24 CSS pixel target floor where applicable. Test artwork overlays independently of shell tokens. Test with VoiceOver on macOS and NVDA on Windows. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- Validate long project names and filenames, translated labels, both dock states, both panels on a large window, and compact drawers at enlarged text or zoom. Measure the usable canvas and visible control bounds as well as whether elements exist in the DOM.

## 6. Priorities and validation

Treat this as a dependency order for design discussion. A narrow vertical slice from import to delivered files can exercise all the proposed contracts before they are propagated across the product.

| Order | Cross-cutting work | Surface-level applications | Proof of improvement |
| --- | --- | --- | --- |
| 1 | Resolve scope vocabulary, navigation and retained task context. Define a shared media browser and selection semantics. | Home entry, Library variants, editor tray, placement and replacement, album/shortlist flows. | From a fresh install, place the first photo without losing the target. From a 1,500+ item library, find and place three known shortlisted photos without reconstructing the search. Removing a shortlist item keeps its placement. |
| 2 | Establish stable command ownership, editor focus and a compact layout. Treat keyboard and non-drag access as part of the same design. | Dock, layer and cell navigation, crop/reframe, grid presets and dividers, project/slide format. | At 760 × 600, reach Preview, Export and the current mode’s exit with the panel open. A person using only the keyboard can fill a grid cell, crop it, change stacking, escape to the canvas, and undo. A click-only path covers drag-based edits. |
| 3 | Use the same slide identifiers for proof, issues and delivery. | Swipe preview, format preview, missing-original recovery, export and confirmation. | Starting on slide 3, preview and return to the same edit. Find an affected slide, relink and continue toward export. Predict the ordered outputs of a mixed project and open the resulting folder from the confirmation. |
| 4 | Apply visual roles and sequence visuals across the shell. | Home, project and template cards, finished template detail, project/file reuse and empty states. | A returning user recognizes a real project from its artwork. A new user can tell what will happen when they use a template, and a returning user can explain the difference between duplicate, template and project file. |
| 5 | Tune authored library and motion details against real material. | Photo-led examples, compact/wide rhythm, direct manipulation, feedback and transitions. | Evaluate the same journey with a quiet photo-led composition and a layered Paper Album. Repeat with mixed media, a seam, a long project name and a missing source. Measure whether chrome and animation compete with the artwork. |

Use the existing synthetic workflows as behavioral regression fixtures. Observe a new photographer, a repeat user and a keyboard-first user on the same journey. Record where they pause, how often they lose their place, whether they can explain output before export and whether they can recover. The beta has no user-research baseline for those measures yet.

## 7. Decisions for the design discussion

| Decision | Recommendation | Alternatives and trade-off |
| --- | --- | --- |
| Where should photo culling live? | Keep Library useful for reviewing a full shoot and make selection actions available with project context. Learn how much review happens before import. | An explicit project-first selection step makes the shortlist easier to discover and adds ceremony. A template-first product can be faster for repeat layouts and makes Library easier to overlook. Validate with a large actual shoot before adding side-by-side comparison or ratings. |
| What does the picker show first? | Default to the project shortlist when populated, visibly offer All media, and remember an intentional scope change. | Always defaulting to All media is predictable for fresh projects and makes repeat placement slower. Remembering the last scope across projects adds continuity and can make a fresh target seem empty. |
| What belongs in the editor dock? | Keep insertion reachable while selected and give contextual tools their own compact position. On wide windows put deep properties and the layer tree on the right. Use one auxiliary pane at minimum width. | Keep the brief’s fully replacing dock to give the selected item the most space, at the cost of tool-location stability. A bottom media tray preserves width and reduces canvas height, especially for portrait formats. Compare these on a five-slide and a 20-placement project. |
| Should Templates remain global navigation? | Put creation inside **New carousel**, with a direct browse link from Home. Decide on a permanent Templates item after testing catalog discovery and reuse. | A persistent Templates destination is faster for frequent custom-template reuse. Folding it into creation reduces shell choices but needs a strong discovery path. |
| How much slide navigation should be visible? | Keep a low-height numbered sequence with jump targets. Expand thumbnails when they help orientation. Keep cut overlays off by default. | The current counter preserves maximum canvas space. A permanent filmstrip gives stronger orientation on long projects and uses vertical area needed for crops. |
| How prominent should the editorial identity be? | Keep the launch and catalogue editorial, with neutral precision in the editor and a single accent throughout. | A stronger Paper Album-led personality offers immediate recognition and risks implying the whole product is scrapbook-only. An almost colorless light-table aesthetic supports photography judgment and gives Home less warmth. Evaluate both with the same art and the same states. |
| Is export review always visible? | Use a compact common review and remember destination where appropriate. Keep warning semantics and an explicit receipt. | A fast export path can save time for repeat users with a clean project. Introduce it only once they can predict what it writes. Empty slots and missing originals must remain distinguishable. |
| What belongs in a saved view state? | Restore the project, active slide and selected layer, and preserve browse context for a temporary return. Open with room for the canvas. | Reopening every panel and last mode can improve continuity and can trap users in a narrow or confusing workspace. Decide which view choices persist across launches and which apply only while moving around the app. |

### Existing prototype as discussion material

The separate prototype has three variants called **Workbench**, **Album shelf** and **Light table**, with different Home priorities and media tray positions. Its image-led examples and thumbnail-based resume point are useful references. The prototype has its own fixtures and simplified routes. The beta remains the evidence for implemented workflows. The decision to carry forward any variant, example imagery or layout belongs to the subsequent design discussion. The prototype was explored in a separate local workspace.

## Evidence and review limits

### Heuristic assessment

The independent design pass scored the beta **23/40** on the ten Nielsen heuristics. Impeccable places that score in its acceptable band, with significant experience work still needed. The scores represent expert judgment from the tested workflows.

| Heuristic | Score | Basis |
| --- | ---: | --- |
| Visibility of system status | 2/4 | Local save, progress and slide position are visible. Older status messages persist and export completion omits destination. |
| Match with the real world | 3/4 | Shoots, frames and swipes suit the job. “Selected” on a project looks like placement progress. |
| User control and freedom | 3/4 | Undo and restore are credible. Escape and return paths vary by context. |
| Consistency and standards | 2/4 | Photo and media labels overlap, and similar browse dialogs offer different scopes and controls. |
| Error prevention | 3/4 | Template replacement and export protect work. An empty-slot count gives no location. |
| Recognition rather than recall | 2/4 | Slot affordances help. Grid presets and draft covers leave too much to memory. |
| Flexibility and efficiency | 2/4 | Shortcuts, keyboard preview and layer reorder help. Large-library placement and pointer-dependent canvas operations slow repeat work. |
| Aesthetic and minimalist design | 3/4 | Home and the continuous work area have a strong focal point. Compact and advanced states become crowded. |
| Error recognition and recovery | 2/4 | Missing files are named and can be relinked. The interrupted task has to be restarted. |
| Help and documentation | 1/4 | Empty states and occasional tooltips offer some help. Mode changes, first placement and shortcuts need guidance at the point of use. |

### What was checked

- Reviewed the existing product context, brief and glossary, the runtime shell and styles, the composition renderer, desktop bridge and workflow tests. The standalone prototype was considered as design evidence. The beta reviewed here was the app at `/`, based on checkout `b1007d3`. [Product context](PRODUCT.md) · [Product brief](docs/PRODUCT_BRIEF.md) · [Glossary](GLOSSARY.md) · [App entry](src/main.ts) · [Composition renderer](src/studio.ts) · [Styles](src/style.css) · [Desktop bridge](src/desktop.ts)
- Inspected the rendered beta in isolated WebKit sessions at standard desktop sizes including 1380 × 880 and the advertised minimum of 760 × 600. Walked through Home, empty and populated collections, photo and template previews, album and shortlist membership, the editor and its modes, missing-original recovery and export feedback with synthetic data. Also exercised text and sticker insertion, grid presets, a custom ratio preview, project duplication and saving a custom template. All 13 repository WebKit scenarios passed with the simulated Tauri bridge, including large-library scrolling, Monthly seam checks, format change, project restore and mixed JPEG/MP4 export. [Workflow suite](tests/browser/workflow.spec.mjs) · [Desktop window configuration](src-tauri/tauri.conf.json)
- Built the current app under a dedicated macOS bundle identifier and checked first run, Paper Album preview, creating an editable project, the native accessibility tree, and the empty-slot export sheet and cancellation in WKWebView. The simulated writer and prior desktop validation provide the export evidence. Project-file transfer is source-reviewed here. No fresh Windows, end-to-end screen reader, large native real-shoot or user research sessions were run. [Desktop validation](docs/DESKTOP_VALIDATION.md)
- Impeccable’s design and detector passes ran independently. The shipping-source scan found zero matches. Static scans of five rendered states returned 10 warnings and 12 advisories. Live WebKit confirmed eight advisory instances, seven for shared menu/dialog shadows and one for the functional transparency checkerboard. Several static flags, including Home’s supposedly flat type hierarchy and tight Library/Preview padding, did not reproduce in computed layout. The project options menu was reachable at both sizes. The verified compact-window problem concerned editor chrome and panel overlap. Detector overlays ran in isolated sessions, with no shared overlay left open.
