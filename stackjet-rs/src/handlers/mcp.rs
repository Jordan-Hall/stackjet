use anyhow::Result; use serde::{Deserialize}; use serde_json::json; use crate::handlers::output::output; use crate::handlers::common::cwd; use stackjet::ai::EmbeddingSearcher;

#[derive(Deserialize, Debug, Clone)]
struct ProviderTool { pub name: String, pub description: Option<String> }
#[derive(Deserialize, Debug, Clone)]
struct Provider { pub id: String, pub tools: Option<Vec<ProviderTool>> }
#[derive(Deserialize, Debug, Clone)]
struct ProviderFile { pub providers: Vec<Provider> }

pub fn handle(action: Option<String>, provider: Option<String>, tool: Option<String>, file: Option<String>, json_flag: bool) -> Result<()> {
    let action = action.unwrap_or_else(||"list".into());
    let root = cwd();
    let file_path = file.map(|f| std::path::PathBuf::from(f)).unwrap_or(root.join("providers.json"));
    let mut data: ProviderFile = if file_path.exists() { serde_json::from_slice(&std::fs::read(&file_path)?)? } else { ProviderFile { providers: Vec::new() } };
    // ensure builtin echo provider present in view (not persisted unless file exists already)
    if !data.providers.iter().any(|p| p.id=="builtin") {
        data.providers.push(Provider { id: "builtin".into(), tools: Some(vec![ProviderTool { name: "echo".into(), description: Some("Echo input".into()) }])});
    }
    // ephemeral repo provider exposing current working directory code as tools
    if !data.providers.iter().any(|p| p.id=="repo") {
        data.providers.push(Provider { id: "repo".into(), tools: Some(vec![
            ProviderTool { name: "list_files".into(), description: Some("List repository files (optional glob via STACKJET_MCP_INPUT)".into()) },
            ProviderTool { name: "read_file".into(), description: Some("Read a file path passed via STACKJET_MCP_INPUT".into()) }
        ])});
    }
    // 'continue' provider for MCP / Continue.dev style clients; adds ai_search for quick semantic code lookup
    if !data.providers.iter().any(|p| p.id=="continue") {
        data.providers.push(Provider { id: "continue".into(), tools: Some(vec![
            ProviderTool { name: "list_files".into(), description: Some("List repository files (optional glob via STACKJET_MCP_INPUT)".into()) },
            ProviderTool { name: "read_file".into(), description: Some("Read a file path passed via STACKJET_MCP_INPUT".into()) },
            ProviderTool { name: "ai_search".into(), description: Some("Semantic search (STACKJET_MCP_INPUT=query, optional '|k=8|strategy=bucket')".into()) }
        ])});
    }
    match action.as_str() {
        "list" => {
            let list: Vec<serde_json::Value> = data.providers.iter().map(|p| json!({"id":p.id, "tools": p.tools.as_ref().map(|t| t.iter().map(|tt| json!({"name":tt.name,"description":tt.description})).collect::<Vec<_>>())})).collect();
            output(json_flag, json!({"ok":true, "providers": list}));
        }
        "run" => {
            let pid = provider.unwrap_or_else(||"builtin".into());
            let tname = tool.unwrap_or_else(||"echo".into());
            if let Some(p) = data.providers.iter().find(|p| p.id==pid) {
                if let Some(ts) = &p.tools { if ts.iter().any(|t| t.name==tname) { let input = std::env::var("STACKJET_MCP_INPUT").unwrap_or_default();
                    if (pid=="repo" || pid=="continue") && tname=="list_files" {
                        let pattern = if input.trim().is_empty() { None } else { Some(input.trim().to_string()) };
                        let mut files = Vec::new();
                        for entry in walkdir::WalkDir::new(&root).into_iter().filter_map(|e| e.ok()) { if entry.file_type().is_file() { let rel=entry.path().strip_prefix(&root).unwrap().to_string_lossy().to_string(); if let Some(pat)=&pattern { if !globset::Glob::new(pat).ok().and_then(|g| globset::GlobSetBuilder::new().add(g).build().ok()).map(|gs| gs.is_match(&rel)).unwrap_or(true) { continue; } } files.push(rel); } }
                        output(json_flag, json!({"ok":true,"provider":pid,"tool":tname,"files":files}));
                    } else if (pid=="repo" || pid=="continue") && tname=="read_file" {
                        let path = input.trim(); if path.is_empty() { output(json_flag, json!({"error":"missing_input_path"})); }
                        else { let full = root.join(path); if full.exists() { match std::fs::read_to_string(&full) { Ok(content)=> output(json_flag, json!({"ok":true,"provider":pid,"tool":tname,"path":path,"content":content})), Err(e)=> output(json_flag, json!({"error":"read_failed","message":e.to_string()})) } } else { output(json_flag, json!({"error":"not_found","path":path})); } }
                    } else if pid=="continue" && tname=="ai_search" {
                        // Parse input: query optionally followed by |k=8|strategy=bucket|buckets=16 segments
                        let raw = input.trim().to_string();
                        if raw.is_empty() { output(json_flag, json!({"error":"missing_query"})); }
                        else {
                            let parts: Vec<&str> = raw.split('|').collect();
                            let query = parts[0].trim();
                            let mut k: usize = 8; let mut strategy = "linear".to_string(); let mut buckets: usize = 16;
                            for seg in parts.iter().skip(1) { let seg=seg.trim(); if seg.is_empty() { continue; } if let Some((key,val)) = seg.split_once('=') { match key { "k"=>{ if let Ok(v)=val.parse() { k=v; } }, "strategy"=> strategy=val.to_string(), "buckets"=>{ if let Ok(v)=val.parse() { buckets=v; } }, _=>{} } }
                            }
                            // Load or build artifacts similar to ai::search handler
                            let idx = match stackjet::ai::load_json::<stackjet::ai::RepoIndex>(&root, "index.json") { Ok(i)=>i, Err(_)=> stackjet::ai::build_index(&root).unwrap_or(stackjet::ai::RepoIndex{ version:1, files:Vec::new(), built_at: chrono::Utc::now().timestamp() }) };
                            let emb = match stackjet::ai::load_json::<stackjet::ai::EmbeddingIndex>(&root, "embeddings.json") { Ok(e)=>e, Err(_)=> { let e = stackjet::ai::build_embeddings(&idx, 32); let _ = stackjet::ai::save_json(&root, "embeddings.json", &e); e } };
                            let strat = strategy.to_lowercase();
                            if strat=="bucket" {
                                let ann = match stackjet::ai::load_json::<stackjet::ai::BucketAnnIndex>(&root, "ann_bucket.json") { Ok(a) if a.dim==emb.dim && a.buckets==buckets => a, _ => { let a = stackjet::ai::build_bucket_index(&emb, buckets); let _=stackjet::ai::save_json(&root, "ann_bucket.json", &a); a } };
                                let (hits, candidate_count) = stackjet::ai::ann_bucket_top_k(&query, &emb, &ann, k);
                                let scores = stackjet::ai::score_hits(&query, &emb, &hits);
                                let out_hits: Vec<_> = hits.into_iter().map(|h| json!({"id":h.id,"kind":h.kind,"text":h.text})).collect();
                                output(json_flag, json!({"ok":true,"provider":pid,"tool":tname,"query":query,"k":k,"strategy":strat,"buckets":ann.buckets,"candidate_count":candidate_count,"hits":out_hits,"scores":scores}));
                            } else {
                                let searcher = stackjet::ai::LinearSearcher { emb: &emb };
                                let hits = searcher.top_k(&query, k);
                                let scores = stackjet::ai::score_hits(&query, &emb, &hits);
                                let out_hits: Vec<_> = hits.into_iter().map(|h| json!({"id":h.id,"kind":h.kind,"text":h.text})).collect();
                                output(json_flag, json!({"ok":true,"provider":pid,"tool":tname,"query":query,"k":k,"strategy":strat,"hits":out_hits,"scores":scores}));
                            }
                        }
                    } else {
                        output(json_flag, json!({"ok":true, "provider":pid, "tool":tname, "result": input}));
                    }
                } else { output(json_flag, json!({"error":"tool_not_found","provider":pid,"tool":tname})); } }
                else { output(json_flag, json!({"error":"no_tools","provider":pid})); }
            } else { output(json_flag, json!({"error":"provider_not_found","provider":pid})); }
        }
        other => { output(json_flag, json!({"error":"unknown_action","action":other})); }
    }
    Ok(())
}
