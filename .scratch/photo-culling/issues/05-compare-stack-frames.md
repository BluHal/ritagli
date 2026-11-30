# 05: Compare two photos from a Photo Stack

**What to build:** Open a Photo Stack from Album review or import review and compare two frames at a time. Use a thumbnail strip to change either frame, inspect the same detail with synchronized zoom and pan, and choose the photos to keep in the Shortlist.

**Blocked by:** 03 Review incoming photos while importing to an Album and 04 Group similar photos during Album review.

**Status:** resolved

[Specification](../spec.md)

- [x] Open a Photo Stack from an existing Album and from a batch being imported to an Album. Both entry points offer the same grouping and comparison behavior.
- [x] Display two large comparison photos and a thumbnail strip of every frame in the stack. Keep one frame in place while changing the other and allow changing the reference frame.
- [x] Synchronize zoom and pan so the user can inspect corresponding details while browsing alternatives.
- [x] Choose zero, one, or multiple frames directly from the comparison. Returning to review retains those choices and makes it possible to continue to the next review item.
- [x] In the import flow, complete the review and verify all incoming photos are in the Photo Library, with the frames chosen in comparison added to the Album and its Shortlist.
- [x] Verify both entry points, synchronized inspection, and multi-frame selection through the existing desktop workflow tests with synthetic photos.

## Answer

Implemented in `ce5edc1` and integrated in `3806699`, with review follow-ups integrated in `2b2b99e`. Album and import review share the same comparison, including synchronized zoom and pan, independent frame choices, and return to the current stack. The packaged macOS check exercised the comparison on the Fujifilm sample. WebKit covers both entry points and zero, one, and multiple import choices.
