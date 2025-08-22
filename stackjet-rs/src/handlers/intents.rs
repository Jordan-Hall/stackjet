use anyhow::Result;
use stackjet::commands::IntentsArgs;
use crate::handlers::{common::cwd, output::output};
use stackjet::store::repo_paths;
use stackjet::meta::{read_intents_changes, IntentOrChangeRecord};

pub fn handle(args: IntentsArgs, json: bool) -> Result<()> {
    let paths = repo_paths(cwd());
    let mut list = read_intents_changes(&paths).unwrap_or_default();
    list.sort_by_key(|r| match r { IntentOrChangeRecord::Intent { ts, .. } => *ts, IntentOrChangeRecord::Change { ts, .. } => *ts });
    if let Some(lim) = args.limit { if list.len() > lim { let start = list.len() - lim; list = list[start..].to_vec(); } }
    let json_items: Vec<serde_json::Value> = list.into_iter().map(|r| match r {
        IntentOrChangeRecord::Intent { ts, input, command, args, confidence } => serde_json::json!({"kind":"intent","ts":ts,"input":input,"command":command,"args":args,"confidence":confidence}),
        IntentOrChangeRecord::Change { ts, commit_id, message, files, unchanged } => serde_json::json!({"kind":"change","ts":ts,"commit_id":commit_id,"message":message,"files":files,"unchanged":unchanged})
    }).collect();
    output(json, serde_json::json!({"ok":true,"items":json_items}));
    Ok(())
}
