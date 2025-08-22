use anyhow::Result; use serde::{Serialize,Deserialize}; use serde_json::json; use crate::handlers::{output::output, common::cwd}; use stackjet::store::repo_paths;

#[derive(Serialize,Deserialize,Default)]
struct OriginsFile { origins: Vec<String>, active_origin: Option<String> }

pub fn handle(set: Option<String>, json_flag: bool) -> Result<()> {
    let paths = repo_paths(cwd()); let file = paths.meta.join("origins.json");
    let mut data: OriginsFile = if file.exists() { serde_json::from_slice(&std::fs::read(&file)?)? } else { OriginsFile::default() };
    if let Some(val) = set {
        if !data.origins.contains(&val) { data.origins.push(val.clone()); }
        data.active_origin = Some(val);
        std::fs::create_dir_all(&paths.meta)?; std::fs::write(&file, serde_json::to_vec_pretty(&data)?)?;
        output(json_flag, json!({"ok":true,"origins":data.origins,"active_origin":data.active_origin}));
    } else {
        output(json_flag, json!({"ok":true,"origins":data.origins,"active_origin":data.active_origin}));
    }
    Ok(())
}
