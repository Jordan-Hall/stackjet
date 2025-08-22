use anyhow::Result; use stackjet::store::{RepoPaths, repo_paths, snapshot_working, read_refs}; use stackjet::staging; use std::path::PathBuf; use crate::handlers::output::output;

pub fn cwd() -> PathBuf { std::env::current_dir().unwrap() }

pub fn repo_paths_cwd() -> RepoPaths { repo_paths(cwd()) }

pub fn run_tui_fallback(json: bool, reason: Option<&str>) -> Result<()> {
    let paths = repo_paths_cwd();
    if json {
        let refs = read_refs(&paths)?;
        let snap = snapshot_working(&paths)?;
        let staged = staging::read_stage(&paths)?;
        let summary = serde_json::json!({
            "ok": true,
            "head": refs.head_commit,
            "branch": refs.current_branch,
            "tree": snap.id,
            "staged": staged,
            "reason": reason
        });
    crate::handlers::output::output(true, summary);
        return Ok(());
    }
    let refs = read_refs(&paths)?;
    let snap = snapshot_working(&paths)?;
    let staged = staging::read_stage(&paths)?;
    let summary = serde_json::json!({
        "ok": true,
        "head": refs.head_commit,
        "branch": refs.current_branch,
        "tree": snap.id,
        "staged": staged,
        "reason": reason
    });
    output(false, summary);
    Ok(())
}
