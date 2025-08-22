# StackJet AI-Centric Architecture & Scale Roadmap

## Vision
StackJet treats AI as a first‑class co-author of change, not an afterthought. The system must:
- Understand the entire codebase (multi-language, multi-repo) at semantic + structural levels.
- Provide intent inference, high-signal diffs, refactor plans, and safe patch application loops.
- Scale beyond Git practical limits (billions of LOC / tens of millions of files) with predictable latency.
- Preserve deterministic, content-addressed integrity while allowing speculative / ephemeral AI workspaces.

## Core Architectural Pillars
1. **Content-Addressed Object Store (CAOS+)**  
   - Existing `blob/tree/commit` model extended with: `graph`, `embedding`, `semantic_index`, `proposal`, `stack`, `pipeline_run` objects (type-tagged).  
   - Sharded by prefix (multi-level) to keep directory fan-out < 4K entries -> enables remote object streaming & partial replication.  
   - Future: pluggable storage backends (local FS, S3, object DB) with adaptive prefetch heuristics.

2. **Hierarchical Semantic Index**  
   - Multi-pass indexing: lexical → syntactic (AST) → semantic relations (imports, symbols, call graph) → behavioral embeddings.  
   - Chunk taxonomy: file → logical section (function / class) → fine-grained snippet windows.  
   - Each chunk gets: dense embedding, sparse tags (tokens), structural metadata (language, symbol kind, dependency edges).  
   - Delta-aware: index updates only re-compute changed dependency cones.

3. **AI Toolchain Layer**  
   - Normalized model invocation API: `OllamaProvider`, `CmdProvider`, future `OpenAPIProvider`.  
   - Unified request envelope (system, context windows, tool affordances) + streaming partial reasoning.  
   - Tool use: `diff.generate`, `intent.classify`, `plan.refactor`, `apply.patch.strict`, `graph.query`.  
   - Safety rails: cost budget, recursion depth, deterministic patch validation step (dry-run, hunk verification, semantic safety heuristics).

4. **Speculative Workspace & Staging Planes**  
   - Additional layer above working tree: ephemeral layered snapshots (Copy-on-Write) for AI experiment branches.  
   - Commit promotion pipeline: AI patch → validate (syntactic, tests subset, style) → sign → merge to real branch.  
   - Supports parallel AI agents on diverging speculative branches with eventual convergence strategies (3-way semantic merge, conflict scoring).

5. **Graph Augmented Diff & Reasoning**  
   - Enrich diff objects with dependency edge impact summary (e.g., “5 downstream call sites impacted”).  
   - Intent → Graph slice extraction to focus model tokens.  
   - Rename & similarity detection (already baseline) evolves into structured refactor event detection (move, extract, inline, signature change).

6. **Ultra-Scale Snapshot Strategy**  
   - Parallel snapshot (rayon) → distributed slice walker (future) with work stealing.  
   - Bloom filters / inode stat cache to skip unchanged subtrees.  
   - Merkle subtree reuse: stable subtree id = skip descent.  
   - Adaptive chunk size for large monolithic files (split into pseudo-blob segments for partial diff + recomposition commit).  

7. **Deterministic Performance Telemetry**  
   - Instrument each command with structured spans (snapshot.scan_ms, diff.hunks, ai.tokens_in, ai.tokens_out).  
   - Latency budget surfaces to AI planner so it can degrade gracefully (e.g. approximate embedding search if full graph fetch too slow).  

## Near-Term Enhancements (Production Hardening)
| Area | Upgrade | Rationale |
|------|---------|-----------|
| Save | Extract handler + typed output struct | Uniformity & schema safety |
| Diff | Add abbreviation-aware & whitespace-mode unification | Developer intent matching |
| Apply | Formal patch parser (unified & git formats) + conflict explanation objects | Better error UX |
| AI Intent | Replace heuristics w/ classifier (few-shot + fallback heuristics) | Higher precision |
| Embeddings | Persist vector index w/ incremental rebuild & approximate ANN | Scale semantic search |
| Snapshot | Parallel feature gating + adaptive hashing | Big repo performance |
| Graph | Symbol-level edges (calls, inherits, implements) | Rich reasoning |
| Security | Quota & capability tokens for model providers | Multi-tenant safety |

## Scale Roadmap to Billions LOC
1. **Sharded Object & Index Store**: directory tiers and pluggable remote drivers; prefix-based consistent hashing.  
2. **Segmented Blobs**: Large files split into deterministic segments; diff & patch operate at segment-level w/ recombine.  
3. **Distributed Snapshot Walker**: Task queue of directory segments consumed by workers; partial trees hashed bottom-up.  
4. **Incremental Embedding Refresh**: Dirty-set propagation via dependency graph; background queue drains into vector store.  
5. **Streaming Diff**: Iterator-based patch emission for enormous changesets with backpressure.  
6. **Partial Clone / Sparse Graph**: Demand-loaded paths & symbol sets; AI queries trigger targeted prefetch.  
7. **Adaptive Caching**: Frequency heat-map drives promotion of hot subtrees & embeddings into faster store tier.  

## AI-Centric Developer Experience
- `stackjet ai intent "refactor parser for streaming"` → returns intents + impacted modules summary.
- `stackjet ai plan --intent refactor_parser` → graph slice + ordered patch plan (phases).  
- `stackjet ai patch --apply --review` → model proposes patch, system runs static + test subset, returns annotated diff.  
- Conversation continuity stored as lightweight `chat_session` objects referencing context snapshot ids.

## Safety & Integrity
- All AI-generated patches validated by: parse (language-specific), line-level semantic invariants (no silent delete of license headers), optional test micro-suite.  
- Rollback ledger of speculative commits before promotion.  
- Deterministic commit ids exclude non-deterministic AI metadata (kept in sidecar objects referencing commit id).

## Future Object Types
```
chat_session: { id, turns[], context_tree, embeddings_ref }
intent_classification: { id, raw_text, intents[], confidence[] }
refactor_plan: { id, phases[], prerequisites[], risk_score }
validation_report: { id, commit_id, lint, tests, risk_flags[] }
embedding_chunk: { id, dim, vector_ref, span {file,start,end} }
```

## Benchmark & Profiling Harness (Planned)
- Criterion-based micro-bench for diff, snapshot, apply.  
- Synthetic huge repo generator (configurable depth, file size distribution).  
- Load profile scenarios (cold cache vs warm).  
- Latency budget dashboards fed by structured spans JSON export.

## Implementation Priorities (Ordered)
1. Extract Save handler + typed outputs (uniform patterns).  
2. Formalize Diff output schema (enum JSON variants).  
3. AI provider abstraction & streaming responses.  
4. Parallel / incremental snapshot gating & benchmarking.  
5. Embedding persistence & ANN integration.  
6. Patch parser + conflict explanation objects.  
7. Graph symbol enrichment.

## Non-Goals (Short Term)
- Full multi-user auth / ACL (placeholder tokens acceptable now).  
- Distributed consensus for refs (single-writer assumption short term).  
- Proprietary model fine-tuning pipeline.

## Guiding Principles
- Determinism first: content hashing boundaries stable across parallel vs sequential modes.  
- Explainability: every AI action must emit traceable context + justification.  
- Progressive enhancement: heuristics always backed by structure allowing future model swap without contract breaks.  
- Zero silent data loss: unsafe operations require explicit `--force` or create rollback artifacts.

---

## Newly Added (Current Commit)

### 9. ANN Search Abstraction (Prototype)
- Added `EmbeddingSearcher` trait and `LinearSearcher` implementation; existing `top_k` now delegates.
- Provides seam for future approximate indices (HNSW, IVF) without altering command handlers.

### 10. Rebuild Command Dimensionality
- `stackjet ai rebuild --dim N` now supported (default 32) aligning with `embeddings` / `context` dimension controls.
- Logged intent includes `dim=N` argument for audit trace.

### 11. Classifier Layer Prototype
- New `classifier_intents` generates preliminary `IntentCandidate` entries (`source="classifier"`).
- Merged ordering: classifier → heuristics → optional model → confidence sort.
- Model (if present) still allowed to prepend highest-confidence candidate; contract of logging only top intent unchanged.

### 12. Documentation & Future Work
- This section documents prototype scaffolding; performance benchmarks & approximate index persistence are future tasks.
- Planned: expose search strategy flag (e.g. `--ann hnsw|linear`) once alternate implementation lands.
   (Update: initial `--strategy` flag added for `ai search` with current `linear` option.)

### 13. Search Strategy Flag & Ask Reuse Optimization

---

### 14. Bucket ANN Prototype (Approximate Search)
- Introduced a lightweight deterministic bucket-based approximate nearest neighbor index:
   - `BucketAnnIndex { version, dim, buckets, assignments[] }` persisted as `ann_bucket.json`.
   - Assignment: each embedding placed into one of `buckets` partitions based on the first normalized vector component scaled into `[0,buckets)`.
   - Query path (`--strategy bucket`): hash query → bucket id → score only candidates in that bucket.
   - Fallback: if target bucket empty (unlikely with current hash spread) falls back to full linear candidate set.
- Output schema for bucket search adds:
   - `buckets`: number of partitions used for this search.
   - `candidate_count`: number of embeddings scored (diagnostic to compare against full scan size).
- Rebuild now eagerly generates a default bucket index (16 buckets) after embeddings to warm future bucket queries.
- If user supplies a different `--buckets N` at search time and persisted index has mismatched bucket count or dim, a fresh bucket index is built on the fly (and saved) ensuring correctness.
- Determinism: Given identical repository state, embedding dim, and bucket count, assignments and search ordering are stable (pure hash + deterministic sorting).
- Future enhancements:
   - Multi-bucket expansion (probe neighboring buckets when candidate_count < k).
   - Alternative partition functions (e.g. multiple hash projections) to reduce variance of per-bucket load.
   - Transition path to IVF / HNSW while retaining the same `--strategy` surface flag.


## Recently Implemented (Current Dev Cycle)

The following features have been prototyped in this cycle (breaking changes allowed during incubation):

### 1. Typed Intent Pipeline
- Introduced internal `IntentCandidate { command, args, rationale, confidence, source }` structure.
- Heuristic generator now returns structured, sortable candidates (confidence descending) with explicit rationale.
- LLM (when configured) can prepend a model-sourced candidate; fallback remains deterministic heuristics.
- Top candidate automatically logged to the unified intents/changes log.

### 2. Unified Intent / Change Log Expansion
- Existing `intents_changes.json` now also records:
   * `chat` invocations (user prompt captured as `input`).
   * `ask` queries (includes k parameter in args array).
   * `rebuild` AI asset refresh operations.
   * `context` queries for a file (symbols & neighbor retrieval parameters recorded).
- Ensures every AI-facing action is auditable with timestamp + confidence.

### 3. New AI Subcommands
`stackjet ai rebuild`
- Rebuilds index, embeddings (dim=32), and graph in a single atomic operation; writes JSON artifacts under `.stackjet/ai/`.
- Emits summary counts (files, embeddings, nodes) and logs an intent record.

`stackjet ai context <file> [--symbols N] [--dim D] [--k K]`
- Returns symbols extracted for the target file plus top-K nearest embedding neighbors (deterministic hash embeddings).
- Auto-builds missing index / embeddings lazily if not present.
- Logged as an intent with `symbols` and `k` parameters preserved.

### 4. Embedding Normalization & Scoring Simplification
- Deterministic hash-derived embedding vectors are now normalized (L2) at creation time.
- Similarity implemented as raw dot product (cosine equivalent given normalization) removing per-query norm cost.
- Added integration test `embeddings_are_normalized` validating norm ≈ 1 (tolerance 1e-3).

### 5. Rust Symbol Extraction
- Extended lightweight regex symbol parser to detect Rust constructs:
   * `fn name` (with optional `pub`)
   * `struct Name`
   * `enum Name`
- Enables `context` (and later graph enrichment) to surface Rust function & type symbols; integration test `rebuild_then_context` asserts symbol presence.

### 6. Test Coverage Additions
- `ai_rebuild_context.rs`: Validates rebuild + context pipeline and symbol extraction.
- `ai_intent_logging.rs`: Verifies logging of chat & ask events into unified log.
- `ai_embedding_norm.rs`: Ensures embedding normalization invariant.

### 7. Internal Safety & Determinism Notes
- All new logging writes append-only; failure to write log does not abort primary user-visible command success (best-effort, intentionally non-fatal today; may harden later).
- Hash → vector mapping + normalization is stable across runs, ensuring reproducible retrieval ordering given identical repository state.

### 8. Next Iteration Targets (Follow-up Opportunities)
- Replace heuristic intent scoring with lightweight classifier (few-shot / prompt or on-device model) while retaining existing schema.
- Introduce approximate ANN structure (HNSW / IVF) behind an abstraction; maintain deterministic test mode using current linear scan.
- Persist per-symbol embedding metadata (language, kind) for richer context filtering.
- Streaming model invocation + tool-call affordances for chat / intent (currently synchronous, whole-buffer oriented).

---
