# Photo display latency

## Expected behavior

- A photo should appear at full editor preview quality within 500 ms of placement on the Composition.
- The visible photo in the Photo Library picker should appear at the same quality within 500 ms of selecting the maximum thumbnail size.
- Preserve a visible thumbnail through changes in picker zoom. When the sharp rendition takes longer, show an available thumbnail and replace it in place as soon as the sharp rendition is ready.
- Use the same 1250-pixel rendition for the picker at maximum zoom and the editor canvas. Export continues to render from the Originals.

## Acceptance

Use an isolated release build on the reference Apple-silicon Mac. Test synthetic 24-megapixel JPEGs and PNGs, including alpha, on the first placement after import and on the first transition to maximum picker zoom. Run each flow with a cold application cache and repeat with the cache populated. Measure the elapsed time from input to the first rendered photo and to the sharp rendition. Include a large Photo Library to exercise visible thumbnail loading alongside the interactive request.

Verify the equivalent flows on Windows separately.
