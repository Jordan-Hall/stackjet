use anyhow::Result; use serde_json::json; use stackjet::store::{repo_paths, read_refs, write_refs, list_object_ids, has_object, copy_object, read_remotes, write_remotes, read_object, RepoPaths}; use crate::handlers::{output::output, common::cwd};

pub fn handle(args: stackjet::commands::RemoteArgs, json_flag: bool) -> Result<()> {
    match args.sub {
        stackjet::commands::RemoteSub::List => { let paths=repo_paths(cwd()); let rems=read_remotes(&paths)?; output(json_flag, json!({"ok":true,"remotes":rems.remotes})); }
        stackjet::commands::RemoteSub::Add { name, url } => { let paths=repo_paths(cwd()); let mut rems=read_remotes(&paths)?; if rems.remotes.iter().any(|r| r.name==name) { output(json_flag, json!({"error":"remote_exists","name":name})); } else { rems.remotes.push(stackjet::types::RemoteConfig { name:name.clone(), url:url.clone() }); write_remotes(&paths,&rems)?; output(json_flag, json!({"ok":true,"added":name})); } }
        stackjet::commands::RemoteSub::Remove { name } => { let paths=repo_paths(cwd()); let mut rems=read_remotes(&paths)?; let before=rems.remotes.len(); rems.remotes.retain(|r| r.name!=name); let changed=rems.remotes.len()!=before; write_remotes(&paths,&rems)?; if changed { output(json_flag, json!({"ok":true,"removed":name})); } else { output(json_flag, json!({"error":"remote_missing","name":name})); } }
        stackjet::commands::RemoteSub::Push { origin } => { do_push(origin, json_flag)?; }
        stackjet::commands::RemoteSub::Pull { origin } => { do_pull(origin, json_flag)?; }
    }
    Ok(())
}

fn do_push(origin: Option<String>, json: bool) -> Result<()> {
    let paths=repo_paths(cwd()); let rems=read_remotes(&paths)?; let name=origin.unwrap_or_else(||"origin".into()); let Some(remote)=rems.remotes.iter().find(|r| r.name==name) else { output(json, json!({"error":"remote missing","name":name})); return Ok(()); }; if !remote.url.starts_with("file://") { output(json, json!({"error":"unsupported remote url","url":remote.url})); return Ok(()); }
    let remote_path=std::path::PathBuf::from(remote.url.trim_start_matches("file://")); let remote_paths=repo_paths(&remote_path); if !remote_paths.objects.exists(){ output(json, json!({"error":"remote repo missing objects dir"})); return Ok(()); }
    let local_refs=read_refs(&paths)?; let mut remote_refs=read_refs(&remote_paths)?; let branch=local_refs.current_branch.clone().unwrap_or_else(||"master".into()); let local_head=match local_refs.head_commit { Some(ref h)=>h.clone(), None=>{ output(json, json!({"error":"no local head"})); return Ok(()); } };
    let remote_branch_map=remote_refs.branches.get_or_insert_with(|| std::collections::HashMap::new()); let remote_head_opt=remote_branch_map.get(&branch).cloned().or(remote_refs.head_commit.clone());
    let is_ancestor = |paths_repo:&RepoPaths, ancestor:&str, descendant:&str| -> bool { if ancestor==descendant { return true; } let mut stack=vec![descendant.to_string()]; let mut seen=std::collections::HashSet::new(); while let Some(cid)=stack.pop(){ if !seen.insert(cid.clone()) { continue; } if cid==ancestor { return true; } if let Ok(val)=read_object(paths_repo,&cid) { if let Some(parents)=val.get("payload").and_then(|p|p.get("parents")).and_then(|p|p.as_array()) { for p in parents { if let Some(s)=p.as_str(){ stack.push(s.to_string()); } } } } } false };
    if let Some(remote_head)=&remote_head_opt { if !is_ancestor(&paths, remote_head, &local_head) { output(json, json!({"error":"non-fast-forward","remote_head":remote_head,"local_head":local_head})); return Ok(()); } }
    let mut copied=0usize; for oid in list_object_ids(&paths)? { if !has_object(&remote_paths,&oid) { copy_object(&paths,&remote_paths,&oid)?; copied+=1; } }
    remote_branch_map.insert(branch.clone(), local_head.clone()); remote_refs.head_commit=Some(local_head.clone()); write_refs(&remote_paths,&remote_refs)?; output(json, json!({"ok":true,"copied":copied,"new_head":local_head}));
    Ok(())
}

fn do_pull(origin: Option<String>, json: bool) -> Result<()> {
    let paths=repo_paths(cwd()); let mut local_refs=read_refs(&paths)?; let rems=read_remotes(&paths)?; let name=origin.unwrap_or_else(||"origin".into()); let Some(remote)=rems.remotes.iter().find(|r| r.name==name) else { output(json, json!({"error":"remote missing","name":name})); return Ok(()); }; if !remote.url.starts_with("file://") { output(json, json!({"error":"unsupported remote url","url":remote.url})); return Ok(()); }
    let remote_path=std::path::PathBuf::from(remote.url.trim_start_matches("file://")); let remote_paths=repo_paths(&remote_path); if !remote_paths.objects.exists(){ output(json, json!({"error":"remote repo missing objects dir"})); return Ok(()); }
    let remote_refs=read_refs(&remote_paths)?; let branch=local_refs.current_branch.clone().unwrap_or_else(||"master".into()); let remote_head = remote_refs.branches.as_ref().and_then(|m| m.get(&branch)).or(remote_refs.head_commit.as_ref()).cloned(); let Some(remote_head)=remote_head else { output(json, json!({"error":"remote_branch_missing"})); return Ok(()); };
    if let Some(local_head)=local_refs.head_commit.clone() { let is_ancestor = |paths_repo:&RepoPaths, ancestor:&str, descendant:&str| -> bool { if ancestor==descendant { return true; } let mut stack=vec![descendant.to_string()]; let mut seen=std::collections::HashSet::new(); while let Some(cid)=stack.pop(){ if !seen.insert(cid.clone()) { continue; } if cid==ancestor { return true; } if let Ok(val)=read_object(paths_repo,&cid) { if let Some(parents)=val.get("payload").and_then(|p|p.get("parents")).and_then(|p|p.as_array()) { for p in parents { if let Some(s)=p.as_str(){ stack.push(s.to_string()); } } } } } false }; if !is_ancestor(&paths,&local_head,&remote_head) { output(json, json!({"error":"non-fast-forward"})); return Ok(()); } }
    for oid in list_object_ids(&remote_paths)? { if !has_object(&paths,&oid) { copy_object(&remote_paths,&paths,&oid)?; } }
    let branches=local_refs.branches.get_or_insert_with(|| std::collections::HashMap::new()); branches.insert(branch.clone(), remote_head.clone()); local_refs.head_commit=Some(remote_head.clone()); write_refs(&paths,&local_refs)?; output(json, json!({"ok":true,"new_head":remote_head}));
    Ok(())
}
