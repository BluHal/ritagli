# Preview a built-in Template before replacing a Composition

**Status:** resolved

## Parent

[Specification](../spec.md)

## What to build

Reuse the built-in Template preview when choosing a replacement through Change template. Keep the existing replacement confirmation and restoration path.

## Acceptance criteria

- [x] Open the same full preview for each built-in Template from Change template, including metadata and navigation through the final slide.
- [x] Closing the preview preserves the project and returns to the Template browser. Use this template opens the replacement confirmation. Canceling confirmation preserves the Composition.
- [x] Confirming applies the previewed editable layout with empty slots. Restore the previous Composition with its Originals and crops.
- [x] Check offline operation with pointer and keyboard at 760 × 600.

## Blocked by

- [02 — Preview built-in Templates](02-preview-built-in-templates.md)

## Comments

Implemented in 7c16d1a on [codex/ritagli-spec-17](https://github.com/BluHal/ritagli/tree/codex/ritagli-spec-17).

Change template opens the same preview and requires the existing explicit confirmation before replacing the Composition. Canceling returns to the chosen catalog card. Restore layout recovers the earlier Composition and its Placements and crops.

The offline compact browser flows cover preview, cancellation, confirmation, empty replacement, and restoration. The macOS bundle exercised Wide to Detail through slide 5, canceled the confirmation, applied the template, and restored the original Grid and crop.

The installed Windows build previewed Wide to Detail, canceled and confirmed replacement, and restored the earlier Grid and crop. [Installed Windows run](https://github.com/BluHal/ritagli/actions/runs/45971408503)

[Original GitHub record](https://github.com/BluHal/ritagli/issues/20)
