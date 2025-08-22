use anyhow::Result; use serde_json::json; use stackjet::store::{repo_paths, read_refs, write_refs}; use crate::handlers::{output::output, common::cwd};

pub fn handle(args: stackjet::commands::BranchArgs, json_flag: bool) -> Result<()> {
    let paths = repo_paths(cwd()); let mut refs = read_refs(&paths)?; let branches = refs.branches.get_or_insert_with(|| std::collections::HashMap::new());
    match args.sub {
        stackjet::commands::BranchSub::Create { name } => { if branches.contains_key(&name) { output(json_flag, json!({"error":"branch_exists","branch":name})); } else { let head=refs.head_commit.clone(); branches.insert(name.clone(), head.clone().unwrap_or_default()); write_refs(&paths,&refs)?; output(json_flag, json!({"ok":true,"created":name,"head":head})); } }
        stackjet::commands::BranchSub::Switch { name } => { if branches.contains_key(&name) { refs.current_branch=Some(name.clone()); refs.head_commit = branches.get(&name).cloned(); write_refs(&paths,&refs)?; output(json_flag, json!({"ok":true,"switched":name,"head":refs.head_commit})); } else { output(json_flag, json!({"error":"branch_missing","branch":name})); } }
        stackjet::commands::BranchSub::Delete { name } => { if refs.current_branch.as_ref()==Some(&name) { refs.current_branch=None; } let existed=branches.remove(&name).is_some(); write_refs(&paths,&refs)?; if existed { output(json_flag, json!({"ok":true,"deleted":name})); } else { output(json_flag, json!({"error":"branch_missing","branch":name})); } }
        stackjet::commands::BranchSub::List => { output(json_flag, json!({"ok":true,"branches":branches,"current":refs.current_branch})); }
    }
    Ok(())
}
