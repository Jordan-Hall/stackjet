use anyhow::Result;
use serde_json::json;
use stackjet::store::{self, repo_paths, snapshot_working, read_refs};
use stackjet::diff::{self, diff_text, compress_hunks, diff_flat_maps};
use stackjet::commands;
use crate::handlers::output::output;
use super::common::cwd;

pub fn handle(dargs: commands::DiffArgs, json_flag: bool) -> Result<()> {
    let paths = repo_paths(cwd());
    let refs = read_refs(&paths)?;
    let from_commit_id = dargs.from_commit.as_ref().or(refs.head_commit.as_ref());
    let to_commit_id = dargs.to_commit.as_ref();
    let tree_id_for = |cid: &str| -> Option<String> {
        let cv = store::read_object(&paths, cid).ok()?;
        cv.get("payload").and_then(|p| p.get("tree")).and_then(|t| t.as_str()).map(|s| s.to_string())
    };

    if dargs.path.is_none() {
        // Whole tree diff
    let from_map = if let Some(cid) = from_commit_id {
            if let Some(tid) = tree_id_for(cid) {
                if let Ok(tree) = store::read_tree(&paths, &tid) {
                    store::flatten_tree(&paths, &tree).unwrap_or_default()
                } else { std::collections::HashMap::new() }
            } else { std::collections::HashMap::new() }
        } else { std::collections::HashMap::new() };
        let to_map = if let Some(cid) = to_commit_id {
            if let Some(tid) = tree_id_for(cid) {
                if let Ok(tree) = store::read_tree(&paths, &tid) {
                    store::flatten_tree(&paths, &tree).unwrap_or_default()
                } else { std::collections::HashMap::new() }
            } else { std::collections::HashMap::new() }
        } else {
            let snap = snapshot_working(&paths)?;
            store::flatten_tree(&paths, &snap)?
        };

        let mut changes_json: Vec<serde_json::Value> = Vec::new();
        if dargs.ignore_whitespace || dargs.detect_renames {
            let mut added_paths = Vec::new();
            let mut deleted_paths = Vec::new();
            let mut modified_paths = Vec::new();
            let mut all = std::collections::BTreeSet::new();
            for k in from_map.keys() { all.insert(k.clone()); }
            for k in to_map.keys() { all.insert(k.clone()); }
            let read_blob_content = |id: &str| -> String {
                store::read_object(&paths, id).ok()
                    .and_then(|v| v.get("payload")?.get("content")?.as_str().map(|s| s.to_string()))
                    .unwrap_or_default()
            };
            let normalize = |s: &str| -> String { s.chars().filter(|c| !c.is_whitespace()).collect() };
            for path in all.iter() {
                let a = from_map.get(path);
                let b = to_map.get(path);
                match (a, b) {
                    (Some((_ta, ida)), Some((_tb, idb))) if ida == idb => {}
                    (Some((_ta, ida)), Some((_tb, idb))) => {
                        if dargs.ignore_whitespace {
                            let ca = read_blob_content(ida);
                            let cb = read_blob_content(idb);
                            if normalize(&ca) == normalize(&cb) { continue; }
                        }
                        modified_paths.push(path.clone());
                    }
                    (Some(_), None) => deleted_paths.push(path.clone()),
                    (None, Some(_)) => added_paths.push(path.clone()),
                    _ => {}
                }
            }
            if dargs.detect_renames {
                let mut rename_pairs = Vec::new();
                let mut used_added = std::collections::HashSet::new();
                for del in deleted_paths.iter() {
                    let (_t_del, id_del) = from_map.get(del).unwrap();
                    let text_del = read_blob_content(id_del);
                    let dlc = text_del.lines().count();
                    let mut best: Option<(String, f64)> = None;
                    for add in added_paths.iter() {
                        if used_added.contains(add) { continue; }
                        let (_t_add, id_add) = to_map.get(add).unwrap();
                        let text_add = read_blob_content(id_add);
                        let alc = text_add.lines().count();
                        let hunks_raw = diff::diff_text(&text_del, &text_add);
                        let mut added_lines = 0usize; let mut removed_lines = 0usize;
                        for h in &hunks_raw { for l in &h.lines { if l.starts_with('+'){added_lines+=1;} else if l.starts_with('-'){removed_lines+=1;} } }
                        let denom = (dlc + alc) as f64;
                        let similarity = if denom == 0.0 { 1.0 } else { 1.0 - (added_lines + removed_lines) as f64 / denom };
                        if similarity >= 0.80 {
                            if best.as_ref().map(|b| similarity > b.1).unwrap_or(true) {
                                best = Some((add.clone(), similarity));
                            }
                        }
                    }
                    if let Some((add_match, sim)) = best {
                        used_added.insert(add_match.clone());
                        rename_pairs.push((del.clone(), add_match, sim));
                    }
                }
                if !rename_pairs.is_empty() {
                    deleted_paths.retain(|d| !rename_pairs.iter().any(|(dd, _, _)| dd == d));
                    added_paths.retain(|a| !rename_pairs.iter().any(|(_, aa, _)| aa == a));
                    for (from_p, to_p, sim) in rename_pairs {
                        changes_json.push(json!({"kind":"renamed","from":from_p,"to":to_p,"similarity":sim}));
                    }
                }
            }
            for p in added_paths { changes_json.push(json!({"path":p,"kind":"added"})); }
            for p in modified_paths { changes_json.push(json!({"path":p,"kind":"modified"})); }
            for p in deleted_paths { changes_json.push(json!({"path":p,"kind":"deleted"})); }
            changes_json.sort_by(|a,b| a.get("path").and_then(|v| v.as_str()).unwrap_or("").cmp(b.get("path").and_then(|v| v.as_str()).unwrap_or("")));
        } else {
            for ch in diff_flat_maps(&from_map, &to_map) {
                changes_json.push(json!({"path":ch.path,"kind":ch.kind}));
            }
        }
        let changes = changes_json;

        if dargs.name_only {
            let mut names = Vec::new();
            for ch in &changes {
                if let Some(p) = ch.get("path").and_then(|v| v.as_str()) { names.push(p.to_string()); }
                else if ch.get("kind").and_then(|k| k.as_str()) == Some("renamed") {
                    if let Some(to) = ch.get("to").and_then(|v| v.as_str()) { names.push(to.to_string()); }
                }
            }
            output(json_flag, json!({"ok":true,"paths":names}));
            return Ok(());
        }
        if dargs.name_status {
            let mut entries = Vec::new();
            for ch in &changes {
                if ch.get("kind").and_then(|k| k.as_str()) == Some("renamed") {
                    entries.push(json!({"status":"R","from":ch.get("from"),"to":ch.get("to")}));
                } else if let Some(p) = ch.get("path").and_then(|v| v.as_str()) {
                    let status = match ch.get("kind").and_then(|k| k.as_str()).unwrap_or("") {
                        "added" => "A", "modified" => "M", "deleted" => "D", other => other
                    };
                    entries.push(json!({"status":status,"path":p}));
                }
            }
            output(json_flag, json!({"ok":true,"name_status":entries}));
            return Ok(());
        }
        let mut stats = Vec::new();
        if dargs.stat {
            let read_blob_content = |id: &str| -> String {
                store::read_object(&paths, id).ok()
                    .and_then(|v| v.get("payload")?.get("content")?.as_str().map(|s| s.to_string()))
                    .unwrap_or_default()
            };
            for ch in &changes {
                let kind = ch.get("kind").and_then(|k| k.as_str()).unwrap_or("");
                if kind == "renamed" { continue; }
                let path = match ch.get("path").and_then(|p| p.as_str()) { Some(p) => p, None => continue };
                let (a_text, b_text) = match kind {
                    "added" => (String::new(), to_map.get(path).map(|(_t,i)| read_blob_content(i)).unwrap_or_default()),
                    "deleted" => (from_map.get(path).map(|(_t,i)| read_blob_content(i)).unwrap_or_default(), String::new()),
                    "modified" => (from_map.get(path).map(|(_t,i)| read_blob_content(i)).unwrap_or_default(), to_map.get(path).map(|(_t,i)| read_blob_content(i)).unwrap_or_default()),
                    _ => (String::new(), String::new())
                };
                if matches!(kind, "added"|"deleted"|"modified") {
                    let hunks_raw = diff::diff_text(&a_text, &b_text);
                    let mut added_lines = 0usize; let mut removed_lines = 0usize;
                    for h in &hunks_raw { for l in &h.lines { if l.starts_with('+'){added_lines+=1;} else if l.starts_with('-'){removed_lines+=1;} } }
                    stats.push(json!({"path":path,"kind":kind,"added":added_lines,"removed":removed_lines}));
                }
            }
        }
        if dargs.git_style {
            let ctx = dargs.context;
            let mut patches = Vec::new();
            for ch in &changes {
                let kind = ch.get("kind").and_then(|k| k.as_str()).unwrap_or("");
                if kind == "renamed" { continue; }
                let path = match ch.get("path").and_then(|p| p.as_str()) { Some(p) => p, None => continue };
                let read_blob_content = |id: &str| -> String {
                    store::read_object(&paths, id).ok()
                        .and_then(|v| v.get("payload")?.get("content")?.as_str().map(|s| s.to_string()))
                        .unwrap_or_default()
                };
                let (a_text, b_text) = match kind {
                    "added" => (String::new(), to_map.get(path).map(|(_t,i)| read_blob_content(i)).unwrap_or_default()),
                    "deleted" => (from_map.get(path).map(|(_t,i)| read_blob_content(i)).unwrap_or_default(), String::new()),
                    "modified" => (from_map.get(path).map(|(_t,i)| read_blob_content(i)).unwrap_or_default(), to_map.get(path).map(|(_t,i)| read_blob_content(i)).unwrap_or_default()),
                    _ => (String::new(), String::new())
                };
                let raw_hunks = diff_text(&a_text, &b_text);
                let comp = compress_hunks(&raw_hunks, ctx);
                let mut file_patch = String::new();
                match kind {
                    "added" => { file_patch.push_str(&format!("diff --stackjet /dev/null b/{0}\n", path)); file_patch.push_str("--- /dev/null\n"); file_patch.push_str(&format!("+++ b/{0}\n", path)); }
                    "deleted" => { file_patch.push_str(&format!("diff --stackjet a/{0} /dev/null\n", path)); file_patch.push_str(&format!("--- a/{0}\n", path)); file_patch.push_str("+++ /dev/null\n"); }
                    _ => { file_patch.push_str(&format!("diff --stackjet a/{0} b/{0}\n", path)); file_patch.push_str(&format!("--- a/{0}\n", path)); file_patch.push_str(&format!("+++ b/{0}\n", path)); }
                }
                for h in &comp { file_patch.push_str(&format!("@@ -{},{} +{},{} @@\n", h.a_start, h.a_lines, h.b_start, h.b_lines)); for l in &h.lines { file_patch.push_str(l); file_patch.push('\n'); } }
                patches.push(file_patch);
            }
            let body = patches.join("\n");
            if dargs.stat { output(json_flag, json!({"ok":true,"patch":body,"stat":stats})); }
            else { output(json_flag, json!({"ok":true,"patch":body})); }
        } else if dargs.stat { output(json_flag, json!({"ok":true,"changes":changes,"stat":stats})); }
        else { output(json_flag, json!({"ok":true,"changes":changes})); }
        return Ok(());
    }

    // Single file diff
    let file = dargs.path.clone().unwrap();
    let mut from_present = false;
    let from_contents = if let Some(cid) = from_commit_id {
        if let Some(tree_id) = tree_id_for(cid) {
            if let Ok(tree) = store::read_tree(&paths, &tree_id) {
                let flat = store::flatten_tree(&paths, &tree)?;
                if let Some((_t, id)) = flat.get(&file) {
                    from_present = true;
                    if let Ok(obj) = store::read_object(&paths, id) {
                        obj.get("payload").and_then(|p| p.get("content")).and_then(|c| c.as_str()).unwrap_or("").to_string()
                    } else { String::new() }
                } else { String::new() }
            } else { String::new() }
        } else { String::new() }
    } else { String::new() };

    let mut to_present = false;
    let to_contents = if let Some(cid) = to_commit_id {
        if let Some(tree_id) = tree_id_for(cid) {
            if let Ok(tree) = store::read_tree(&paths, &tree_id) {
                let flat = store::flatten_tree(&paths, &tree)?;
                if let Some((_t, id)) = flat.get(&file) {
                    to_present = true;
                    if let Ok(obj) = store::read_object(&paths, id) {
                        obj.get("payload").and_then(|p| p.get("content")).and_then(|c| c.as_str()).unwrap_or("").to_string()
                    } else { String::new() }
                } else { String::new() }
            } else { String::new() }
        } else { String::new() }
    } else {
        let wp = paths.root.join(&file);
        if wp.exists() { to_present = true; std::fs::read_to_string(&wp).unwrap_or_default() } else { String::new() }
    };

    let hunks = diff_text(&from_contents, &to_contents);
    let compressed = compress_hunks(&hunks, dargs.context);
    let summary = if dargs.summary {
        let mut added=0usize; let mut removed=0usize; let mut blocks=0usize; let mut in_block=false;
        for h in &compressed { for l in &h.lines { if l.starts_with('+'){added+=1; if !in_block { blocks+=1; in_block=true; } } else if l.starts_with('-'){ removed+=1; if !in_block { blocks+=1; in_block=true; } } else { in_block=false; } } }
        let a_line_count = from_contents.lines().count();
        let b_line_count = to_contents.lines().count();
        let similarity = if a_line_count + b_line_count == 0 { 1.0 } else { 1.0 - (added + removed) as f64 / (a_line_count + b_line_count) as f64 };
        Some(json!({"added_lines":added,"removed_lines":removed,"changed_blocks":blocks,"a_lines":a_line_count,"b_lines":b_line_count,"similarity":similarity}))
    } else { None };
    let patch = if dargs.unified {
        let mut parts = Vec::new();
        for h in &compressed { parts.push(format!("@@ -{},{} +{},{} @@", h.a_start, h.a_lines, h.b_start, h.b_lines)); for l in &h.lines { parts.push(l.clone()); } }
        Some(parts.join("\n"))
    } else { None };
    if dargs.git_style {
        let mut file_patch = String::new();
        match (from_present, to_present) {
            (false, true) => { file_patch.push_str(&format!("diff --stackjet /dev/null b/{0}\n", file)); file_patch.push_str("--- /dev/null\n"); file_patch.push_str(&format!("+++ b/{0}\n", file)); }
            (true, false) => { file_patch.push_str(&format!("diff --stackjet a/{0} /dev/null\n", file)); file_patch.push_str(&format!("--- a/{0}\n", file)); file_patch.push_str("+++ /dev/null\n"); }
            _ => { file_patch.push_str(&format!("diff --stackjet a/{0} b/{0}\n", file)); file_patch.push_str(&format!("--- a/{0}\n", file)); file_patch.push_str(&format!("+++ b/{0}\n", file)); }
        }
        for h in &compressed { file_patch.push_str(&format!("@@ -{},{} +{},{} @@\n", h.a_start, h.a_lines, h.b_start, h.b_lines)); for l in &h.lines { file_patch.push_str(l); file_patch.push('\n'); } }
        output(json_flag, json!({"ok":true,"patch":file_patch}));
        return Ok(());
    }
    let mut resp = json!({"ok":true,"hunks":compressed});
    if let Some(s)=summary { resp["summary"] = s; }
    if let Some(p)=patch { resp["patch"] = json!(p); }
    output(json_flag, resp);
    Ok(())
}
