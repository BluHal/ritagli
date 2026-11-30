# Mixed JPEG and MP4 export

**Status:** ready-for-agent

## What to build

Export the whole carousel as one ordered local file per slide. See the [beta specification](../spec.md).

## Acceptance criteria

- [ ] Export a mixed carousel offline and verify static slides produce JPEG and video slides produce MP4.
- [ ] Compare decoded output to preview for cuts, crop, text, overlays and grid dividers.
- [ ] Check numbering, dimensions and clip duration against the documented playback behavior.

## Blocked by

- [07](07-format-preview-jpeg.md)
- [08](08-video-library-editor.md)
