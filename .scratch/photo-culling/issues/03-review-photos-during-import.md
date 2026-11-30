# 03: Review incoming photos while importing to an Album

**What to build:** From the import review for an Album destination, review only the incoming photos and choose which ones belong in the Album's Shortlist. On completion, all photos in the batch become available in the Photo Library, and the chosen photos join the Album and its Shortlist.

**Blocked by:** 01 Review an Album and save its Shortlist.

**Status:** resolved

[Specification](../spec.md)

- [x] Start the selection flow from an Album destination and use the same photo-by-photo navigation and selection actions as existing Album review.
- [x] Complete a review into an existing Album. Register every photo in the reviewed batch in the Photo Library, append only the chosen photos to the destination Album and its Shortlist, and retain earlier memberships and choices.
- [x] Complete the import with zero chosen photos and keep the batch in the Photo Library. Reuse existing identities when a photo is already registered. Originals remain at their existing paths.
- [x] Cancel after staging choices and verify the Album, its Shortlist, and the Photo Library have no changes from the staged review. Retain the existing import behavior for other supported media.
- [x] Verify the finish and cancel paths through the existing desktop import workflow tests with synthetic photos.

## Answer

Implemented in `bf826dc` and integrated in `d93fb74`. Import review stages choices for the incoming batch. Completing it adds all reviewed photos to the Library and only the chosen photos to the Album and Shortlist. Cancellation discards the staging, and clips retain their regular import behavior. All 10 targeted WebKit workflows passed.
