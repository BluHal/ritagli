# Issue Tracker

Track issues and specs as local Markdown files.

- Store each feature in `.scratch/<feature-slug>/`.
- Store its spec in `spec.md` and each issue in a separate `issues/<NN>-<slug>.md` file, numbered from `01`.
- Record triage state on a `Status:` line using [Triage Labels](triage-labels.md). Append discussion under `## Comments`.
- To publish a spec or issue, create the corresponding file. To fetch a ticket, read its file or resolve its number within the relevant feature.

## Wayfinder

Store the map in `.scratch/<effort>/map.md` and its child tickets in `issues/` under the same directory. Record `Type:` and any `Blocked by:` ticket numbers in each child. Work on the first unclaimed ticket whose blockers are resolved. Set its status to `claimed` before starting. When done, append `## Answer`, set its status to `resolved`, and link the decision from the map.
