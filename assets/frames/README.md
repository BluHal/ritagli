# Retro camera frames

The seven artworks were generated for Ritagli using the built-in OpenAI ImageGen tool on 2026-11-27. The reference inputs were rear views of the depicted cameras and the approved six-image contact sheet. This directory bundles the generated artwork as WebP. Camera designs and marks belong to their respective owners.

The production pass keyed out the green LCD, preserved the isolated camera silhouettes, trimmed exterior padding on the cutouts, and encoded the files with an alpha channel. The [catalog](../../src/camera-frames.ts) stores normalized aperture vertices and rotation for the two tabletop scenes.

## Generation prompt

> Product photograph asset at high resolution, a single final artwork, no grid. Reference image 1 is a real camera for exact model geometry, reference image 2 is the approved contact sheet for angle, color and composition. Subject: {{subject}} {{layout}} Replace the displayed demo photo with a completely flat saturated chroma green (#00FF00) region entirely contained within the original LCD image area; even green to every corner, flat and sharp edged, no reflections or UI, no green anywhere else. The green will be removed for a replaceable photo aperture. Retain faithful proportions, actual instrument details, natural photographic surfaces. No extra overlay text or watermark.

For isolated cameras, the layout instruction was “Perfectly straight-on orthographic rear silhouette, the whole body very large in view with a small margin, isolated on genuinely transparent background. No ground plane, no cast shadow outside the silhouette.”

For tabletop scenes, the layout instruction was “Full-bleed photograph with no exterior border or transparency, fill the entire portrait canvas edge to edge with the tabletop.”

| Asset | Subject instruction | Hardware reference |
| --- | --- | --- |
| `leica-m10` | black chrome Leica M10, exact rear from reference image 1, isolate the camera in the top left of the approved sheet. | [Leica Camera AG rear image](https://leica-camera.com/en-US/photography/cameras/m/m10-black) |
| `fujifilm-x100v` | silver Fujifilm X100V, exact rear from reference image 1, isolate the camera in the top middle of the approved sheet. | [Fujifilm press image published by New Atlas](https://newatlas.com/digital-cameras/fujifilm-x100v/) |
| `sony-dsc-w55` | silver Sony Cyber-shot DSC-W55, exact rear from reference image 1, isolate the camera in the top right of the approved sheet. | [Sony DSC-W55 rear reference at Crutchfield](https://www.crutchfield.com/p_158DSCW55/Sony-Cyber-shot-DSC-W55-Silver.html) |
| `canon-ixus-70` | Canon Digital IXUS 70, exact angular rear from reference image 1, match the brushed silver model at bottom left in the approved sheet. | [Canon IXUS 70 rear photograph by aeroblueDE](https://www.etsy.com/listing/1687240203/canon-ixus-70-digitalkamera-powershot) |
| `leica-m10-walnut` | black Leica M10 on dark warm walnut, precisely match bottom MIDDLE cell of approved sheet. Frame in a portrait 4:5 crop, almost overhead, camera gently rotated counterclockwise, generously sized with its entire silhouette, all four LCD corners and slight margin clearly visible. Keep scene simple, no props. | [Leica Camera AG rear image](https://leica-camera.com/en-US/photography/cameras/m/m10-black) |
| `sony-dsc-w55-coffee` | silver Sony DSC-W55 on warm oak, precisely match bottom RIGHT cell of approved sheet, portrait 4:5 crop. Keep the camera large and screen unobstructed. The ceramic cup visibly filled with coffee is cut off at upper left, the open paperback's pages are visible at upper right, and dark tortoiseshell eyeglasses enter lower right. All three items must appear. Gentle daylight, overhead, slight counterclockwise rotation. | [Sony DSC-W55 rear reference at Crutchfield](https://www.crutchfield.com/p_158DSCW55/Sony-Cyber-shot-DSC-W55-Silver.html) |
| `sony-dsc-w55-hot-pink` | Sony Cyber-shot DSC-W55, same authentic rear geometry, dial, optics and buttons as reference photo 1 and top-right cell of approved sheet, in a distinctive high-saturation early-2000s HOT PINK / shocking FUCHSIA anodized-metal finish, retain black LCD surround and polished silver controls. Strong #ff218f pink with rich metallic highlights, no pastel. | [Sony DSC-W55 rear reference at Crutchfield](https://www.crutchfield.com/p_158DSCW55/Sony-Cyber-shot-DSC-W55-Silver.html) |
