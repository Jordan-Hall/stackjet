use anyhow::Result; use serde_json::json; use stackjet::{store::{repo_paths, read_refs, write_refs, write_commit, read_tree, read_object, write_tree}, staging, types::TreeEntry}; use crate::handlers::output::output; use crate::handlers::common::cwd;

pub fn handle(args: stackjet::commands::CommitArgs, json: bool) -> Result<()> {
    let paths = repo_paths(cwd());
    let mut refs = read_refs(&paths)?;
    // base map from head
    let mut base_map: std::collections::HashMap<String,(String,String)> = std::collections::HashMap::new();
    if let Some(head)=&refs.head_commit { if let Ok(obj)=read_object(&paths, head) { if let Some(tree_id)=obj.get("payload").and_then(|p| p.get("tree")).and_then(|t| t.as_str()) { if let Ok(tree)=read_tree(&paths, tree_id) { base_map = stackjet::store::flatten_tree(&paths,&tree)?; } } } }
    let snap = stackjet::store::snapshot_working(&paths)?; let working_map = stackjet::store::flatten_tree(&paths,&snap)?;
    let staged = staging::read_stage(&paths)?; let doing_partial = !staged.is_empty();
    let mut new_map = if doing_partial { base_map.clone() } else { working_map.clone() };
    if doing_partial { for p in &staged { if let Some((_t,id))=working_map.get(p) { new_map.insert(p.clone(), ("blob".into(), id.clone())); } } }
    use std::collections::{BTreeMap, HashMap};
    let mut dir_entries: BTreeMap<String, Vec<TreeEntry>> = BTreeMap::new();
    for (p,(_t,id)) in &new_map { let parts: Vec<&str> = p.split('/').collect(); let file = parts.last().unwrap(); let dir = if parts.len()==1 { "".to_string() } else { parts[..parts.len()-1].join("/") }; dir_entries.entry(dir.clone()).or_default().push(TreeEntry { name:file.to_string(), r#type:"blob".into(), id:id.clone() }); if parts.len()>1 { for i in 1..parts.len() { dir_entries.entry(parts[..i].join("/")).or_default(); } } }
    let mut built_ids: HashMap<String,String> = HashMap::new();
    let mut dirs: Vec<String> = dir_entries.keys().cloned().collect();
    dirs.sort_by_key(|d| -(d.matches('/').count() as isize));
    for d in dirs { let mut entries = dir_entries.get(&d).cloned().unwrap_or_default(); let prefix = if d.is_empty(){String::new()} else { format!("{}/", d) }; let mut child_dirs: Vec<String> = built_ids.keys().filter(|k| k.starts_with(&prefix) && k.len()>prefix.len() && !k[prefix.len()..].contains('/')).cloned().collect(); child_dirs.sort(); for cd in child_dirs { if let Some(tid)=built_ids.get(&cd) { let name = if d.is_empty(){ cd.clone() } else { cd[prefix.len()..].to_string() }; entries.push(TreeEntry { name, r#type:"tree".into(), id:tid.clone() }); } } entries.sort_by(|a,b| a.name.cmp(&b.name)); let tree = write_tree(&paths, entries)?; built_ids.insert(d.clone(), tree.id.clone()); }
    let root_tree_id = built_ids.get("").cloned().unwrap_or_else(|| write_tree(&paths, vec![]).unwrap().id);
    let parents = refs.head_commit.iter().cloned().collect::<Vec<_>>();
    let commit = write_commit(&paths, parents, root_tree_id.clone(), args.message.clone(), "cli")?;
    let branches = refs.branches.get_or_insert_with(|| std::collections::HashMap::new());
    refs.head_commit = Some(commit.id.clone());
    if let Some(cur)=refs.current_branch.clone() { branches.insert(cur.clone(), commit.id.clone()); if cur=="master" { refs.main=Some(commit.id.clone()); } }
    else { branches.insert("master".into(), commit.id.clone()); if refs.main.is_none() { refs.main = refs.head_commit.clone(); } refs.current_branch = Some("master".into()); }
    write_refs(&paths,&refs)?;
    if doing_partial { staging::clear(&paths)?; }
    let mut partial=false; if doing_partial { for (p,(_t,idw)) in &working_map { if !staged.contains(p) { if base_map.get(p).map(|(_,id)| id)!=Some(idw) { partial=true; break; } } } }
    output(json, json!({"ok":true,"id":commit.id,"tree":root_tree_id,"partial":partial}));
    Ok(())
}
