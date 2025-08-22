use anyhow::Result; use serde_json::json; use stackjet::commands::SubmoduleSub; use stackjet::store::{repo_paths, read_submodules, write_submodules, SubmoduleEntry}; use crate::handlers::output::output; use super::common::cwd; 

pub fn handle(sub: SubmoduleSub, json_flag: bool) -> Result<()> {
    let paths = repo_paths(cwd());
    match sub {
        SubmoduleSub::Add { path, url, commit } => {
            if path.contains("..") || path.starts_with('/') { output(json_flag, json!({"error":"invalid_path","path":path})); return Ok(()); }
            let mut cfg = read_submodules(&paths)?;
            if cfg.modules.iter().any(|m| m.path==path) { output(json_flag, json!({"error":"submodule_exists","path":path})); }
            else {
                cfg.modules.push(SubmoduleEntry { path: path.clone(), url: url.clone(), commit: commit.clone() });
                write_submodules(&paths, &cfg)?;
                output(json_flag, json!({"ok":true,"added": {"path":path,"url":url,"commit":commit}}));
            }
        }
        SubmoduleSub::List => { let cfg = read_submodules(&paths)?; output(json_flag, json!({"ok":true,"submodules":cfg.modules})); }
        SubmoduleSub::Show { path } => { let cfg = read_submodules(&paths)?; if let Some(m)=cfg.modules.iter().find(|m| m.path==path) { output(json_flag, json!({"ok":true,"submodule":m})); } else { output(json_flag, json!({"error":"not_found","path":path})); } }
        SubmoduleSub::Remove { path } => { let mut cfg = read_submodules(&paths)?; let before = cfg.modules.len(); cfg.modules.retain(|m| m.path!=path); if cfg.modules.len()==before { output(json_flag, json!({"error":"not_found","path":path})); } else { write_submodules(&paths,&cfg)?; output(json_flag, json!({"ok":true,"removed":path})); } }
        SubmoduleSub::Update { path, commit } => { let mut cfg = read_submodules(&paths)?; if let Some(idx)=cfg.modules.iter().position(|m| m.path==path) { cfg.modules[idx].commit=commit.clone(); write_submodules(&paths,&cfg)?; output(json_flag, json!({"ok":true,"updated": {"path":path,"commit":cfg.modules[idx].commit}})); } else { output(json_flag, json!({"error":"not_found","path":path})); } }
        SubmoduleSub::Sync { init, update } => {
            let cfg = read_submodules(&paths)?; let mut results = Vec::new();
            for m in cfg.modules.iter() { let dir = paths.root.join(&m.path); if !dir.exists() { if init { let status = std::process::Command::new("git").args(["clone","--depth","1", &m.url, dir.to_string_lossy().as_ref()]).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status(); if let Ok(st)=status { if st.success() { results.push(json!({"path":m.path,"action":"cloned"})); } else { results.push(json!({"path":m.path,"error":"clone_failed","code":st.code()})); } } else { results.push(json!({"path":m.path,"error":"clone_exec_failed"})); } } else { results.push(json!({"path":m.path,"skipped":"missing (use --init)"})); continue; } } else if update { let fetch = std::process::Command::new("git").current_dir(&dir).args(["fetch","--depth","1","origin"]).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status(); if let Ok(fst)=fetch { if !fst.success() { results.push(json!({"path":m.path,"error":"fetch_failed","code":fst.code()})); continue; } } else { results.push(json!({"path":m.path,"error":"fetch_exec_failed"})); continue; } let target_ref = m.commit.clone().unwrap_or_else(|| "origin/HEAD".into()); let checkout = if m.commit.is_some() { std::process::Command::new("git").current_dir(&dir).args(["checkout", target_ref.as_str()]).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status() } else { let try_master = std::process::Command::new("git").current_dir(&dir).args(["checkout","master"]).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status(); if let Ok(st)=try_master { if st.success() { Ok(st) } else { std::process::Command::new("git").current_dir(&dir).args(["checkout","main"]).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status() } } else { try_master } }; if let Ok(cst)=checkout { if cst.success() { if m.commit.is_none() { let _=std::process::Command::new("git").current_dir(&dir).args(["reset","--hard","origin/master"]).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status(); let _=std::process::Command::new("git").current_dir(&dir).args(["reset","--hard","origin/main"]).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status(); } results.push(json!({"path":m.path,"action":"updated"})); } else { results.push(json!({"path":m.path,"error":"checkout_failed","code":cst.code()})); } } else { results.push(json!({"path":m.path,"error":"checkout_exec_failed"})); } } else { results.push(json!({"path":m.path,"skipped":"exists"})); } }
            output(json_flag, json!({"ok":true,"results":results}));
        }
    }
    Ok(())
}
