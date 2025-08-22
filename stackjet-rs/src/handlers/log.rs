use anyhow::Result; use serde_json::json; use stackjet::store::{repo_paths, read_refs, read_object}; use crate::handlers::{output::output, common::cwd};

pub fn handle(args: stackjet::commands::LogArgs, json_flag: bool) -> Result<()> {
    let paths = repo_paths(cwd()); let refs = read_refs(&paths)?; let Some(mut head)=refs.head_commit.clone() else { output(json_flag, json!({"ok":true,"log":[]})); return Ok(()); };
    let limit = args.limit.unwrap_or(50); let mut out=Vec::new();
    if args.full_graph { let mut queue=std::collections::VecDeque::new(); let mut seen=std::collections::HashSet::new(); queue.push_back(head.clone()); while let Some(cid)=queue.pop_front() { if !seen.insert(cid.clone()) { continue; } if let Ok(obj)=read_object(&paths,&cid) { let parents=obj.get("payload").and_then(|p| p.get("parents")).and_then(|p| p.as_array()).cloned().unwrap_or_default(); let msg=obj.get("payload").and_then(|p| p.get("message")).and_then(|m| m.as_str()).unwrap_or(""); out.push(json!({"id":cid,"parents":parents,"message":msg})); if out.len()>=limit { break; } for p in parents { if let Some(s)=p.as_str() { queue.push_back(s.to_string()); } } } } }
    else { while out.len()<limit { if let Ok(obj)=read_object(&paths,&head) { let parents=obj.get("payload").and_then(|p| p.get("parents")).and_then(|p| p.as_array()).cloned().unwrap_or_default(); let msg=obj.get("payload").and_then(|p| p.get("message")).and_then(|m| m.as_str()).unwrap_or(""); out.push(json!({"id":head,"parents":parents,"message":msg})); if parents.is_empty(){ break; } head = parents[0].as_str().unwrap_or("").to_string(); } else { break; } } }
    output(json_flag, json!({"ok":true,"log":out}));
    Ok(())
}
