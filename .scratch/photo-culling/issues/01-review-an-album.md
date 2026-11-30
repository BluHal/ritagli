# 01: Review an Album and save its Shortlist

**What to build:** From an Album in the Photo Library, open a photo-by-photo review and build a reusable Shortlist with the keyboard. Leave and reopen the review at the same place, including after adding more photos to the Album.

**Blocked by:** None (can start immediately).

**Status:** resolved

[Specification](../spec.md)

- [x] Start review from the selected Album. Include photos from separate imports into that Album and exclude photos that belong only to other Albums.
- [x] Add the current photo to the Shortlist and advance with one keyboard action. Skip a photo in one action. Allow revisiting photos and removing or adding them to the Shortlist.
- [x] Keep one Shortlist per Album. When the same photo belongs to two Albums, their choices remain independent of each other and of Favorites.
- [x] Save the choices and current photo automatically. Restore them after switching Albums or reopening Ritagli. Make newly added photos identifiable and keep earlier choices.
- [x] Verify the end-to-end flow through the existing desktop workflow tests with synthetic photos, including two Albums with shared photos and a resumed review after adding another batch.

## Answer

Implemented in `c1749b6` and integrated in `eeb4741`. Album review saves the Shortlist and current photo through the Library snapshot, with independent choices across Albums and new photos identified when review resumes. The WebKit workflow suite passed, including the three new Album review scenarios.
