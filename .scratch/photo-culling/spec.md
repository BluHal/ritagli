# Photo selection in the library and during import

Status: resolved

## Problem Statement

After a trip or a weekend of shooting, I have hundreds of photos and often several frames per moment. I want to find the shots I might use in a carousel without repeatedly scanning the same scene or mixing in photos from past trips. I also add photos to existing Albums over time and want to make a selection while I import them, with all imported photos available for future work.

## Solution

Give each **Album** a reusable **Shortlist**. Let me start from an Album or review just the incoming photos while importing to an Album. Ritagli groups nearby, visually similar shots into a **Photo Stack**. I can look through an Album quickly, stop at a stack to compare two frames with synchronized zoom, and choose any number of frames. When I finish an import review, all incoming photos enter the **Photo Library** and the chosen photos join the destination Album and its Shortlist. I can resume Album review later and browse the same Shortlist in the editor.

## User Stories

1. As a photographer, I want to start review from an Album, so that I review the intended trip even when other trips are in the Photo Library.
2. As a photographer, I want photos from separate imports into the same Album available in one review, so that I can select across the whole trip.
3. As a photographer, I want one reusable Shortlist per Album, so that I can compose more than one carousel from it.
4. As a photographer, I want the same photo's choice to be independent across Albums, so that I can tell different stories with the same material.
5. As a photographer, I want a keyboard action that adds the current photo to the Shortlist and advances, so that I can review a large Album quickly.
6. As a photographer, I want to skip a photo in one step and return to it later, so that I can reconsider it when I see what is missing from the Shortlist.
7. As a photographer, I want to see a stack's cover photo and frame count as one review item, so that I can recognize a Burst and decide whether to examine it.
8. As a photographer, I want photos of a scene captured at different times to appear separately, so that each moment gets its own decision.
9. As a photographer, I want uncertain photos to remain individually reviewable, so that I can select shots whose capture time is unavailable.
10. As a photographer, I want to see two large photos beside each other with synchronized zoom, so that I can inspect the same detail in both.
11. As a photographer, I want to browse a stack's thumbnails and replace either comparison photo, so that I can test alternatives against the frame I currently prefer.
12. As a photographer, I want to choose zero, one, or several photos from a stack, so that I can keep different expressions or recover from an incorrect grouping.
13. As a photographer, I want to reopen a review where I stopped with my choices saved, so that I can spread the work across sessions.
14. As a photographer, I want newly added Album photos to be identifiable, so that I can review them without starting over.
15. As a photographer, I want to review an incoming batch while importing to an Album, so that I can finish the latest shoot as soon as I get home.
16. As a photographer, I want my chosen imports to join the destination Album and its Shortlist, so that I can add to collections such as November over multiple weekends.
17. As a photographer, I want all photos from the completed import review in the Photo Library, so that I can revisit the alternatives for future posts.
18. As a photographer, I want the existing Album contents and choices preserved when I add a new batch, so that the earlier weekends stay intact.
19. As a photographer, I want to switch between an Album and its Shortlist in the editor, so that I can place shortlisted photos and still find other photos from that Album.
20. As a photographer, I want review to work locally and remain usable if grouping is unavailable, so that I can continue choosing photos offline.

## Implementation Decisions

- Build Album review and import review on the same navigation, Photo Stack presentation, and comparison behavior. A stack has a cover and a count. It can be opened or skipped from review. Compare two frames, show the stack's thumbnail strip, and synchronize zoom and pan across the photos. Shortlist membership follows the user's photo-level choices.
- Store Shortlist membership and a resume position per Album using Photo Library identities. Preserve existing choices when new photos arrive. Anchor the resume position to a photo so regrouping can retain the current place in a review. Keep Favorites independent of the Shortlist.
- Stage the import choices within the incoming batch. Completing the review registers every photo in that batch in the Photo Library and appends the chosen photos to both the destination Album and its Shortlist. Reuse existing Library identities and retain previous memberships and choices. Canceling the review leaves staged additions unapplied. Existing import behavior continues to handle other supported media. [Product Brief](../../docs/PRODUCT_BRIEF.md#photo-library)
- Keep the first delivery local on the project owner's MacBook Pro with M4 Pro and 24 GB of memory. Follow the existing Tauri split for local file access and the desktop UI. Run photo analysis in bounded background work and reuse previews where appropriate. Keep photo-by-photo review available while analysis is pending or unavailable. [Desktop stack ADR](../../docs/adr/0001-desktop-stack.md)
- Use capture time, including subsecond precision when available, to bound visual comparisons. Use the camera's capture time and keep photos individual when temporal proximity cannot be established. Use DINOv3 Base at 384 pixels as the starting implementation candidate. Verify difficult boundaries on representative Fujifilm exports before locking model, thresholds, or image size. The prototype data supports this starting point on speed and memory. Relative grouping accuracy for Base and Large remains open. [Technical research](../../docs/PHOTO_CULLING_TECHNICAL_RESEARCH.md#personal-use-on-a-macbook-pro-with-m4-pro-and-24-gb)
- Keep review and the editor's placement controls on the existing Photo Library. A user can select a Shortlist within its Album or return to the full Album. All photo choices remain available through the existing catalog according to their membership and Original availability.

## Testing Decisions

- Test only observable behavior, primarily through the existing Playwright desktop workflow seam. Exercise import from the review dialog, review from the Photo Library, and placement from the editor. Reuse the existing import, Album, cancellation, and editor placement scenarios as prior art. Supply synthetic photos and deterministic grouping responses for UI checks. [Existing browser workflow tests](../../tests/browser/workflow.spec.mjs)
- Verify the desktop analysis path separately with synthetic capture metadata and images, including fractional timestamps, missing timestamps, and photos of similar scenes separated in time. On the target Mac, keep representative Fujifilm JPEGs and their labels outside the repository. Check grouped and split sequences, time to usable review, responsiveness while analysis runs, and memory usage. Use the existing large-import and thumbnail tests as prior art for ensuring analysis does not interfere with review. [Existing desktop file tests](../../src-tauri/src/files.rs)

### Acceptance scenarios

| Scenario | Expected outcome |
| --- | --- |
| The Photo Library contains several trips. The photographer starts reviewing Kyoto. | The review contains Kyoto photos. Choices made in Kyoto do not change the Shortlist of another Album sharing the same photo. |
| The photographer closes the app partway through Kyoto and later adds new photos. | Previously chosen photos and the review position are available when they return. Newly added photos can be identified for review. |
| One Fuji burst contains 20 similar frames. A similar scene was photographed again hours later. | The burst can be opened as one group. The later scene appears separately. The user can keep two different expressions from the first group. |
| A photo has no usable capture time, or analysis is unavailable. | The photo remains in review and can be chosen individually. |
| The user reviews 150 incoming photos for November and chooses 12. | The 150 are in the Photo Library. The 12 are in November and its Shortlist, together with the prior weekends’ selections. |
| The user cancels the import review after choosing photos. | Staged imports and choices are unapplied. Prior Album contents and selections remain available. |
| The user opens November while composing a carousel. | The Shortlist is available for placement. The user can switch to the full Album. |

## Out of Scope

- Automatic sharpness recommendations in the first delivery. The prototype is retained for evaluation with a labeled sample.
- Automatic Shortlist selection, manual splitting or merging of Photo Stacks, and review of video clips.
- Packaging and performance validation for additional platforms in this personal-use delivery.

## Further Notes

See the [domain glossary](../../GLOSSARY.md) and [photo selection research](../../docs/PHOTO_CULLING_RESEARCH.md).

### Run the prototype

Run the [throwaway benchmark](prototype.py) from the repository root. The default report is a local HTML file with group thumbnails. Keep the photos, labels, and generated reports outside the repository.

```sh
uv run --python 3.13 --with 'pillow>=11,<13' --with 'numpy>=2,<3' \
  --with 'torch>=2.8,<3' --with 'transformers>=5,<6' \
  .scratch/photo-culling/prototype.py /absolute/path/to/photos
```

- For the first model run, request access to the official Base and Large checkpoints on Hugging Face, sign in locally, and add `--download-models`. Model downloads are outside the benchmark timer. Later runs use the cached checkpoints.
- Use `--edge 512` to repeat the comparison at higher resolution. To run the baseline alone, omit the PyTorch and Transformers dependencies and add `--methods hash`.
- Optionally pass `--labels` with a JSON map from relative file paths to expected group names. Give a unique label to each known single photo. The report counts pair-level false merges and missed pairs among labeled photos. Choose grouping thresholds on one sample and verify them on a separate sample.

### Prototype observations

On an initial private sample of 325 Fujifilm JPEGs, all photos retained subsecond capture times and 152 qualified for visual comparison. The project owner reviewed the perceptual-hash report and had a positive first impression. The official DINOv3 checkpoints ran locally on the M4 Pro using MPS.

| Method | 384 px stacks / grouped photos / total time | 512 px stacks / grouped photos / total time |
| --- | --- | --- |
| Perceptual hash | 34 / 111 / 29.18 s | 33 / 111 / 30.73 s |
| DINOv3 Base | 14 / 152 / 33.03 s | 13 / 152 / 37.07 s |
| DINOv3 Large | 16 / 152 / 42.56 s | 17 / 152 / 50.63 s |

The totals include about 29–31 seconds of shared input preparation and exclude model downloads. Sampled MPS driver memory peaked at about 393 MiB for Base and 2,089 MiB for Large in each run. A capture-time-only diagnostic produced 10 candidate groups, so both vision models split some of the temporal sequences at the trial thresholds.

At 384 px, Large group 8 contains 26 frames spaced 0.12–0.13 seconds apart. The hash split those frames into five groups. After viewing the report on six groups with the largest differences, the project owner preferred the DINOv3 grouping to the previous hash baseline. This is qualitative feedback on the comparison, with Large used to choose which examples to display. The sample is unlabeled and the relative accuracy of Base and Large remains open. Keep the generated reports outside the repository.

### Sharpness prototype

The [sharpness benchmark](sharpness_prototype.py) reuses the stacks from a grouping report. It compares local details from images decoded at up to 1,920 pixels on the long edge, with a coarse shift estimate and local template matching. When supplied with a YuNet checkpoint, it can also compare matched eye regions for a dominant face. A frame needs sufficient matching detail and a consistent sharpness advantage against every alternative to be suggested. The report shows enlarged matched details when available, including cases where there is no clear winner. [OpenCV template matching](https://docs.opencv.org/4.x/df/dfb/group__imgproc__object.html) · [OpenCV Zoo YuNet](https://raw.githubusercontent.com/opencv/opencv_zoo/main/models/face_detection_yunet/README.md)

```sh
uv run --python 3.13 --with 'opencv-python-headless>=4.12,<5' --with 'pillow>=11,<13' \
  .scratch/photo-culling/sharpness_prototype.py /absolute/path/to/photos /absolute/path/to/report.html
```

Use `--method large` to review Large's groups, or `--yunet /absolute/path/to/yunet.onnx` to enable the optional face comparison. The checkpoint and report live outside the repository.

On the 14 Base stacks from the private Fujifilm sample, the prototype suggested no frame. Eight stacks had comparable details with a small or inconsistent sharpness margin and six had insufficient matching detail. The pass took about 26 seconds. The project owner found this experiment less useful than automatic grouping on the same photos. Synthetic checks found the intentionally sharp frame despite a camera shift and abstained for ties, unrelated scenes, or insufficient texture. Validate coverage and precision on a labeled sample with intentional focus misses before using the suggestion in the app.
