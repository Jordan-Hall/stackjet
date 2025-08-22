# StackJet (AI-native Version Control)

An experimental, AI-first version control system that makes prompts, stack PRs, and MCP interactions first-class citizens—while keeping a familiar, friendly DX for developers.

## Vision (MVP)

- Intent- and prompt-native commits: capture developer intent and AI prompt/trace alongside commits for reproducibility.
- Stack PRs: simple linear stacks with metadata and branch refs.
- MCP-aware: integration point for Model Context Protocol providers and tools.
- AI-friendly navigation: maintain a semantic index of files and symbols for quick search and grounding.
- Built-in API server: run locally for peer-like workflows and easy integration.

## Status

Early MVP: `init` and `status` commands, object store, repo config. More coming.

### Developer Experience Roadmap (DX > Git without Cargo-Culting)

Guiding principles:

1. Intent over mechanics: Fewer primitive plumbing verbs; more high-level intentful operations (propose, stack, review, ai commit) that bundle context + trace.
2. AI-native core: Every change can optionally carry semantic trace + graph deltas enabling downstream reasoning (impact, summaries, search grounding) without re-indexing.
3. Fast local semantics: Lightweight, incremental embeddings & symbol graph kept under `.stackjet/` with size-aware pruning (see `gc` roadmap).
4. Opinionated defaults: Automatic primary branch (`master`→`main` fallback), auto pipeline suggestion, auto detection of providers & steps.
5. Progressive disclosure: Power users can still diff/merge/branch explicitly; newcomers lean on `ai review`, `propose`, `stack` flows.
6. Deterministic replay: Stored traces (prompts, tool calls) let CI / reviewers reproduce AI-assisted edits.
7. Minimal friction remote model: Public clone never forces auth; auth only needed for private clone or push.

Planned near-term DX enhancements:

- `gc` (now: stats; future: prune / pack / compress) for `.stackjet` hygiene.
- `intent start / intent commit` interactive flows (capture goal before edits; auto-diff summary on commit).
- Smart `status` that groups related file changes by inferred intent clusters.
- Inline `explain <path>` leveraging last trace + graph slice.
- Background semantic index incremental updater (watch mode).

Longer-term:

- Graph-assisted conflict resolver (semantic merge suggestions).
- Similar change clustering for batch PR generation.
- Adaptive ignore recommendations (suggest ignoring large generated artifacts).

No legacy promises: obsolete commands can be removed quickly during WIP phase.

### Modular CLI Architecture

The StackJet CLI is now a lightweight dispatcher (`src/stackjet/cli.ts`) that routes to a set of focused handler modules—each exports a `handleX(ctx)` function returning a boolean (true if it consumed the invocation). New commands are added by creating `commands_<name>.ts` and appending the handler to the `handlers` array. This keeps individual command logic isolated and makes refactors / test coverage simpler.

Key handler files (non‑exhaustive):

- `commands_ai.ts` – AI Q&A, intent/trace commit, lightweight change review summary
- `commands_graph.ts` – semantic graph / embeddings utilities
- `commands_branch.ts` – branch CRUD & protections
- `commands_merge.ts` – three‑way merge / conflict detection
- `commands_diff.ts` – tree and branch diff (structured hunks)
- `commands_pipeline.ts` – pipeline detect/create/list/runs
- `commands_prompt.ts` – MCP prompt provider detection & invocation
- `commands_mcp.ts` – direct MCP tool execution
- `commands_remote.ts` – file:// style push/pull prototype
- `commands_propose.ts` / `commands_stack.ts` – proposal & stack operations

Each handler receives a shared `CLIContext` with helpers for flags, printing JSON (`--json`), and exit code management. Errors thrown inside a handler are caught centrally and surfaced as `{ "error": "message" }` in JSON mode.

## Requirements

- Bun 1.2+

## Quick start

```pwsh
bun install
bun run build
# Link the CLI for local use
bun link
# From any test directory
mkdir demo; cd demo
# Initialize repo
stackjet init
# Check status
stackjet status
stackjet nav
stackjet serve 7333
```

## Develop

- Strict TypeScript, Zod for runtime typing.
- Tests with `bun test`.

```pwsh
bun test
```

## Next up

- add / commit (blobs, trees)
- branches & switch
- diff & log
- prompt-commit (capture prompt metadata)
- stack PRs (create, list)
- nav (file/type index)
- MCP provider integration hooks

## API Server

Start the server:

```pwsh
stackjet serve 7333
```

Endpoints:

- GET /health — liveness
- GET /repo/index — semantic index
- GET /repo/index?maxSize=1000000&includeHidden=true&ignore=node_modules,.cache — index with options
- GET /repo/status — repo info and staging index
- POST /repo/init — initialize in CWD
- GET /search?q=Name&max=50 — symbol search

## Intents and AI Traces

Commits can reference an Intent (what you’re trying to do) and a reproducible AI Trace (model, seed/temp, steps with tool calls). These are stored as objects in `.stackjet/objects` and can be referenced by commit metadata for deterministic replays.

## StackJet — AI-first DVCS (alpha scaffold)

We’re incubating a Git-free, AI-first source control called StackJet. The CLI name is shouty by design:

- Product: StackJet
- CLI: `STACKJET`

Try the prototype CLI locally without building:

```powershell
bun test aivc/tests/stackjet_cli.test.ts  # legacy path retained; core CLI binary is now 'stackjet'
```

When ready to expose as a bin, build with:

```powershell
bun run build
```

And invoke:

```powershell
STACKJET init
```

### Ignore files

StackJet respects a `.stackjetignore` file at the repo root (similar to `.gitignore`). Lines are glob-like prefixes (processed by the `ignore` library). Default patterns are created on `init` if the file does not exist:

```
node_modules/
.git/
.stackjet/
dist/
build/
*.log
*.tmp
```

You can append custom ignores; they will be excluded from `snapshot` object creation.

### Hooks

Lightweight lifecycle hooks run JavaScript (or shell) scripts located under `.stackjet/hooks/` with naming convention `<event>.*` where event is one of:

- `pre-snapshot`
- `post-snapshot`
- `pre-push`
- `post-push`
- `pre-pull`
- `post-pull`

Example:

`/your/repo/.stackjet/hooks/pre-snapshot.js`
```js
import { writeFile } from 'node:fs/promises';
await writeFile('hook.log', 'pre-snapshot ran\n', { flag: 'a' });
```

Hooks failures are ignored (non-blocking) in this MVP.

### Local LLM auto-detection

The CLI can auto-detect local model runtimes when using MCP-style tools:

- Ollama (port 11434)
- LM Studio (placeholder HEAD probe on 1234)
- Claude Code (presence of `CLAUDE_API_KEY` env var)

List detected providers:

```pwsh
STACKJET prompt detect
```

Use MCP run with automatic provider selection:

```pwsh
STACKJET mcp run --provider auto --tool echo --input '{"hello":"world"}'
```

If no local provider is found it falls back to `builtin`.

### Branch Defaults (master preferred)

StackJet prefers a `master` branch as the default primary branch. If `master` does not exist it will fall back to `main`. Helper logic throughout the CLI (e.g., creating new branches, inferring merge bases) will transparently use `master` first.

### Diff Enhancements

The `diff` command now supports either explicit tree ids or branch names:

```pwsh
# Using tree object ids
STACKJET diff --a <baseTreeId> --b <headTreeId>

# Using branches (resolves their head commits' tree ids)
STACKJET diff --from main --to feature
```

Modified UTF-8 text blobs include simple line-oriented hunk arrays (`hunks`) with contextual diff markers you can use to render inline diffs in downstream tooling.

### Status (Semantic Classification)

`STACKJET status` snapshots the current working tree and diffs it against the previous head commit (or legacy `head` tree) providing both raw change counts and heuristic semantic buckets:

Buckets today (heuristic, path based):

- `docs` – README / Markdown / `docs/`
- `tests` – `tests/`, `__tests__/`, `*.test.ts(x)` etc.
- `config` – common project config (`package.json`, `tsconfig*.json`, `tailwind.config.ts`, `postcss.config.js`, `.eslintrc*`, `.prettierrc*`, Dockerfile, compose.yml, GitHub / VSCode meta dirs)
- `assets` – images, fonts, media (png, svg, jpeg, webp, ico, woff2, mp4, etc.)
- `tooling` – `scripts/` or `tools/`
- `code` – paths rooted in `src/`, `lib/`, `app/`, `server/`, `client/`
- `other` – everything else

JSON (default when `--json`):

```pwsh
STACKJET status --json
```

Returns shape:

```jsonc
{
	"ok": true,
	"baseTree": "oj_baseTreeId" | null,
	"currentTree": "oj_currentTreeId",
	"counts": { "total": 4, "adds": 1, "modifies": 2, "deletes": 1 },
	"byCategory": {
		"docs": { "total": 1, "adds": 0, "modifies": 1, "deletes": 0 },
		"config": { "total": 1, "adds": 1, "modifies": 0, "deletes": 0 },
		"code": { "total": 1, "adds": 0, "modifies": 1, "deletes": 0 },
		"tests": { "total": 1, "adds": 0, "modifies": 0, "deletes": 1 }
	},
	"changes": [ { "path": "README.md", "kind": "modify", "category": "docs" }, ... ]
}
	The `diff` command now supports either explicit tree ids or branch names:

```

Human summary:

```pwsh
STACKJET status --human
```

Example output:

```
Base: oj_123abc...
Current: oj_987def...
Changes: 4 (add:1 modify:2 delete:1)
Categories:
	docs: 1 (a:0 m:1 d:0)
	config: 1 (a:1 m:0 d:0)
	code: 1 (a:0 m:1 d:0)
	tests: 1 (a:0 m:0 d:1)
Files:
	~ README.md [docs]
	+ package.json [config]
	~ src/app.ts [code]
	- tests/app.test.ts [tests]
```

Roadmap: cluster changes into higher-level "intents" (e.g. "add eslint + config", "refactor auth module", "update docs for new pipeline") by combining diff + embeddings + recent AI traces. The current implementation focuses on fast, deterministic categorization without semantic indexing dependencies.

### Save (Unified Snapshot + Commit)

`STACKJET save` collapses the traditional multi-step workflow (snapshot → commit) into a single idempotent command optimized for fast iterative development. It:

- Snapshots the working tree (respecting `.stackjetignore`).
- Detects a no-op automatically when the resulting tree matches the current `headCommit`'s tree (returns `{ unchanged: true }`).
- Creates a commit (updating `headCommit`, legacy `head` tree pointer, and current branch if set) when there are changes.
- Accepts an optional message via `--message/-m`.
- Emits structured JSON by default (or human text with `--human` / plain invocation when not using `--json`).

Auto Message Generation (when `--message` omitted):

The CLI synthesizes a conventional-style commit message using a lightweight heuristic over the diff vs the previous head commit:

- Prefix: `feat` if new code files added; `refactor` if only code modified; `docs` / `test` / `chore` inferred for single-category changes; fallback `chore`.
- Optional scope: top 1–2 change categories (e.g. `(code,tests)`).
- Summary payload: counts of adds/modifies/deletes encoded as `+a/~m/-d` (e.g. `+2/~1` or `+1/~3/-1`).

Example auto message: `feat(code): +2/~1`.

This is intentionally short (optimized for stacking) and will later be augmented by AI summarization when tracing is enabled for the save.

Example (JSON mode):

```pwsh
STACKJET save --message "feat: add caching layer" --json
```

Output shape (changed):

```jsonc
{ "ok": true, "unchanged": false, "tree": "oj_treeId", "commit": "oj_commitId", "message": "feat: add caching layer" }
```

Output shape (no-op):

```jsonc
{ "ok": true, "unchanged": true, "tree": "oj_existingTree", "commit": "oj_existingCommit" }
```

DX Rationale: removes ceremony versus separate `snapshot` + `commit` commands and encourages frequent, low-friction semantic saves (ideal before AI review or propose flows). Future enhancements will auto-summarize diffs into commit messages when `--message` is omitted.

### Dependency Graph (graph-build)

`STACKJET graph-build` produces a lightweight, file-level import dependency edge list for the current head commit (TypeScript / JavaScript). This is a fast, regex-based scan (not a full parser) intended as a seed for richer semantic graphs & AI grounding.

Characteristics:

- Walks the HEAD tree; considers files ending in `.ts, .tsx, .js, .jsx`.
- Extracts `import ... from 'x'`, bare `import 'x'`, and `require('x')` forms.
- Records only relative (`./` or `../`) specs; module / package imports are skipped (future: map to external dependency nodes).
- Normalizes relative resolutions, appending `.ts` when no extension present for a basic canonical target attempt.
- Output: `{ ok, files: <count>, edges: [{ from, to }, ...] }`.

Example:

```pwsh
STACKJET graph-build --json
```

Sample output excerpt:

```jsonc
{
	"ok": true,
	"files": 92,
	"edges": [
		{ "from": "src/stackjet/cli.ts", "to": "src/stackjet/cli/commands/commands_save.ts" },
		{ "from": "src/stackjet/cli.ts", "to": "src/stackjet/repo.ts" }
	]
}
```

Planned extensions: symbol-level graph slices, incremental updates (watch mode), weighted edges by change frequency, and integration into AI trace capsules for impact analysis & selective retrieval.

### Blob Compression (utf8c)

Text blobs are now opportunistically compressed to reduce `.stackjet/objects` size without changing external behavior.

Mechanics:

- For UTF-8 text blobs ≥ 256 bytes, a zlib deflate is attempted.
- If the compressed payload (plus an 8 byte overhead heuristic) is still smaller than the original, the blob is stored with encoding `utf8c` and its content is the base64 of the deflated bytes.
- Blob `size` always reports the uncompressed byte length (stable logical size for diff / stats tooling).
- On read (`readBlob`) `utf8c` is transparently decompressed and returned as a normalized `utf8` blob to callers / commands—meaning downstream code does not need special handling.
- Blob ids incorporate encoding + size and (for compressed variants) a hash of the compressed content to preserve deterministic identity across equivalent states.

Why: Enables future richer AI artifacts (traces, capsules, embeddings) to coexist locally without aggressive early pruning while keeping repository footprint lean. Future GC phases may report aggregate compression ratios and enable configurable thresholds or delta packing.

Impact: Existing tests pass unchanged; no user-facing flag required. Binary files and small text files remain uncompressed (encoding `base64` or `utf8`).

Troubleshooting: If a rare decompression error occurs (e.g., manual object tampering), the system currently returns an empty string for safety; GC / integrity tooling will later validate & report such anomalies.

### Embeddings (Lightweight Semantic Index)

`STACKJET embeddings build` constructs a lightweight pseudo-embedding index (hash-based vectors as a placeholder) over files & extracted symbols (from the existing indexer) and stores it as an `embedding` object. This is a scaffold for future true model-based semantic search and intent inference.

Commands:

```pwsh
STACKJET embeddings build --dim 32 --json
STACKJET embeddings search --query "alpha" --k 5 --json
```

Behavior:

- `build` writes an `embedding` object (ID derived via standard object hashing) containing vectors for `file:` and `sym:` entries.
- `search` loads the latest stored embedding (by `builtAt`) or auto-builds if none exists, returning top-K cosine similarity matches with their ids and text.
- Vectors today are deterministic hash-derived floats (dimension configurable via `--dim`) to keep the interface stable while deferring real model integration.

Future:

- Replace pseudo-vectors with model embeddings (local provider auto-detection or remote) while keeping object schema stable.
- Incremental builds keyed by stable blob IDs (skip recompute on unchanged files).
- Embedding drift analysis across commits for semantic refactor detection.
- Capsule-aware retrieval narrowing to impacted graph subregions.

### Merge (auto) Conflict Behavior

`STACKJET merge auto --target <commitId>` performs a three-way merge. If conflicts are detected it now returns:

```
{ "merged": false, "conflicts": ["/path/to/file.txt"], "treeId": "oj_..." }
```

No merge commit is created in this case (allowing a future manual resolution step). Clean merges produce a merge commit and return its id:

```
{ "merged": true, "commit": "oj_mergeCommitId", "conflicts": [] }
```

### Pull Requests (Hub)

The StackJet Hub (Next.js app) now supports pull requests with:

- Conflict-aware merge (reflects the same behavior as the CLI)
- Rich per-file diff viewer consuming the structured `diff` output
- Status filtering and pagination (`?status=open|merged|closed&page=1&pageSize=20`)
- Webhook events

### Webhooks

Set `STACKJET_HUB_PR_WEBHOOK` (URL) in the Hub environment to receive JSON POSTs for PR lifecycle events. Header `x-stackjet-event` is one of:

- `pr.created`
- `pr.merged`
- `pr.conflicts` (merge attempt found conflicts)
- `pr.closed`

Payload includes core PR fields plus conflict/merge metadata when relevant.

### Pipelines (Experimental)

StackJet Hub now supports lightweight pipelines similar to GitHub Actions / GitLab CI:

- Define pipelines per repository via POST `/api/repos/{owner}/{name}/pipelines` with JSON body:

```json
{
	"name": "ci",
	"triggers": ["pull_request", "pull_request.merged", "manual"],
### Diffing

The `diff` command now supports a focused single-file mode:

```
STACKJET diff --a <treeId> --b <treeId> --path path/to/file --json
```

This returns a JSON object with `kind` (add|delete|modify|equal) plus `hunks` for UTF-8 text edits, enabling rich editor integrations.
 
#### Context-Limited Hunks (Focused Single-File Diff)

Add the `--context <n>` flag (with `--path`) to slice the full-file hunk into multiple smaller hunks each containing only changed lines plus `n` unchanged context lines before and after each change cluster.

Examples:

```
# 3 lines of surrounding context (default in editor integrations)
STACKJET diff --a <treeId> --b <treeId> --path src/foo.ts --context 3 --json

# Only the changed lines (no surrounding context)
STACKJET diff --a <treeId> --b <treeId> --path src/foo.ts --context 0 --json
```

Output shape (excerpt):

```jsonc
{
	"path": "src/foo.ts",
	"kind": "modify",
	"context": 3,
	"hunks": [
		{ "aStart": 10, "aLines": 5, "bStart": 10, "bLines": 6, "lines": [
			" function add(a: number, b: number) {",      // leading context
			"-  return a + b;",                             // removed
			"+  return a + b + 0;",                        // added
			" }",                                          // trailing context
			""                                             // (example)
		]},
		{ "aStart": 42, "aLines": 3, "bStart": 43, "bLines": 4, "lines": [
			"@@ second cluster lines ..."                  // another separated change cluster
		]}
	]
}
```

Notes:
- `context` key echoes the requested context size (omitted when not provided).
- Hunk line arrays preserve traditional diff prefixes: space = unchanged, `+` = addition, `-` = deletion.
- Line number ranges (`aStart`, `aLines`, `bStart`, `bLines`) are approximations derived from the original unified stream.

Roadmap: apply `--context` to multi-file diffs (currently only honored with `--path`).
	"config": {
		"steps": [
			{ "name": "tests", "run": "bun test" },
			{ "name": "lint", "run": "bunx biome check ." }
		]
	}
}
```

Supported trigger events:

- `pull_request` (on PR creation)
- `pull_request.merged`
- `pull_request.closed`
- `push`
- `manual` (explicit run)

List pipelines:

`GET /api/repos/{owner}/{name}/pipelines`

List runs for a pipeline:

`GET /api/repos/{owner}/{name}/pipelines/{pipelineId}/runs`

Manually trigger a run:

`POST /api/repos/{owner}/{name}/pipelines/{pipelineId}/runs` with optional `{ "commit": "oj_commitId" }`.

Execution model:

- Runs execute steps sequentially in-process on the Hub server using `child_process.spawn`.
- Step output is truncated to 50KB.
- Real exit codes are captured per step (`exit_code`). A non-zero exit code marks the step (and run) failed.
- Cancellation is supported while queued or mid-step (see endpoint below). Active processes receive a kill signal and the run is marked `canceled`.
- Per-step secret allowlist restricts which decrypted secrets are exposed to each step's environment (principle of least privilege).
- Secrets are redacted from step output using a single aggregated, regex-safe matcher (chunked) instead of sequential replacements for improved performance and correctness.
- Secret rotation metadata (`rotated_at`) is tracked (internal helper today; public API forthcoming).
- Parallelism & environment isolation (sandboxing/containers) remain out of scope for this MVP.

Auto-Detection: The Hub now auto-creates a minimal default pipeline (single `echo` step) the first time a triggering event (`push` or `pull_request*`) occurs for a repo without any pipelines. You can later replace or edit it via the API.

Secrets, Encryption & Masking: A secrets store exists (`/api/repos/{owner}/{name}/secrets`) supporting create/list/delete. Each secret stores a hash plus an encrypted value when `STACKJET_SERVER_KEY` is set. Encryption: AES‑256‑GCM with per-secret random IV (`enc:v1:<iv>:<cipher>:<tag>` base64 segments). Without a server key the system falls back to legacy base64 encoding for backward compatibility. At execution time secrets are decrypted in‑memory and (after per-step filtering) injected into the step's environment. Step output (truncated to 50KB) is sanitized by a single combined, regex-escaped matcher that replaces any occurrence of exposed secret values with `***` so plaintext never persists. Listing secrets only returns metadata (id/key/created_at/rotated_at). Rotation updates encryption and sets `rotated_at` (helper only for now).

Per-Step Secret Allowlist: Add an optional `secrets` stanza under `config` when defining a pipeline:

```jsonc
{
	"name": "ci",
	"config": {
		"steps": [
			{ "name": "build", "run": "bun run build" },
			{ "name": "deploy", "run": "./deploy.sh" }
		],
		"secrets": [
			{ "stepName": "build", "keys": ["NPM_TOKEN"] },
			{ "stepName": "deploy", "keys": ["DEPLOY_KEY", "REGISTRY_PASSWORD"] }
		]
	}
}
```

Only the listed keys are decrypted & injected for each step. Steps without an entry get all secrets (current fallback) — future tightening may require explicit entries.

Timeouts & Cancellation: Each step has a default timeout (15 minutes configurable via `STACKJET_PIPELINE_STEP_TIMEOUT_MS`). A run can be canceled while queued or running. The executor polls for canceled status, terminates the active process, and marks the run `canceled` (distinct from `failed`).

Cancellation Endpoint:

- `POST /api/repos/{owner}/{name}/pipelines/{pipelineId}/runs/{runId}/cancel` → `{ ok: true, canceled: true }`

Body optional (none required). Returns 404/403 on missing run or authorization failure.

Future Hardening Ideas (Roadmap):

- Stronger key management: optionally integrate KMS / HSM (envelope encryption) instead of static `STACKJET_SERVER_KEY`.
- Pipeline-level concurrency controls & parallel / matrix steps.
- Artifact storage & streaming step logs.
- Explicit environment isolation (containers, Firecracker, etc.).
- Public API surface for secret rotation & auditing.

### Pipelines via CLI (Experimental)

You can scaffold and create pipelines from the StackJet CLI. Two helper subcommands exist:

Detect suggested steps (inspects `package.json` scripts, Biome, and TypeScript):

```pwsh
STACKJET pipeline detect
```

Example output:

```json
{
	"ok": true,
	"suggested": [
		{ "name": "tests", "run": "bun test" },
		{ "name": "lint", "run": "bun run lint" },
		{ "name": "biome", "run": "bunx biome check ." },
		{ "name": "typecheck", "run": "bunx tsc --noEmit" }
	]
}
```

Create a pipeline on the Hub (requires an origin pointing at the Hub and a `--repo owner/name` argument):

```pwsh
STACKJET pipeline create --repo myorg/myrepo --name ci --triggers pull_request,manual
```

If you omit `--steps`, the CLI auto-detects steps similarly to `pipeline detect`. To supply custom steps:

```pwsh
$steps = '[{"name":"tests","run":"bun test"},{"name":"typecheck","run":"bunx tsc --noEmit"}]'
STACKJET pipeline create --repo myorg/myrepo --name ci --steps $steps --triggers pull_request,pull_request.merged,manual
```

List pipelines and runs:

```pwsh
STACKJET pipeline list --repo myorg/myrepo
STACKJET pipeline runs --repo myorg/myrepo --id 1
```

Notes:

- `--repo` is required (CLI does not yet auto-infer remote owner/name).
- Default triggers when omitted: `pull_request,pull_request.merged`.
- Include `manual` to enable ad‑hoc run triggering.
- Auto default pipeline creation occurs implicitly on first qualifying event if none exist.
- Secrets, environment injection, and true process cancellation are roadmap items.

Limitations (MVP): No environment isolation (runs on Hub host), secrets not injected, no parallel steps, limited cancellation (mark failed only), minimal UI. Future: secret injection to env, sandboxing (container/VM), parallel/conditional steps, richer run logs & artifacts, UI for editing pipelines.
Updated Limitations Snapshot: No sandbox isolation yet (runs on Hub host), no parallel / conditional steps, rotation helper not yet exposed via HTTP, limited UI, no artifact persistence.

### AI Commands

The `ai` command currently provides three subcommands (more planned):

- `STACKJET ai ask --question "How does snapshotting work?"` → Performs semantic retrieval (k adjustable via `--k`) and returns an answer plus a stored trace id.
- `STACKJET ai commit --question "Summarize current working state" --message chore:ai` → Snapshots the working tree, updates HEAD, runs Q&A, and creates a commit whose message includes a reference to the AI trace (for future reproducibility).
- `STACKJET ai review` → Computes a lightweight textual summary (added/modified/removed counts + impacted symbols) of changes since the previous head commit, storing a synthetic trace. Useful for fast feedback in pre‑commit hooks.

All AI traces persist under the object store (`.stackjet/objects`) allowing downstream tooling to replay or enrich them later.

### Semantic Graph / Embeddings

The `graph` command (experimental) indexes files & symbols with embeddings to power retrieval used by `ai ask`. Internals live in `src/stackjet/commands_graph.ts` and `../indexer.ts` / `../embeddings.ts`.

### Testing Helpers

Tests now use a shared helper `tests/_runCli.ts` that normalizes spawning the CLI (TypeScript entrypoint) and capturing structured results (`stdout`, `stderr`, exit `code`). This eliminated duplicated ad‑hoc `execFile` wrappers across the suite and simplified future command additions.

Environment / Dev Flags:

- `STACKJET_PIPELINE_STEP_TIMEOUT_MS` – override per-step timeout in ms.
- `STACKJET_SERVER_KEY` – 32+ byte secret derivation source for AES-256-GCM (required for encryption; absent => legacy base64 fallback).
- `STACKJET_TEST_PURGE_ROOT` – (tests) when truthy, purges leftover historical `stackjet-*` temp dirs in repo root at test startup.
- `STACKJET_TEST_DEBUG_CLEANUP` – verbose logging for test temp dir creation & purge.

### Testing

Run the growing StackJet test suite (uses Bun test runner):

```pwsh
bun test aivc/tests
```

Added tests cover diff branch mode, merge conflict vs clean merge behavior, branch delete protections, remote push/pull, proposals, stacks, MCP tools, and ignore/hooks.

### Clone & Auth Behavior

Public (file://) clones do not require prior `login`. The CLI will attempt a credentialed pull if tokens are present; otherwise it performs a public object copy fallback and seeds local refs. Authentication is only required for:

- Pushing (`remote push` / future network transports)
- Cloning private repositories (future network origin semantics)

### Object Store GC (Early Stats Command)

Run:

```pwsh
STACKJET gc
```

Outputs JSON with counts by type, total logical bytes (pre-compression), and top largest objects.

Human-readable mode:

```pwsh
STACKJET gc --human
```

Produces plain text:

```
Objects: 42
Size: 128 KB
By Type: commit:10, tree:9, blob:20, trace:3
Largest:
	blob oj_abcd... 12 KB
	trace oj_efgh... 8 KB
```

`--json` takes precedence; if both flags are present JSON is emitted.

Reachability & Prune (early):

`STACKJET gc` now reports a `reachability` block for core object types (commit/tree/blob):

```jsonc
{
	"reachability": {
		"reachable": 120,
		"unreachable": 14,
		"bytesReclaimable": 45231
	}
}
```

Unreachable objects are those not referenced from any current ref (branches, `headCommit`, `main`, or legacy `head` tree). They arise from orphaned snapshots or abandoned histories.

Prune them:

```pwsh
STACKJET gc --prune
```

Adds a `pruned` field with counts & bytes removed. Use `--dry-run` with `--prune` to preview without deletion (currently `--prune` alone deletes). Only core object types are pruned in this phase; higher-level objects (changeset, proposal, stack, trace, capsule) are retained until a reference index is added.

Future: full graph reachability across traces, capsules & proposals plus pack/deflate for large text blobs.

Roadmap: delta compression for text blobs, pack compaction, orphan detection (unreachable from any commit/changeset), and age-based pruning for transient traces.
