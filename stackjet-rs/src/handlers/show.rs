use anyhow::Result; use serde_json::json; use stackjet::store::{repo_paths, read_object}; use crate::handlers::{output::output, common::cwd};

pub fn handle(args: stackjet::commands::ShowArgs, json_flag: bool) -> Result<()> {
    let paths=repo_paths(cwd()); let Some(id)=args.id.as_ref() else { output(json_flag, json!({"error":"missing id"})); return Ok(()); };
    match read_object(&paths,id) {
        Ok(val)=> {
            if args.raw { output(json_flag, json!({"ok":true,"raw":val})); }
            else {
                let kind=val.get("r#type").or_else(|| val.get("type")).and_then(|v| v.as_str()).unwrap_or("unknown");
                let payload=val.get("payload").cloned().unwrap_or(json!({}));
                if args.payload_only { output(json_flag, json!({"ok":true,"payload":payload})); }
                else { output(json_flag, json!({"ok":true,"id":id,"kind":kind,"payload":payload})); }
            }
        }
        Err(_)=> output(json_flag, json!({"error":"object not found","id":id}))
    }
    Ok(())
}
