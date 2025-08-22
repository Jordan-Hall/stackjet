use anyhow::Result; use serde_json::json; use stackjet::store::{repo_paths, read_refs, read_object, read_tree, snapshot_working}; use stackjet::staging; use stackjet::store; use crate::handlers::output::output; use crate::handlers::common::cwd;

pub fn handle(json_flag: bool) -> Result<()> {
    let paths = repo_paths(cwd());
    let refs = read_refs(&paths)?;
    let snap = snapshot_working(&paths)?;
    let working_map = store::flatten_tree(&paths,&snap)?;
    let mut head_map: std::collections::HashMap<String,(String,String)>=std::collections::HashMap::new();
    if let Some(head)=&refs.head_commit { if let Ok(obj)=read_object(&paths, head) { if let Some(tree_id)=obj.get("payload").and_then(|p| p.get("tree")).and_then(|t| t.as_str()) { if let Ok(tree)=read_tree(&paths, tree_id) { head_map = store::flatten_tree(&paths,&tree)?; } } } }
    let mut added=Vec::new(); let mut modified=Vec::new(); let mut deleted=Vec::new();
    let mut all=std::collections::BTreeSet::new(); for k in head_map.keys(){all.insert(k.clone());} for k in working_map.keys(){all.insert(k.clone());}
    for p in all { match (head_map.get(&p), working_map.get(&p)) { (None, Some(_)) => added.push(p), (Some((_t,a)), Some((_t2,b))) if a!=b => modified.push(p), (Some(_), None) => deleted.push(p), _=>{} } }
    let staged = staging::read_stage(&paths).unwrap_or_default();
    output(json_flag, json!({"ok":true,"added":added,"modified":modified,"deleted":deleted,"staged":staged}));
    Ok(())
}
