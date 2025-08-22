use serde::{Serialize, Deserialize};
use anyhow::Result;
use std::fs;
use crate::store::RepoPaths;

#[derive(Serialize, Deserialize, Default, Clone, Debug)]
pub struct Config { pub active_origin: Option<String> }

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Origin { pub id: String, pub url: String, pub name: Option<String> }

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Credential { pub origin_id: String, pub token: String, pub user: Option<String> }

// Lightweight proposal + stack data (MVP) stored in meta JSON arrays.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Proposal { pub id: String, pub title: String, pub base: Option<String>, pub head: Option<String>, pub created_at: i64, pub head_commit: Option<String> }

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Stack { pub id: String, pub name: String, pub items: Vec<String>, pub created_at: i64 }

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct PipelineRun { pub id: String, pub created_at: i64, pub status: String, pub steps: Vec<String>, pub head_commit: Option<String> }

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(tag="kind")]
pub enum IntentOrChangeRecord {
	Intent { ts: i64, input: String, command: String, args: Vec<String>, confidence: f32 },
	Change { ts: i64, commit_id: Option<String>, message: String, files: Vec<String>, unchanged: bool }
}

fn ensure_meta(paths: &RepoPaths) -> Result<()> { std::fs::create_dir_all(&paths.meta)?; Ok(()) }

pub fn read_config(paths: &RepoPaths) -> Result<Config> { let p = paths.meta.join("config.json"); if p.exists() { Ok(serde_json::from_str(&fs::read_to_string(&p)?)?) } else { Ok(Config::default()) } }
pub fn write_config(paths: &RepoPaths, cfg: &Config) -> Result<()> { ensure_meta(paths)?; fs::write(paths.meta.join("config.json"), serde_json::to_vec_pretty(cfg)?)?; Ok(()) }

pub fn read_origins(paths: &RepoPaths) -> Result<Vec<Origin>> { let p = paths.meta.join("origins.json"); if p.exists() { Ok(serde_json::from_str(&fs::read_to_string(&p)?)?) } else { Ok(vec![]) } }
pub fn write_origins(paths: &RepoPaths, list: &[Origin]) -> Result<()> { ensure_meta(paths)?; fs::write(paths.meta.join("origins.json"), serde_json::to_vec_pretty(list)?)?; Ok(()) }

pub fn read_credentials(paths: &RepoPaths) -> Result<Vec<Credential>> { let p = paths.meta.join("credentials.json"); if p.exists() { Ok(serde_json::from_str(&fs::read_to_string(&p)?)?) } else { Ok(vec![]) } }
pub fn write_credentials(paths: &RepoPaths, list: &[Credential]) -> Result<()> { ensure_meta(paths)?; fs::write(paths.meta.join("credentials.json"), serde_json::to_vec_pretty(list)?)?; Ok(()) }

pub fn read_proposals(paths: &RepoPaths) -> Result<Vec<Proposal>> { let p = paths.meta.join("proposals.json"); if p.exists() { Ok(serde_json::from_str(&fs::read_to_string(&p)?)?) } else { Ok(vec![]) } }
pub fn write_proposals(paths: &RepoPaths, list: &[Proposal]) -> Result<()> { ensure_meta(paths)?; fs::write(paths.meta.join("proposals.json"), serde_json::to_vec_pretty(list)?)?; Ok(()) }

pub fn read_stacks(paths: &RepoPaths) -> Result<Vec<Stack>> { let p = paths.meta.join("stacks.json"); if p.exists() { Ok(serde_json::from_str(&fs::read_to_string(&p)?)?) } else { Ok(vec![]) } }
pub fn write_stacks(paths: &RepoPaths, list: &[Stack]) -> Result<()> { ensure_meta(paths)?; fs::write(paths.meta.join("stacks.json"), serde_json::to_vec_pretty(list)?)?; Ok(()) }

pub fn read_pipeline_runs(paths: &RepoPaths) -> Result<Vec<PipelineRun>> { let p = paths.meta.join("pipeline_runs.json"); if p.exists() { Ok(serde_json::from_str(&fs::read_to_string(&p)?)?) } else { Ok(vec![]) } }
pub fn write_pipeline_runs(paths: &RepoPaths, list: &[PipelineRun]) -> Result<()> { ensure_meta(paths)?; fs::write(paths.meta.join("pipeline_runs.json"), serde_json::to_vec_pretty(list)?)?; Ok(()) }

pub fn read_intents_changes(paths: &RepoPaths) -> Result<Vec<IntentOrChangeRecord>> { let p = paths.meta.join("intents_changes.json"); if p.exists() { Ok(serde_json::from_str(&fs::read_to_string(&p)?)?) } else { Ok(vec![]) } }
pub fn write_intents_changes(paths: &RepoPaths, list: &[IntentOrChangeRecord]) -> Result<()> { ensure_meta(paths)?; fs::write(paths.meta.join("intents_changes.json"), serde_json::to_vec_pretty(list)?)?; Ok(()) }

pub fn set_active_origin(paths: &RepoPaths, id: &str) -> Result<Config> { let mut cfg = read_config(paths)?; cfg.active_origin = Some(id.to_string()); write_config(paths, &cfg)?; Ok(cfg) }
