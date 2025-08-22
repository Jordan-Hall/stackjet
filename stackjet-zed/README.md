# StackJet Zed Extension (Prototype)

Early integration concept for StackJet inside the Zed editor.

## Goals (MVP)
- Status (categorized) via dispatcher `node dist/dispatcher.js status`.
- Commit flow (snapshot + commit) via dispatcher.
- Open Hub (external, future integration).
- Single-file diff & rich diff with context.
- AI review summary output.
- Push / Pull remotes.
- Persistent diff context preference.

## Stretch
- Inline gutter indicators (requires Zed decoration API access).
- Diff & hunk visualization.
- Intent / AI trace surfacing.
- Push / Pull and remote auth parity.
- AI Review command output panel.
- Quick diff picker leveraging new `show` command (base vs current).

## Design
Because StackJet already exposes a CLI that produces structured JSON, the Zed integration can shell out to it similarly to the VS Code extension. Over time we can embed a lightweight node or WASM module for direct store access.

## Directory Layout
```
stackjet-zed/
  plugin.toml
  src/
    main.ts (optional helper using Deno/JS runtime if supported) // placeholder
```

## Status
This is a placeholder scaffold; Zed plugin APIs evolve—future implementation will flesh out commands once stable public APIs are confirmed.

## Dispatcher Commands

After building:

```
node dist/dispatcher.js status
node dist/dispatcher.js commit --message "feat: change"
node dist/dispatcher.js diff --a <treeId> --b <treeId> --path src/file.ts --context 3
node dist/dispatcher.js diff --path src/file.ts   # auto-resolves --a/--b from status
node dist/dispatcher.js set-context 5
node dist/dispatcher.js get-context
node dist/dispatcher.js ai-review
node dist/dispatcher.js push
node dist/dispatcher.js pull
```

If `--context` is omitted for `diff`, the stored preference (default 3) is used from `.stackjet/zed_prefs.json`.

If `--a/--b` are omitted, the dispatcher will call `status` and use `baseTree` (last commit) and `currentTree` (working snapshot). If no commit exists yet (no baseTree), you must supply both explicitly after creating an initial commit.

### Preference File

`./.stackjet/zed_prefs.json` example:

```json
{ "diffContext": 5 }
```

## Usage (Prototype)
1. Ensure `stackjet` is on PATH and a repo with `.stackjet` exists.
2. Build Zed helpers:
  ```bash
  cd stackjet-zed
  npm install
  npm run build
  ```
3. Run dispatcher commands from repo root (or integrate with future Zed command hooks).
4. Adjust diff context: `node dist/dispatcher.js set-context 0` (only changed lines) or another number.

## Future Architecture
- Direct object store access via WASM for zero process spawn latency.
- Streaming diff + AI trace panels.
- Inline gutter decorations based on status diff categories.
- Background indexer for semantic symbol search integration.
