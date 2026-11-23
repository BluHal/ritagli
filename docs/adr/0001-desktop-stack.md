# Desktop stack for the carousel editor

Use Tauri 2 with Rust, a TypeScript interface, and Canvas 2D as the starting stack for the offline macOS and Windows app. Rust handles local file access, import, and background thumbnail generation so the interface can stay responsive during import. TypeScript handles the interface and editor interactions, and Canvas 2D draws the composition.

## Validation before confirming Tauri

Run the same workflow on macOS and Windows. Tauri uses WKWebView on macOS and WebView2 on Windows, so the editor must be checked on both rendering engines.

- Import 2,000 synthetic photos at roughly 24 megapixels each. Measure time to the first visible thumbnails and scroll the library while thumbnails are still being generated.
- Fill all 20 slots in Monthly. Drag and crop photos, including one that spans two slides. Aim for 60 frames per second on a 60 Hz display during scrolling and dragging, and check for individual frame stalls that the average can hide.
- Export numbered JPEGs and verify that positions, crops, fills, and continuity across slide boundaries agree with the preview.

Keep Rust with Slint and Skia as the alternative if measurements identify the WebView as the bottleneck.
