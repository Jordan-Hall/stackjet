# StackJet Rust

Rust port of the StackJet AI-aware DVCS. Currently implements:

- Repository init, snapshot, commit (full & partial via staging)
- Status, diff (file + repo), branch management, log (linear or full graph traversal)
- Fast-forward & three-way merge with conflict markers plus `merge --continue` / `--abort` workflow persistence
- Remotes (file://) push/pull with fast-forward safety
- AI indexing, embeddings, search, graph, ask
- Basic TUI summary screen
	- Also auto-launches as a fallback when invoked without a subcommand or when CLI parse errors occur (see Fallback section below)

## Command Parity Roadmap

The TypeScript CLI exposes more commands. Rust placeholders added (returning `{ "error": "not_implemented" }`) to reserve names:

Implemented:
- init, snapshot, commit, status, diff, branch, merge, remote, log, tui, ai
- refs (shows head, branches, main), show (object inspection with `--payload-only` / `--raw`), gc (garbage collect unreachable objects, `--dry-run` supported)
- embeddings (top-level alias: build or search depending on --query / --search flags)
- origin (list / set active; auto-create minimal origin from URL or id)
- auth (login via --token for active origin, whoami when no token)
- save (snapshot + commit with auto message heuristic enriched with top changed basenames; reports unchanged when no diff)
- graph-build (regex-based relative import dependency edges for *.ts/tsx/js/jsx at HEAD)
- graph (semantic graph via ai subsystem builder)
- prompt detect (provider detection placeholder)
- login-clone (set origin + token from env)
- propose (list/create/show lightweight proposals stored in meta)
- stack (list/create/show/add simple stacks referencing item ids)
- pipeline detect (heuristic build/test/lint/typecheck step suggestions) + run/list recording of executions
- mcp (list providers / run builtin echo tool + file-based provider extension via `--file`)
 - mcp (list providers / run builtin echo tool + file-based provider extension via `--file` + builtin `continue` provider with `list_files`, `read_file`, `ai_search` tools)
- git passthrough (invoke system git)

Recent Enhancements Added:
- Rename detection (`diff --detect-renames`) with similarity heuristic (>=0.80)
- Whitespace ignoring (`diff --ignore-whitespace`)
- Repository diff stats (`diff --stat` for repo-level changes)
- Unified patch and summary output for file diffs (`--unified`, `--summary`)
- Merge continuation & abort workflow (`merge --continue`, `merge --abort`)
- GC dry-run safety (`gc --dry-run` yields `would_delete`)
- Show output filters (`show --payload-only`, `show --raw`)
- Save message enrichment with top changed basenames
- Pipeline run persistence (`pipeline --action run | list`)
- External MCP provider ingestion via JSON file (`mcp --action list --file providers.json`)
- Full graph traversal log (`log --full-graph`)
- Git-style multi-file patch output (`diff --git-style`) producing a combined `patch` string with `diff --stackjet a/ b/` headers
- Path-only change listing (`diff --name-only`) returning `{ "paths": [ ... ] }`
- Name+status change listing (`diff --name-status`) returning `{ "name_status": [ { status: "M", path: "..." }, { status: "R", from: "a", to: "b" } ] }`
- Unified patch application command (`apply` subcommand) accepting patch via file (`--file`) or stdin
- Submodule lifecycle: add/list/show/remove/update/sync (with `submodule sync --init` for first clone and `--update` to fetch & fast-forward; optional commit pin per module; metadata at `.stackjet/meta/submodules.json`)
- Git migration command (`migrate-git <path> [--limit N]`): imports real git commits oldest-first via `git rev-list --all`, materializes blob objects and a (current limitation) flattened tree per commit, and writes StackJet commits linearly (multi-parent merges are linearized by taking first parent). Falls back to branch head enumeration if rev-list invocation fails.
- Parallel snapshot flag scaffold (`snapshot --parallel`) now implemented with a feature-gated rayon parallel blob hashing path that guarantees identical tree IDs to the sequential snapshot.

Remaining Ideas / Roadmap:
- Richer proposal/stack semantics (link to commits, diff summary)
- Expanded MCP provider/tool integration (execute external tools, streaming logs)
- Semantic/AST diff views & structural change detection
- Enhanced TUI panels (log graph, pipeline runs, proposals, AI search integration)
- Incremental AI index updates keyed by tree hash
- Advanced GC (packing/compaction, reachability Bloom filters)
- Parallel diff & rename similarity optimization

## Usage

```
stackjet --json init
stackjet --json commit --message "msg"
stackjet --json merge feature
stackjet --json ai index
stackjet --json ai search --query symbol --k 5
```

New examples:
```
stackjet --json refs
stackjet --json show <object_id>
stackjet --json gc
stackjet --json embeddings --dim 16
stackjet --json embeddings --query term -k 3
stackjet --json origin            # list origins & active
stackjet --json origin --set https://example.com/repo.git   # create + set
stackjet --json auth --token secret-token-123               # login for active origin
stackjet --json auth                                        # whoami (masked token)
stackjet --json save                                        # auto commit with heuristic message
stackjet --json graph-build                                 # build import edge list
stackjet --json graph                                       # build semantic graph (nodes/edges summary)
stackjet --json prompt detect                               # list local providers (placeholder empty)
stackjet --json login-clone --url https://example.com       # create/set origin + token from env STACKJET_TOKEN
stackjet --json propose --action create --title "My Change" # create proposal
stackjet --json propose --action list                       # list proposals
stackjet --json stack --action create --name "My Stack"     # create stack
stackjet --json stack --action add --id <stack_id> --add X  # add item id to stack
stackjet --json pipeline                                    # detect pipeline steps (build/test/etc)
stackjet --json mcp                                         # list MCP providers/tools
stackjet --json mcp --action run --tool echo                # run builtin echo tool (input via env STACKJET_MCP_INPUT)
stackjet --json mcp --action run --provider continue --tool ai_search  # semantic search via MCP (STACKJET_MCP_INPUT="query|k=8|strategy=bucket|buckets=16")
stackjet --json git status                                  # passthrough to system git
stackjet --json ai chat --prompt "How many commits?"        # lightweight local chat (heuristic only if no model)
stackjet --json ai chat --model mistral --prompt "Summarize recent changes"  # invoke `ollama run mistral` (stdout captured)
stackjet --json ai intent --text "show me what changed"     # map free text to candidate CLI intents
stackjet --json ai intent --text "commit my work" --model mistral  # model assisted intent extraction
```

### Diff Enhancements

The Rust port adds AI-friendly diff capabilities:

Flags (used with `diff`):
- `--summary`  Add a `summary` object containing added_lines, removed_lines, changed_blocks, original/modified line counts, and a similarity ratio (1.0 == identical).
- `--stat`     When omitting `--path` (repo-level diff), include per-file added/removed line counts under `stat`.
- `--unified`  Include a `patch` field with unified diff style hunk headers (`@@ -a_start,a_lines +b_start,b_lines @@`).
- `--detect-renames` Detect renames (emits `{ "kind": "renamed", "from": "a", "to": "b", "similarity": 0.93 }` entries)
- `--ignore-whitespace` Skip changes where only whitespace differs
- `--git-style` Emit a single git-like multi-file patch string (under `patch`) with `diff --stackjet` headers and per-file hunks
- `--name-only` Output only the changed (or added/deleted/renamed target) file paths
- `--name-status` Output git-like status entries (A/M/D/R) including rename pairs and similarity

Examples:
```
stackjet --json diff --path src/lib.rs --summary --unified
stackjet --json diff --stat          # repository-wide added/modified/deleted + per-file line stats
stackjet --json diff --git-style     # repository-wide multi-file patch
stackjet --json diff --name-only     # just changed paths
stackjet --json diff --name-status   # status codes with optional rename entries
```

### Applying Patches

The `diff --git-style` output now mirrors git semantics for file lifecycle events:
- Added files: headers show `diff --stackjet /dev/null b/<path>` with `--- /dev/null` then `+++ b/<path>`
- Deleted files: headers show `diff --stackjet a/<path> /dev/null` with `--- a/<path>` then `+++ /dev/null`
- Modified files: headers show `diff --stackjet a/<path> b/<path>`

The `apply` command supports two modes:
1. Tolerant (default): Best-effort line application; ignores context mismatches and applies additions/deletions linearly. Suitable for partially stale patches or AI-generated diffs.
2. Strict (`--strict`): Validates each hunk's context & deletions against the current file content. If a mismatch is found for a modified file, that file's patch is marked failed (it does not fallback internally). Added and deleted files are fast-pathed (no context required) to reduce false negatives.

Output schema examples:
```
stackjet --json apply < patch
{
	"ok": true,
	"strict": false,
	"applied": [ { "path": "src/lib.rs", "ok": true, "mode": "tolerant" } ]
}

stackjet --json apply --strict < patch
{
	"ok": true,
	"strict": true,
	"applied": [
		{ "path": "src/lib.rs", "ok": true, "mode": "strict" },
		{ "path": "old.txt", "ok": true, "mode": "strict", "deleted": true },
		{ "path": "new.txt", "ok": true, "mode": "strict", "added": true }
	]
}
```
Failure reporting (strict mode) includes `error` and `failure_reason` fields (e.g. `context_mismatch`, `delete_mismatch`, `hunk_a_start_out_of_range`).

Generate a patch then apply it later or elsewhere:
```
PATCH_JSON=$(stackjet --json diff --git-style)   # capture JSON
echo "$PATCH_JSON" | jq -r .patch > changes.patch
stackjet --json apply --file changes.patch       # apply from file

# Or directly via stdin:
stackjet --json diff --git-style | jq -r .patch | stackjet --json apply
```
Response JSON includes an `applied` array with per-file results and `strict` boolean. Use `--strict` when you need deterministic validation; omit it for resilient application over partially drifted working trees.

### Submodules

Lightweight submodule pointers are tracked in `.stackjet/meta/submodules.json` (schema: `{ "modules": [ { "path": "lib/foo", "url": "https://example.com/foo.git", "commit": "<optional pinned sha>" } ] }`).

Lifecycle commands:
```
stackjet --json submodule add lib/foo https://example.com/foo.git --commit <sha?>
stackjet --json submodule list
stackjet --json submodule show lib/foo
stackjet --json submodule update lib/foo --commit <new_sha?>   # modify pin (or remove pin by omitting flag)
stackjet --json submodule remove lib/foo
stackjet --json submodule sync --init                         # clone any missing module working trees (depth=1)
stackjet --json submodule sync --update                       # fetch + checkout pinned commit OR main/master tip
```
Semantics:
- `sync --init` performs shallow clones (depth=1) to minimize bandwidth.
- `sync --update` fetches origin (depth=1) and either hard-resets to `origin/main`/`origin/master` (unpinned) or checks out the pinned commit (pinned).
- Removal updates metadata only (working directory left intact unless manually removed).
- Update modifies only the metadata commit pointer; actual checkout occurs during `sync --update`.

Roadmap:
- Recursive module support and aggregate operations (e.g. `clone --with-submodules`).
- Treat submodule paths as logical pointer entries in diff/apply (avoid line diff of nested repos).

### Git Migration (Implemented First Pass)

`stackjet --json migrate-git /path/to/git [--limit N]` performs a linear import:
1. Enumerates all commits (`git rev-list --all`), truncates if `--limit` supplied, reverses to process oldest-first.
2. For each commit: captures metadata (`git show -s --format=%P%n%ct%n%an%n%B`), enumerates files (`git ls-tree -r --name-only <sha>`), exports each blob (`git show <sha>:<path>`), writes StackJet blob objects, and constructs a single-level tree (current limitation: directory structure flattened—roadmap item).
3. Writes a StackJet commit referencing previous imported commit (multi-parent merges linearized by selecting the first parent only—roadmap item for full DAG parent retention).
4. Updates refs: sets `head`, creates/import branch alias `import`, sets `main` if unset.
5. On failure to execute rev-list or other git commands, gracefully falls back to reporting branch heads (legacy behavior) without import.

Output example after successful import:
```
{
	"ok": true,
	"git_repo": "../myrepo",
	"imported": 42,
	"head": "oj_<commit_id>",
	"branches": [ { "name": "main", "head": "<sha>" }, ... ]
}
```
Current limitations (roadmap): directory hierarchy reconstruction, preservation of exact merge parent sets (true DAG), efficient packfile reuse instead of per-blob `git show`.

### Scaling & Performance Strategy

Design targets: multi-billion line monorepos, deep histories, rapid diff & search. Roadmap pillars:
1. Content Chunking & Compression: split large blobs into fixed-size (e.g. 4KB) chunks for dedup + delta compression packs; maintain pack index (fan-out directory + bloom filters for reachability queries).
2. Parallel Hashing & Snapshot: (INITIAL IMPLEMENTED) feature-gated rayon path (`--parallel`) parallelizes blob hashing while preserving deterministic tree IDs via sorted discovery + hierarchical rebuild. Future: incremental snapshot (mtime/size heuristic -> hash confirm) and work stealing for very large file sets.
3. Sparse Checkouts & Partial Trees: allow materializing only selected subpaths; tree objects remain global while working set limited.
4. Accelerated Diff: fallback to histogram diff for large files; parallelize per-file diffs and rename similarity scoring; cache file similarity signatures (e.g. minhash).
5. Indexing Layers: maintain symbol/embedding/graph indexes keyed by tree hash to enable O(1) reuse on revert/branch switch.
6. GC & Packing: periodic compaction merging small object files into pack archives with offset tables; bloom filters to skip irrelevant packs during reachability.
7. Submodule Aggregation: treat submodules as independent stores with aggregated virtual tree for global operations (log / search spanning modules) without merging storage.
8. Migration Optimization: stream git pack files directly, avoid full checkout; reuse existing compressed git objects by translating headers when feasible.

Incremental implementation will prioritize chunked blob storage + parallel snapshot first, then pack indexing, then sparse working sets.

### Snapshot Parallel Mode

Build with the `parallel` cargo feature (default disabled to keep dependency surface small) and invoke:
```
cargo build --features parallel
stackjet --json snapshot --parallel
```
Returns: `{ "ok": true, "tree": "<id>", "parallel": true }`.

Determinism: The parallel implementation reproduces the exact tree ID of the sequential path (verified by test) by performing a deterministic ordered walk for path enumeration and then reconstructing the directory hierarchy post parallel blob writes.

### TUI Fallback Behavior

Invocations behave as follows:
- `stackjet` (no arguments) → launches interactive TUI.
- `stackjet --json` (only global flags) → emits a JSON status summary with `"reason": "no_args"`.
- Parse errors (e.g. unknown flag) with `--json` → JSON status summary with `"reason": "parse_error"`.
- Explicit `stackjet tui` subcommand → TUI (interactive unless `--json`).

The JSON summary always includes: `ok`, `head`, `branch`, `tree`, `staged`, and optional `reason`.

### Quality / Status

All current integration tests pass (diff features, TUI fallback, merge, remote, proposals, stacks, pipeline detection, AI indexing/search). The diff engine uses a Myers O(ND) algorithm for efficient line-level diffs and post-processing context compression. Repo snapshotting respects `.stackjetignore` patterns plus the implicit `.stackjet/**` exclusion.

Pending / future ideas: semantic/AST diff views, richer proposal-to-commit linkage, expanded TUI panels, incremental AI index updates.

## Architecture Overview

The Rust CLI is structured around a thin `main.rs` that performs argument parsing (via `clap`) and delegates nearly all operational logic to feature-specific handler modules under `handlers/`. Each handler exposes a `handle(...)` (or similarly named) function that encapsulates business logic for its command domain. This keeps the top-level dispatch readable and minimizes merge conflicts when evolving individual features.

Key handler modules (non-exhaustive):

- `handlers/diff.rs` – Repository & file diffing (rename detection, stats, unified & git-style patch emission, name-only / name-status modes, whitespace ignore, similarity heuristics).
- `handlers/apply.rs` – Patch application engine (tolerant vs strict validation, CRLF normalization, trailing-context tolerance, per-file success reporting).
- `handlers/stage.rs` – Staging area management (add/remove paths, list staged entries, clear, partial commit support).
- `handlers/commit.rs` – Commit creation (full & partial using staged tree overlay) plus auto message enrichment used by `save`.
- `handlers/status.rs` – Working tree + staging status summarization (counts, changed paths, branch/head metadata) and TUI summary integration.
- `handlers/branch.rs` – Branch CRUD & head manipulation (create, list, delete, checkout-like head move semantics).
- `handlers/log.rs` – Linear or full graph traversal log serialization (topological / parent-first ordering for full graph mode).
- `handlers/merge.rs` – Fast-forward detection, 3‑way merge, conflict marker injection, persisted merge-in-progress state (`merge --continue` / `--abort`), emits parent commit array on success.
- `handlers/remote.rs` – Minimal file:// remote add/remove/list plus push/pull (fast-forward safety) with object transfer.
- `handlers/gc.rs` – Reachability walk from refs + optional dry-run deletion planning for unreachable blobs/trees/commits.
- `handlers/show.rs` – Object inspection with optional payload-only / raw output filters and basic JSON schema tagging by object kind.
- `handlers/ai.rs` – AI subcommands: index build, embeddings (build/search), semantic graph build & query, ask (embedding similarity + lightweight heuristic answer composition).
- `handlers/mcp.rs` – Model Context Protocol style provider/tool listing & execution (builtin `echo` tool + file-based provider extension).
- `handlers/origin.rs` – Origin list/set with persistence to `.stackjet/meta/origins.json` (auto-creation from URL or id heuristics) and active origin tracking.
- `handlers/auth.rs` – Token storage / retrieval per origin (`auth --token` login, whoami output with masked token).
- `handlers/submodule.rs` – Submodule metadata lifecycle (add/list/show/update/remove/sync) and shallow clone/update orchestration.
- `handlers/migrate_git.rs` – Git repository linear import (oldest-first, flattened tree limitation, first-parent linearization) with graceful fallback when git tooling unavailable.
- `handlers/output.rs` – Unified output helper ensuring every command consistently respects `--json` (centralized serialization & plain-text fallback for future non-JSON UX paths).
- `handlers/common.rs` – Shared conveniences (cwd resolution, summary output fallback, minor utilities consumed by multiple handlers).

Supporting internal modules (outside `handlers/`) implement storage (`object_store`, refs), diff algorithm (Myers O(ND) core + presentation), AI indexing (symbol extraction, embeddings, simple graph), and utility functions. Handlers orchestrate these primitives rather than embedding heavy logic directly, enabling future reuse (e.g. a daemon or language server front-end) with minimal refactor.

### Output Unification

All user-facing command responses flow through `handlers/output::output(json_enabled: bool, value: serde_json::Value)`. This centralizes JSON vs plain text branching and reduces duplication of `if json { println!(...) }` scaffolding. New handlers should assemble a `serde_json::json!({ ... })` payload and invoke `output(...)`. For richer interactive experiences (e.g. future extended TUI screens) the plain-text arm can be expanded without touching each individual handler.

### Extending the CLI

To add a new top-level command:
1. Define the `clap` subcommand & flags in `main.rs` (or split into a dedicated args module if complexity grows).
2. Create a `handlers/<feature>.rs` with a `pub fn handle(args, json)` entry point.
3. Implement logic using existing store / refs / diff / AI primitives (prefer small helper functions colocated or in a domain module).
4. Emit output exclusively via the unified `output()` helper.
5. Add integration tests invoking `stackjet --json <command>` (follow patterns in `tests/`).

Beneficial patterns:
- Keep side-effecting filesystem writes isolated (easy to audit & mock later).
- Return early with structured error JSON (`{ "ok": false, "error": "..." }`)—tests rely on substring matching, so keep error keys stable.
- Favor deterministic ordering (sort vectors) for stable test assertions.

### Warning Cleanup & Future Refactors

Some unused struct fields and imports remain (e.g. patch hunk metadata preserved for potential future extended diff validation). These are intentionally left to avoid churn until adjacent roadmap items (semantic diffing, streaming patch apply) are undertaken. When trimming, prefer adding unit tests around any logic relying on currently unused fields before removal.

This modular architecture aims to keep iteration velocity high while maintaining clarity—individual handlers are independently comprehensible and test failures localize quickly to a single domain file.

### AI Chat & Intent Parsing

Two experimental subcommands extend `ai`:

- `ai chat` – Accepts free-form user input (`--prompt ...`). If `--model <name>` is supplied it attempts to invoke a local `ollama run <name>` process, writing the composed prompt to stdin and capturing stdout. Alternatively `--cmd "<shell>"` can be used to run any program that consumes the prompt on stdin and returns a response on stdout (enables integration with other open-source inferencers). Without a model/cmd the CLI returns only the echoed prompt (future: heuristic summarization).

- `ai intent` – Converts natural language into one or more probable StackJet CLI intents. Output schema:
	`{ "ok": true, "input": "...", "intents": [ { "command": "status", "args": [], "rationale": "User mentioned status", "confidence": 0.6 }, ... ] }`
	A lightweight heuristic layer fires when no model is present (keyword based). If a model or custom `--cmd` is set, the first returned intent (index 0) attempts to parse a JSON object from the model's stdout (fields: command, args[], rationale, confidence). Any parse failure is ignored gracefully and only heuristic intents are emitted.

Flags accepted on `ai` root that apply to these subcommands:
- `--model <name>` – Convenience wrapper for `ollama run <name>` (assumes `ollama` available on PATH). The full prompt (system + user) is piped to stdin of the process.
- `--cmd <shell string>` – Arbitrary shell command to execute (e.g. `--cmd "python scripts/my_intent_model.py"`). Receives prompt via stdin.

Chat Prompt Formatting: The CLI wraps inputs with lightweight role tags:
```
[SYSTEM]
<system text>
[USER]
<user prompt>
[ASSISTANT]
```
Your external tool can leverage these tags for role conditioning; any stdout is returned verbatim as `model_output`.

Example intents:
```
stackjet --json ai intent --text "what changed since last commit?"
stackjet --json ai intent --text "stage and commit my edits" --model mistral
stackjet --json ai intent --text "merge feature into main"
```

Security Note: The `--cmd` pathway executes a shell; ensure you trust the command content (avoid interpolation of untrusted user text when constructing the `--cmd` string). The model invocation is best-effort; failures simply yield heuristic intents.

## Next Steps
- Deepen parity with TS advanced workflows (proposal diffing, stack operations chaining)
- Enhance TUI with panels (status, branches, AI search results)
- Conflict resolution workflow (merge --continue style)
- Incremental AI indexing keyed by tree hash
- Warning cleanup & performance tuning
