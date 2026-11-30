# Export for Stories

## Approved scope

Photographers can export an existing 9:16 composition as an ordered sequence of Instagram Stories. Each story is a vertical clip. The first shows the first slide. Each later clip opens on the preceding slide, pans horizontally to its own slide, and holds. The existing Export action continues to write individual slide files. Both options export locally.

See the [platform research](../../docs/INSTAGRAM_STORIES_RESEARCH.md) for the distinction between rendered motion and Instagram's playback across files.

## Editor flow

- Keep Export as the primary button in the editor header. For 9:16 projects, place a disclosure button next to it with the accessible name “Export options”. Its menu contains “Export for Stories”. Give the disclosure visible keyboard focus, allow Escape to close the menu, and restore focus to the disclosure on close.
- Reuse the quiet, dark preview surface. Center the composition in a 9:16 viewport with its story position and file summary outside the artwork, for example “3 MP4s · 1080 × 1920”. Provide Previous, Next, and Play or Pause controls. Enter the preview paused on the first story. Play advances automatically. Right Arrow or Next enters the following story at the beginning of its pan. Left Arrow or Previous restarts the preceding story so the preview can show the effect of backward navigation.
- The preview's primary action, “Choose folder…”, opens the native folder picker. Canceling the picker returns to the preview. Use the existing render progress, error, and completion notice patterns. Report the chosen folder after a successful write and offer to reveal it. Keep the editor selection and canvas position when the preview closes.
- Keep the layout usable at the editor's 760 × 600 minimum. Size the portrait viewport against available height and keep the controls and export action reachable. Use the existing toolbar, dialog, focus, and notice styles.

## Timing and verification

- Match the accepted prototype with silent 1080 × 1920 MP4s, four seconds per story, and a roughly 0.7-second pan at the beginning of each clip after the first. A single-slide composition yields a single stationary clip. Placed videos contribute their opening frames in the preview and the export.
- Verify that the end of a clip and the opening of the next show the same composition for still artwork. Check ordered outputs, a one-slide project, empty frames, unavailable originals, and canceled or failed writes.
- Check a three-story export on Instagram with automatic advance, an early tap, and a backward tap. The preview exercises the rendered motion. Playback delays between files depend on Instagram.
