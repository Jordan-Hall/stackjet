use anyhow::Result; use stackjet::commands::{AiArgs, AiSub}; use crate::handlers::output::output; use crate::handlers::common::cwd; use stackjet::ai::{self, EmbeddingSearcher};
use std::process::{Command, Stdio}; use std::io::Write; use serde::Deserialize;
use stackjet::meta::{read_intents_changes, write_intents_changes, IntentOrChangeRecord};
use serde::Serialize;

#[derive(Debug, Deserialize)]
struct LlmJsonIntent { command: Option<String>, args: Option<Vec<String>>, rationale: Option<String>, confidence: Option<f32> }

#[derive(Debug, Clone, Serialize, Deserialize)]
struct IntentCandidate { command: String, args: Vec<String>, rationale: String, confidence: f32, source: String }

fn heuristic_intents(text: &str) -> Vec<IntentCandidate> {
    let mut out: Vec<IntentCandidate> = vec![];
    let lower = text.to_lowercase();
    fn add(out: &mut Vec<IntentCandidate>, command: &str, args: Vec<&str>, rationale: &str, conf: f32) {
        out.push(IntentCandidate { command: command.into(), args: args.into_iter().map(|s| s.to_string()).collect(), rationale: rationale.into(), confidence: conf, source: "heuristic".into() });
    }
    if lower.contains("status") { add(&mut out, "status", vec![], "User mentioned status", 0.6); }
    if lower.contains("diff") || lower.contains("change") { add(&mut out, "diff", vec![], "User asked about changes", 0.55); }
    if lower.contains("commit") || lower.contains("save") { add(&mut out, "commit", vec!["--message","AI commit"], "User wants to commit", 0.5); }
    if lower.contains("merge") { add(&mut out, "merge", vec![], "User referenced merge", 0.5); }
    if lower.contains("branch") { add(&mut out, "branch", vec!["list"], "User referenced branch", 0.45); }
    if out.is_empty() { add(&mut out, "status", vec![], "Fallback default intent", 0.3); }
    out.sort_by(|a,b| b.confidence.partial_cmp(&a.confidence).unwrap());
    out
}

// Simple classifier prototype: weighted keyword scoring distinct from heuristics
fn classifier_intents(text: &str) -> Vec<IntentCandidate> {
    let mut scores: Vec<IntentCandidate> = Vec::new();
    let lower = text.to_lowercase();
    let mut push = |cmd: &str, args: Vec<&str>, rationale: &str, conf: f32| {
        scores.push(IntentCandidate { command: cmd.into(), args: args.into_iter().map(|s| s.to_string()).collect(), rationale: rationale.into(), confidence: conf, source: "classifier".into() });
    };
    let mut score_status = 0.1f32;
    if lower.contains("staged") || lower.contains("files") { score_status += 0.2; }
    if lower.contains("what") && lower.contains("changed") { score_status += 0.3; }
    if score_status > 0.15 { push("status", vec![], "Classifier score for status", score_status.min(0.8)); }
    if lower.contains("undo") || lower.contains("reset") { push("stage", vec!["list"], "Classifier detected potential staging ops", 0.4); }
    if lower.contains("list branches") { push("branch", vec!["list"], "Classifier explicit branch listing", 0.6); }
    scores.sort_by(|a,b| b.confidence.partial_cmp(&a.confidence).unwrap());
    scores
}

fn invoke_model(model: Option<&String>, cmd: Option<&String>, prompt: &str) -> Option<String> {
    // Priority: explicit cmd, then ollama with model
    if let Some(c) = cmd {
        let mut child = Command::new("sh")
            .arg("-c")
            .arg(c)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn().ok()?;
        if let Some(stdin) = &mut child.stdin { let _ = stdin.write_all(prompt.as_bytes()); }
        let out = child.wait_with_output().ok()?; return Some(String::from_utf8_lossy(&out.stdout).to_string());
    }
    if let Some(m) = model {
        // Attempt simple ollama chat invocation
        let cmdline = format!("ollama run {}", m);
        let mut child = Command::new("sh")
            .arg("-c").arg(&cmdline)
            .stdin(Stdio::piped()).stdout(Stdio::piped())
            .spawn().ok()?;
        if let Some(stdin) = &mut child.stdin { let _ = stdin.write_all(prompt.as_bytes()); }
        let out = child.wait_with_output().ok()?; return Some(String::from_utf8_lossy(&out.stdout).to_string());
    }
    None
}

pub fn handle(args: AiArgs, json_flag: bool) -> Result<()> {
    let root = cwd();
    match args.sub {
        AiSub::Index => {
            let idx = ai::build_index(&root)?; ai::save_json(&root, "index.json", &idx)?; output(json_flag, serde_json::json!({"ok":true,"files":idx.files.len()}));
        }
        AiSub::Embeddings { dim } => {
            let idx = match ai::load_json::<ai::RepoIndex>(&root, "index.json") { Ok(i)=>i, Err(_)=> ai::build_index(&root)? };
            let emb = ai::build_embeddings(&idx, dim); ai::save_json(&root, "embeddings.json", &emb)?; output(json_flag, serde_json::json!({"ok":true,"dim":emb.dim,"items":emb.items.len()}));
        }
    AiSub::Search { query, k, strategy, buckets } => {
            let idx = match ai::load_json::<ai::RepoIndex>(&root, "index.json") { Ok(i)=>i, Err(_)=> ai::build_index(&root)? };
            let emb = match ai::load_json::<ai::EmbeddingIndex>(&root, "embeddings.json") { Ok(e)=>e, Err(_)=> { let e = ai::build_embeddings(&idx, 32); ai::save_json(&root, "embeddings.json", &e).ok(); e } };
            let strat = strategy.to_lowercase();
            if strat == "bucket" {
                // Attempt to load existing bucket ANN index; rebuild if missing or incompatible
                let ann = match ai::load_json::<ai::BucketAnnIndex>(&root, "ann_bucket.json") {
                    Ok(a) if a.dim == emb.dim && a.buckets == buckets => a,
                    _ => { let a = ai::build_bucket_index(&emb, buckets); let _ = ai::save_json(&root, "ann_bucket.json", &a); a }
                };
                let (hits, candidate_count) = ai::ann_bucket_top_k(&query, &emb, &ann, k);
                let scores = ai::score_hits(&query, &emb, &hits);
                output(json_flag, serde_json::json!({"ok":true, "strategy": strat, "dim": emb.dim, "buckets": ann.buckets, "candidate_count": candidate_count, "hits": hits, "scores": scores}));
            } else {
                let searcher = ai::LinearSearcher { emb: &emb }; // linear exact strategy
                let hits = searcher.top_k(&query, k);
                let scores = ai::score_hits(&query, &emb, &hits);
                output(json_flag, serde_json::json!({"ok":true,"strategy": strat, "dim": emb.dim, "hits":hits, "scores": scores}));
            }
        }
        AiSub::Graph => {
            let idx = match ai::load_json::<ai::RepoIndex>(&root, "index.json") { Ok(i)=>i, Err(_)=> ai::build_index(&root)? };
            let graph = ai::build_graph(&idx); ai::save_json(&root, "graph.json", &graph)?; output(json_flag, serde_json::json!({"ok":true,"nodes":graph.nodes.len(),"edges":graph.edges.len()}));
        }
        AiSub::Ask { question, k } => {
            let ans = ai::ask(&root, &question, k)?;
            // Log ask as intent-like record for traceability
            let paths = stackjet::store::repo_paths(root.clone());
            let mut log = read_intents_changes(&paths).unwrap_or_default();
            log.push(IntentOrChangeRecord::Intent { ts: chrono::Utc::now().timestamp(), input: question.clone(), command: "ask".into(), args: vec![format!("k={}", k)], confidence: 1.0 });
            let _ = write_intents_changes(&paths, &log);
            output(json_flag, serde_json::json!({"ok":true,"answer":ans.answer,"context":ans.context, "dim": ans.dim}));
        }
        AiSub::Chat { prompt, system } => {
            let user = prompt.join(" ");
            let mut full_prompt = String::new();
            if let Some(sys) = system { full_prompt.push_str(&format!("[SYSTEM]\n{}\n", sys)); }
            full_prompt.push_str(&format!("[USER]\n{}\n[ASSISTANT]", user));
            let llm_resp = invoke_model(args.model.as_ref(), args.cmd.as_ref(), &full_prompt);
            // Log chat turn
            let paths = stackjet::store::repo_paths(root.clone());
            let mut log = read_intents_changes(&paths).unwrap_or_default();
            log.push(IntentOrChangeRecord::Intent { ts: chrono::Utc::now().timestamp(), input: user.clone(), command: "chat".into(), args: vec![], confidence: 1.0 });
            let _ = write_intents_changes(&paths, &log);
            output(json_flag, serde_json::json!({"ok":true, "prompt": user, "model_output": llm_resp}));
    }
    AiSub::Rebuild { dim } => {
        // Rebuild index, embeddings (custom dim), graph
        let idx = ai::build_index(&root)?;
        ai::save_json(&root, "index.json", &idx)?;
        let emb = ai::build_embeddings(&idx, dim);
        ai::save_json(&root, "embeddings.json", &emb)?;
        // Build default bucket ANN index (16 buckets) for warm start
        let ann = ai::build_bucket_index(&emb, 16);
        let _ = ai::save_json(&root, "ann_bucket.json", &ann);
        let graph = ai::build_graph(&idx);
        ai::save_json(&root, "graph.json", &graph)?;
        let paths = stackjet::store::repo_paths(root.clone());
        let mut log = read_intents_changes(&paths).unwrap_or_default();
        log.push(IntentOrChangeRecord::Intent { ts: chrono::Utc::now().timestamp(), input: format!("rebuild ai assets dim={}", dim), command: "rebuild".into(), args: vec![format!("dim={}", dim)], confidence: 1.0 });
        let _ = write_intents_changes(&paths, &log);
        output(json_flag, serde_json::json!({"ok":true, "files": idx.files.len(), "embeddings": emb.items.len(), "nodes": graph.nodes.len(), "dim": dim, "buckets": ann.buckets}));
    }
    AiSub::Context { file, symbols, dim, k } => {
            // Ensure artifacts exist or rebuild minimally
            let idx = match ai::load_json::<ai::RepoIndex>(&root, "index.json") { Ok(i)=>i, Err(_)=> ai::build_index(&root)? };
            let emb = match ai::load_json::<ai::EmbeddingIndex>(&root, "embeddings.json") { Ok(e)=>e, Err(_)=> { let e = ai::build_embeddings(&idx, dim); ai::save_json(&root, "embeddings.json", &e).ok(); e } };
            // Find file entry
            let file_entry = idx.files.iter().find(|f| f.path==file).cloned();
            let mut sym_list: Vec<_> = file_entry.clone().map(|f| f.symbols).unwrap_or_default();
            if sym_list.len()>symbols { sym_list.truncate(symbols); }
            // Approx context: embedding nearest neighbors for file path tokens
            let hits = ai::top_k(&file, &emb, k);
            let paths = stackjet::store::repo_paths(root.clone());
            let mut log = read_intents_changes(&paths).unwrap_or_default();
            log.push(IntentOrChangeRecord::Intent { ts: chrono::Utc::now().timestamp(), input: file.clone(), command: "context".into(), args: vec![format!("symbols={}", symbols), format!("k={}", k)], confidence: 1.0 });
            let _ = write_intents_changes(&paths, &log);
            output(json_flag, serde_json::json!({"ok":true, "file": file, "symbols": sym_list, "neighbors": hits}));
    }
    AiSub::Intent { text } => {
            let joined = text.join(" ");
            let mut intents = Vec::new();
            // Classifier first
            intents.extend(classifier_intents(&joined));
            // Then heuristics
            intents.extend(heuristic_intents(&joined));
            if let Some(raw) = invoke_model(args.model.as_ref(), args.cmd.as_ref(), &format!("You are an intent parser. Given the user text, emit a single JSON object with command, args (string array), rationale, confidence (0-1). Text: {}", joined)) {
                if let Some(start) = raw.find('{') { if let Some(end) = raw.rfind('}') { let slice = &raw[start..=end]; if let Ok(parsed) = serde_json::from_str::<LlmJsonIntent>(slice) {
                    intents.insert(0, IntentCandidate { command: parsed.command.unwrap_or_else(||"status".into()), args: parsed.args.unwrap_or_default(), rationale: parsed.rationale.unwrap_or_else(||"model".into()), confidence: parsed.confidence.unwrap_or(0.5), source: "model".into() });
                } } }
            }
            intents.sort_by(|a,b| b.confidence.partial_cmp(&a.confidence).unwrap());
            if let Some(first) = intents.first() {
                let paths = stackjet::store::repo_paths(root.clone());
                let mut log = read_intents_changes(&paths).unwrap_or_default();
                log.push(IntentOrChangeRecord::Intent { ts: chrono::Utc::now().timestamp(), input: joined.clone(), command: first.command.clone(), args: first.args.clone(), confidence: first.confidence });
                let _ = write_intents_changes(&paths, &log);
            }
            output(json_flag, serde_json::json!({"ok":true, "input": joined, "intents": intents}));
        }
    }
    Ok(())
}
