# StackJet VS Code Extension

Early preview integrating the StackJet AI-native DVCS into VS Code:

## Features
- Source Control view with Added / Modified / Deleted groups (driven by `stackjet status --json`).
- Auto-detects Git-only workspace (`.git` present, no `.stackjet`) and offers Initialize vs Migrate history actions.
- Commit command (snapshot + commit).
- Manual & auto refresh.
- Open Hub link command.
- File diff command (opens a base vs current diff using virtual documents backed by `show`).
- Rich per-file hunk diff (experimental) using `diff --path` for structured hunks.
- Context-limited rich per-file hunk diff (experimental) using `diff --path --context <n>` allowing focused slices of changes (default 3 context lines, configurable).
 - Interactive context picker (`StackJet: Pick Diff Context`) to set default hunk context and immediately view a rich diff.
- Push & Pull commands (invoke `stackjet remote push/pull`).
- AI Review command (runs `stackjet ai review` and streams output to an output channel).
- Configurable CLI path & Hub base URL.
- Lightweight status caching (5s) reused by diff picker to reduce redundant CLI calls.
- Status bar button dynamically switches between Init / Init or Migrate / Refresh states.
- Explorer tree views:
	- StackJet Branches (shows current branch with asterisk, supports quick switching).
	- StackJet History (recent commits; open summary & per-file diffs from context commands).
	- StackJet AI Results (shows last AI Search hits or Ask context snippets).
- Branch create / delete from commands & branch view title/context menus.
- AI Search (choose strategy: linear or bucket) and AI Ask commands populate AI Results view.
- AI Search now displays similarity scores (normalized dot product) beside each hit.
- Open AI Hit command (click / context) opens the file or symbol at its line.
- AI Rebuild command to rebuild embeddings & bucket ANN with configurable dimension.
- AI Intent command parses natural language into actionable StackJet command suggestions.
- File system watcher debounced refresh (750ms) keeps status & views updated after edits.

## Default Branch
The default branch for new StackJet repositories is now `master` (previously `main`). Existing repositories using `main` continue to work; the extension attempts to interoperate with both.

## Requirements
Install the StackJet CLI (`stackjet` or `STACKJET`) and initialize a repo containing a `.stackjet/` directory. The extension auto-checks the CLI version (minimum recommended 0.1.0) and will warn if lower.

## Settings
- `stackjet.cliPath`: Executable name/path (default `stackjet`).
- `stackjet.hubBaseUrl`: Hub URL (default `http://localhost:3000`).
- `stackjet.statusRefreshIntervalMs`: Auto refresh interval (ms, 0 = disabled).
- `stackjet.diff.context`: Default context lines for rich diff hunks (0 = only changed lines; larger numbers widen surrounding unchanged context). Default 3.
	- Use the command palette: `StackJet: Pick Diff Context` for a QuickPick of common sizes (0,1,2,3,5,8,10). This updates the workspace setting and opens a rich diff.

## Roadmap
- Rich inline hunk diff (enhanced parsing beyond current virtual docs).
- Intent & AI trace surfacing.
- Hub authentication & proposal / stack interactions.
- Ignore-aware file filtering beyond CLI snapshot (direct file watching).
- Inline commands to propose / stack / pipeline actions.
- Quick open from AI hit to underlying file (for file: embeddings) – planned.
- Multi-workspace root support with per-root providers.

## Development
```
npm install
npm run build
```
Load `stackjet-vscode` folder into VS Code as an extension host workspace and press F5.

## License
Experimental – subject to change.
