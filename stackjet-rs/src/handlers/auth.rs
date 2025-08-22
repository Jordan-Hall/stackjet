use anyhow::Result; use serde::{Serialize,Deserialize}; use serde_json::json; use crate::handlers::{output::output, common::cwd}; use stackjet::store::repo_paths;

#[derive(Serialize,Deserialize,Default)]
struct AuthFile { token: String }

pub fn handle(token: Option<String>, json_flag: bool) -> Result<()> {
    let paths = repo_paths(cwd()); let file = paths.meta.join("auth.json");
    if let Some(tok) = token {
        std::fs::create_dir_all(&paths.meta)?; let data = AuthFile { token: tok.clone() }; std::fs::write(&file, serde_json::to_vec_pretty(&data)?)?; output(json_flag, json!({"ok":true}));
    } else {
        if !file.exists() { output(json_flag, json!({"error":"no_credentials"})); }
        else { let data: AuthFile = serde_json::from_slice(&std::fs::read(&file)?)?; let masked = data.token; output(json_flag, json!({"ok":true,"token":masked})); }
    }
    Ok(())
}
