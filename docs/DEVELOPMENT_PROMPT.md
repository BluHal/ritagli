# Development Prompt

This prompt records the original implementation kickoff. For redesign work, use the current [Product Brief](PRODUCT_BRIEF.md) and [design direction](../DESIGN.md).

> Build the first version of the offline desktop carousel editor in this repository. Read `AGENTS.md` for repository rules and `docs/PRODUCT_BRIEF.md` for the agreed product behavior and content. Use the brief as the source of truth and write repository documents, commit messages, code, and comments in English. Communicate with me in Italian.
>
> Start with Tauri 2, Rust, TypeScript, and Canvas 2D. Follow the [desktop stack decision](adr/0001-desktop-stack.md) for the division of responsibilities and the validation checks on macOS and Windows.
>
> Start with an end-to-end workflow using one representative template. Import original JPEG and PNG files by reference, select photos for a project, fill slots by clicking them, crop on the continuous canvas, reopen the saved project, preview the horizontal swipe, and export numbered JPEGs. Verify this workflow with synthetic photos before expanding it to the full template catalog and the remaining brief requirements.
>
> Before calling the first version complete, verify that importing a folder twice avoids duplicate entries, moving a source folder allows relinking, switching templates preserves the photo selection and allows restoring the previous composition, and the preview and export agree across slide boundaries. Check Monthly with all 20 slots filled, export both aspect ratios, and verify the missing-original and empty-slot behaviors separately. Test on each target platform where available and report which builds and workflows you verified.
