use anyhow::Result; use serde_json::json; use stackjet::store::repo_paths; use stackjet::staging; use crate::handlers::{output::output, common::cwd};

pub fn handle(sub: stackjet::commands::StageSub, json_flag: bool) -> Result<()> {
    let paths = repo_paths(cwd());
    match sub {
        stackjet::commands::StageSub::Add{file} => { staging::add(&paths,&file)?; output(json_flag, json!({"ok":true,"action":"add","file":file})); }
        stackjet::commands::StageSub::Reset{file} => { staging::remove(&paths,&file)?; output(json_flag, json!({"ok":true,"action":"reset","file":file})); }
        stackjet::commands::StageSub::List => { let list = staging::read_stage(&paths)?; output(json_flag, json!({"ok":true,"staged":list})); }
        stackjet::commands::StageSub::Clear => { staging::clear(&paths)?; output(json_flag, json!({"ok":true,"cleared":true})); }
    }
    Ok(())
}
