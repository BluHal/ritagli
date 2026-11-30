# 02: Use an Album's Shortlist in the editor

**What to build:** While composing a carousel, open an Album in the editor's Photo Library panel and switch between its Shortlist and the full Album. Place photos from the Shortlist through the existing placement flow and reuse that Shortlist in another project.

**Blocked by:** 01 Review an Album and save its Shortlist.

**Status:** resolved

[Specification](../spec.md)

- [x] Open an Album in the editor and switch between the Shortlist and the full Album without leaving the placement flow.
- [x] Show precisely the photos eligible for placement from the selected view, respecting existing Original availability rules.
- [x] Place a shortlisted photo and switch to the full Album to place another photo. Both placements use the existing editor behavior.
- [x] Open the same Album in a different carousel project and use the same Shortlist.
- [x] Verify both placement and view switching through the existing desktop workflow tests with synthetic photos.

## Answer

Implemented in `f6c5030` and integrated in `0a3c81e`. The tray and picker share the full Album and Shortlist views. The Shortlist excludes unavailable Originals and is reusable across projects. The two new WebKit workflows passed.
