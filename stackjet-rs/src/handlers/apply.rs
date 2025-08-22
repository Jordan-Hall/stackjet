use anyhow::Result; use serde_json::json; use stackjet::commands; use crate::handlers::output::output;

pub fn handle(aargs: commands::ApplyArgs, json_flag: bool) -> Result<()> {
    use stackjet::store::{repo_paths}; use super::common::cwd; use std::io::Read;
    let strict = aargs.strict; let paths = repo_paths(cwd());
    let mut patch_text = String::new();
    if let Some(file)=aargs.file { patch_text = std::fs::read_to_string(file).unwrap_or_default(); } else { std::io::stdin().read_to_string(&mut patch_text).unwrap(); }
    #[derive(Default)] struct FilePatch { path: String, lines: Vec<String>, added: bool, deleted: bool }
    let mut patches: Vec<FilePatch> = Vec::new(); let mut current: Option<FilePatch> = None;
    for line in patch_text.lines() {
        if line.starts_with("diff --stackjet ") { if let Some(cp)=current.take() { patches.push(cp); } let parts: Vec<&str> = line.split_whitespace().collect(); if parts.len()>=4 { let a=parts[2]; let b=parts[3]; let (added,deleted,path)= if a=="/dev/null" { (true,false, b.trim_start_matches("b/")) } else if b=="/dev/null" { (false,true, a.trim_start_matches("a/")) } else { (false,false, b.trim_start_matches("b/")) }; current = Some(FilePatch { path: path.to_string(), lines: Vec::new(), added, deleted }); }
        } else if let Some(cp)=current.as_mut() { cp.lines.push(line.to_string()); }
    }
    if let Some(cp)=current.take() { patches.push(cp); }
    if !strict { // tolerant mode
        let mut applied: Vec<serde_json::Value> = Vec::new();
        for fp in patches { let full_path = paths.root.join(&fp.path); if fp.deleted { let mut ok=true; if full_path.exists() { ok = std::fs::remove_file(&full_path).is_ok(); } applied.push(json!({"path":fp.path,"ok":ok,"mode":"tolerant","deleted":true})); continue; } if fp.added { if let Some(parent)=full_path.parent() { let _=std::fs::create_dir_all(parent); } let body = fp.lines.join("\n") + "\n"; match std::fs::write(&full_path, body) { Ok(_)=> applied.push(json!({"path":fp.path,"ok":true,"mode":"tolerant","added":true})), Err(e)=> applied.push(json!({"path":fp.path,"ok":false,"error":e.to_string(),"mode":"tolerant"})) } continue; } let mut existing = String::new(); if full_path.exists() { existing = std::fs::read_to_string(&full_path).unwrap_or_default(); } let mut new_lines: Vec<String> = Vec::new(); let mut idx=0usize; for l in &fp.lines { if l.starts_with("@@ ") { continue; } match l.chars().next().unwrap_or(' ') { ' ' => { if let Some(orig)=existing.lines().nth(idx) { new_lines.push(orig.to_string()); } idx+=1; } '-' => { idx+=1; } '+' => { new_lines.push(l[1..].to_string()); } _ => {} } } while let Some(orig)=existing.lines().nth(idx) { new_lines.push(orig.to_string()); idx+=1; } let mut body = new_lines.join("\n"); if fp.lines.iter().any(|l| l==" ") || existing.ends_with('\n') { body.push('\n'); } if let Some(parent)=full_path.parent() { let _=std::fs::create_dir_all(parent); } match std::fs::write(&full_path, body) { Ok(_)=> applied.push(json!({"path":fp.path,"ok":true,"mode":"tolerant"})), Err(e)=> applied.push(json!({"path":fp.path,"ok":false,"error":e.to_string(),"mode":"tolerant"})) }
        }
        output(json_flag, json!({"ok":true,"applied":applied,"strict":false})); return Ok(());
    }
    // strict mode
    let mut applied: Vec<serde_json::Value> = Vec::new();
    for fp in patches { let path = fp.path.clone(); let full_path = paths.root.join(&path); if fp.added { if let Some(parent)=full_path.parent() { let _=std::fs::create_dir_all(parent); } let mut final_text = fp.lines.join("\n"); if !final_text.ends_with('\n') { final_text.push('\n'); } match std::fs::write(&full_path, &final_text) { Ok(_)=> applied.push(json!({"path":path,"ok":true,"mode":"strict","added":true})), Err(e)=> applied.push(json!({"path":path,"ok":false,"error":e.to_string(),"mode":"strict"})) } continue; } let mut orig = String::new(); if full_path.exists() { orig = std::fs::read_to_string(&full_path).unwrap_or_default(); } if fp.deleted { let mut ok=true; if full_path.exists() { ok = std::fs::remove_file(&full_path).is_ok(); } applied.push(json!({"path":path,"ok":ok,"mode":"strict","deleted":true})); continue; } // parse hunks
    #[allow(dead_code)]
    #[derive(Default)] struct Hunk { a_start: usize, a_lines: usize, b_start: usize, b_lines: usize, body: Vec<String> }
        let mut hunks: Vec<Hunk> = Vec::new(); let mut cur_h: Option<Hunk> = None; for l in &fp.lines { if l.starts_with("@@ ") { if let Some(h)=cur_h.take() { hunks.push(h); } // parse header
                let parts: Vec<&str> = l.split_whitespace().collect(); if parts.len()>=3 { let a_range = parts[1]; let b_range = parts[2]; let parse_range = |s:&str| -> (usize,usize) { let s=&s[1..]; if let Some(idx)=s.find(',') { (s[..idx].parse().unwrap_or(0), s[idx+1..].parse().unwrap_or(0)) } else { (s.parse().unwrap_or(0),1) } }; let (a_start,a_len)=parse_range(a_range); let (b_start,b_len)=parse_range(b_range); cur_h = Some(Hunk { a_start, a_lines: a_len, b_start, b_lines: b_len, body: Vec::new() }); }
            } else if l.starts_with('+') || l.starts_with('-') || l.starts_with(' ') { if let Some(h)=cur_h.as_mut() { h.body.push(l.clone()); } }
        } if let Some(h)=cur_h.take() { hunks.push(h); }
    let orig_lines: Vec<String> = orig.lines().map(|s| s.to_string()).collect();
    let mut new_lines: Vec<String> = Vec::new();
    let mut cursor = 1usize; // 1-based
    let mut failed = false; let mut failure_reason: Option<String> = None;
    let orig_len = orig_lines.len();
    for h in &hunks {
        while cursor < h.a_start { // copy unchanged prefix
            if let Some(line) = orig_lines.get(cursor-1) {
                new_lines.push(line.trim_end_matches('\r').to_string());
            } else { failed = true; failure_reason = Some("hunk_a_start_out_of_range".into()); break; }
            cursor += 1;
        }
        if failed { break; }
        for dl in &h.body {
            match dl.chars().next().unwrap_or(' ') {
                ' ' => { // context line
                    if let Some(line) = orig_lines.get(cursor-1) {
                        let orig_norm = line.trim_end_matches('\r');
                        let patch_norm = dl[1..].trim_end_matches('\r');
                        if orig_norm == patch_norm { new_lines.push(orig_norm.to_string()); cursor += 1; }
                        else { failed = true; failure_reason = Some("context_mismatch".into()); break; }
                    } else {
                        // Allow an empty trailing context line representing final newline
                        let patch_norm = dl[1..].trim_end_matches('\r');
                        if patch_norm.is_empty() && cursor-1 == orig_len { /* ignore */ }
                        else { failed = true; failure_reason = Some("context_oob".into()); break; }
                    }
                }
                '-' => { // deletion
                    if let Some(line) = orig_lines.get(cursor-1) {
                        let orig_norm = line.trim_end_matches('\r');
                        let patch_norm = dl[1..].trim_end_matches('\r');
                        if orig_norm == patch_norm { cursor += 1; }
                        else { failed = true; failure_reason = Some("delete_mismatch".into()); break; }
                    } else { failed = true; failure_reason = Some("delete_oob".into()); break; }
                }
                '+' => { // insertion
                    let ins = dl[1..].trim_end_matches('\r');
                    new_lines.push(ins.to_string());
                }
                _ => {}
            }
        }
        if failed { break; }
    }
    if !failed { while cursor <= orig_len { if let Some(line)=orig_lines.get(cursor-1) { new_lines.push(line.trim_end_matches('\r').to_string()); } cursor+=1; } }
    if fp.deleted && !failed {
        let mut ok = true; if full_path.exists() { ok = std::fs::remove_file(&full_path).is_ok(); }
        applied.push(json!({"path":path,"ok":ok,"mode":"strict","deleted":true,"failure_reason":failure_reason}));
    } else if failed {
        applied.push(json!({"path":path,"ok":false,"error":failure_reason.clone().unwrap_or_else(||"apply_failed".into()),"mode":"strict","failure_reason":failure_reason}));
    } else {
        let mut final_text = new_lines.join("\n");
        if fp.lines.iter().any(|l| l==" ") || orig.ends_with('\n') { final_text.push('\n'); }
        if let Some(parent)=full_path.parent() { let _=std::fs::create_dir_all(parent); }
        match std::fs::write(&full_path,&final_text) { Ok(_)=> applied.push(json!({"path":path,"ok":true,"mode":"strict","added":fp.added,"failure_reason":failure_reason})), Err(e)=> applied.push(json!({"path":path,"ok":false,"error":e.to_string(),"mode":"strict","failure_reason":failure_reason})) }
    }
    }
    output(json_flag, json!({"ok":true,"applied":applied,"strict":true})); Ok(())
}
