use anyhow::Result;
use serde::Serialize;
use stackjet::commands::SaveArgs; // commands are re-exported by crate root
use crate::handlers::common::cwd;
use crate::handlers::output::output;
use stackjet::store::{repo_paths, read_refs, snapshot_working, write_commit, write_refs, read_object};
use stackjet::meta::{read_intents_changes, write_intents_changes, IntentOrChangeRecord};

#[derive(Serialize)]
pub struct SaveResult<'a> {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")] pub id: Option<String>,
    pub message: &'a str,
    pub unchanged: bool,
}

pub fn handle(args: SaveArgs, json: bool) -> Result<()> {
    let paths = repo_paths(cwd());
    let mut refs = read_refs(&paths).unwrap_or_default();
    let tree = snapshot_working(&paths)?;
    let mut changed: Vec<String> = Vec::new();
    if let Some(head) = refs.head_commit.clone() {
        if let Ok(prev_commit) = read_object(&paths, &head) {
            let prev_tree_id = prev_commit.get("payload").and_then(|p| p.get("tree")).and_then(|t| t.as_str()).map(|s| s.to_string());
            if let Some(prev_tid) = prev_tree_id {
                if let Ok(prev_tree) = read_object(&paths, &prev_tid) {
                    if let Some(entries) = prev_tree.get("payload").and_then(|p| p.get("entries")).and_then(|e| e.as_array()) {
                        let prev_map: std::collections::HashMap<String, String> = entries.iter().filter_map(|e| Some((e.get("name")?.as_str()?.to_string(), e.get("id")?.as_str()?.to_string()))).collect();
                        let curr_map: std::collections::HashMap<String, String> = tree.entries.iter().map(|e| (e.name.clone(), e.id.clone())).collect();
                        for (n, cid) in &curr_map {
                            if !prev_map.contains_key(n) { changed.push(n.clone()); }
                            else if prev_map.get(n).unwrap() != cid { changed.push(n.clone()); }
                        }
                        for (n, _) in &prev_map { if !curr_map.contains_key(n) { changed.push(n.clone()); } }
                    }
                }
            }
        }
    } else {
        changed.extend(tree.entries.iter().map(|e| e.name.clone()));
    }

    if changed.is_empty() {
        let base_msg = args.message.clone().unwrap_or_else(|| "Save".into());
        // log unchanged save event
        let mut log = read_intents_changes(&paths).unwrap_or_default();
        log.push(IntentOrChangeRecord::Change { ts: chrono::Utc::now().timestamp(), commit_id: None, message: base_msg.clone(), files: vec![], unchanged: true });
        let _ = write_intents_changes(&paths, &log);
        let res = SaveResult { ok: true, id: None, message: &base_msg, unchanged: true };
        let v = serde_json::to_value(&res).unwrap();
        output(json, v);
    } else {
        changed.sort();
        let top: Vec<String> = changed.iter().take(3).cloned().collect();
        let enriched: String = format!("{}: {}", args.message.clone().unwrap_or_else(|| "Save".into()), top.join(", "));
        let parents = refs.head_commit.iter().cloned().collect::<Vec<String>>();
        let commit = write_commit(&paths, parents, tree.id.clone(), Some(enriched.clone()), "you")?;
        refs.head_commit = Some(commit.id.clone());
    if refs.main.is_none() { refs.main = refs.head_commit.clone(); }
    if refs.current_branch.is_none() { refs.current_branch = Some("master".into()); }
        let mut map = refs.branches.take().unwrap_or_default();
        let branch = refs.current_branch.clone().unwrap();
        map.insert(branch, refs.head_commit.clone().unwrap());
        refs.branches = Some(map);
        write_refs(&paths, &refs)?;
    // log change record with file list (full changed list)
    let mut log = read_intents_changes(&paths).unwrap_or_default();
    log.push(IntentOrChangeRecord::Change { ts: chrono::Utc::now().timestamp(), commit_id: Some(commit.id.clone()), message: enriched.clone(), files: changed.clone(), unchanged: false });
    let _ = write_intents_changes(&paths, &log);
    let res = SaveResult { ok: true, id: Some(commit.id), message: &enriched, unchanged: false };
    let v = serde_json::to_value(&res).unwrap();
    output(json, v);
    }
    Ok(())
}
