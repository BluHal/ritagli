# 04: Group similar photos during Album review

**What to build:** During Album review, identify nearby, visually similar photos on the Mac and show them as a Photo Stack. Open a stack to review its photos, or move past it in one action. Keep photo-by-photo review available while local analysis runs.

**Blocked by:** 01 Review an Album and save its Shortlist.

**Status:** resolved

[Specification](../spec.md)

- [x] Use capture time and visual similarity to form Photo Stacks in the reviewed Album. A stack occupies one review position and has a cover and a frame count. Opening it exposes every frame and skipping it advances to the next review item.
- [x] Keep a burst together and separate a visually similar scene taken later. Keep photos with insufficient capture-time evidence individually reviewable.
- [x] Choose zero, one, or several photos from a stack. Background analysis preserves prior Shortlist choices, and the current photo remains reachable when groups become available.
- [x] Run with the model available locally on the target Mac. The existing photo-by-photo flow remains usable while analysis is pending or if it is unavailable.
- [x] Start from the DINOv3 Base configuration at 384 pixels. Verify difficult boundaries on representative Fujifilm exports and record time to usable review, responsiveness, and memory on the M4 Pro. Keep the photos and any labels outside the repository.
- [x] Verify grouping and fallback with synthetic capture metadata and an end-to-end Album workflow test that uses deterministic grouping results.

## Answer

Implemented in `4439aca` and integrated in `3283e8b`. The optional local worker kept the three inspected Fujifilm bursts intact and produced 10 stacks from 325 photos. The WebKit grouping and fallback workflows and all three offline MPS worker checks passed. Aggregate validation is in `docs/PHOTO_STACK_VALIDATION.md` on the integration branch.
