# Photo selection implementation

[Specification](spec.md) · Integration branch `codex/photo-culling`

| Ticket | Blocked by |
| --- | --- |
| [01 Review an Album and save its Shortlist](issues/01-review-an-album.md) | |
| [02 Use an Album's Shortlist in the editor](issues/02-use-shortlist-in-editor.md) | 01 |
| [03 Review incoming photos while importing to an Album](issues/03-review-photos-during-import.md) | 01 |
| [04 Group similar photos during Album review](issues/04-group-similar-photos.md) | 01 |
| [05 Compare two photos from a Photo Stack](issues/05-compare-stack-frames.md) | 03, 04 |

## Resolved

- [01 Album review and Shortlist](issues/01-review-an-album.md#answer)
- [02 Editor Shortlist](issues/02-use-shortlist-in-editor.md#answer)
- [03 Incoming import review](issues/03-review-photos-during-import.md#answer)
- [04 Local photo grouping](issues/04-group-similar-photos.md#answer)
- [05 Photo Stack comparison](issues/05-compare-stack-frames.md#answer)

## Integration review

- Standards review restored immediate placement of ordinary imports while preserving Shortlist scope and consolidated shared preview loading.
- Specification review kept the other comparison frame fixed when a thumbnail already visible in either pane is selected.
- Verified integration commit `2b2b99e` with the production frontend build, 64 WebKit workflows, 12 JavaScript tests, and 6 Rust tests. The three offline MPS worker checks passed. Packaged macOS validation is recorded in `docs/PHOTO_STACK_VALIDATION.md` on the integration branch.
