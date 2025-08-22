use anyhow::Result;
use serde::Serialize;
use stackjet::commands::SnapshotArgs;
use crate::handlers::common::cwd;
use crate::handlers::output::output;
use stackjet::store::{repo_paths, snapshot_working};

#[derive(Serialize)]
pub struct SnapshotResult {
    pub ok: bool,
    pub tree: String,
    pub entries: usize,
    pub parallel: bool,
}

pub fn handle(args: SnapshotArgs, json: bool) -> Result<()> {
    let paths = repo_paths(cwd());
    let tree = snapshot_working(&paths)?;
    let res = SnapshotResult { ok: true, tree: tree.id, entries: tree.entries.len(), parallel: args.parallel };
    let v = serde_json::to_value(res)?;
    output(json, v);
    Ok(())
}
