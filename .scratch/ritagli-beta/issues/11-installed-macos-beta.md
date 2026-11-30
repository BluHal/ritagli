# Validate the installed macOS beta

**Status:** ready-for-agent

## What to build

Exercise the packaged desktop app on the available Mac and record reproducible results. See the [beta specification](../spec.md).

## Acceptance criteria

- [ ] Install and launch the packaged build with isolated local data and record the build and macOS version.
- [ ] Open an alpha project, import native files and folders, relink a moved asset and reopen the saved project.
- [ ] Play a clip and export a mixed carousel offline. Compare the files with preview.
- [ ] Run the large-library and Monthly stress workflows and record results and outstanding defects.
- [ ] Record Windows installed-build validation as pending for a future Windows environment. It is independent of macOS acceptance.

## Blocked by

- [01](01-home-and-paper-album.md)
- [09](09-custom-templates.md)
- [10](10-mixed-export.md)
