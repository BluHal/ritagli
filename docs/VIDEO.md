# Local video

The desktop library accepts MP4 files containing H.264 video up to 128 MiB, alongside JPEG and PNG. Clips are linked from their original paths. The installed webview supplies the decoder.

Composition playback is silent. Clips start together, shorter clips hold the last frame, and playback loops after the longest clip ends. The Library's large preview includes native playback controls.

A slide with playable video exports as a silent MP4. A placement whose original clip is unavailable shows the underlying composition in preview and export. The unavailable clip contributes no playback duration. The exported MP4 duration follows the longest playable clip visible on that slide. Shorter clips retain the last decoded frame. Static slides export as JPEG. MP4 encoding uses the desktop webview's canvas capture and MP4 recorder.
