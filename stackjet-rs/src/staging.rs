use anyhow::Result; use serde::{Serialize, Deserialize}; use std::path::PathBuf;
use crate::store::RepoPaths;

#[derive(Serialize, Deserialize, Default)]
struct Stage { files: Vec<String> }

fn stage_file(paths: &RepoPaths) -> PathBuf { paths.meta.join("stage.json") }

pub fn read_stage(paths: &RepoPaths) -> Result<Vec<String>> { let p = stage_file(paths); if p.exists(){ Ok(serde_json::from_str(&std::fs::read_to_string(p)?)?) } else { Ok(vec![]) } }

pub fn write_stage(paths: &RepoPaths, files: &[String]) -> Result<()> { std::fs::create_dir_all(&paths.meta)?; std::fs::write(stage_file(paths), serde_json::to_vec_pretty(&files)?)?; Ok(()) }

pub fn add(paths: &RepoPaths, file: &str) -> Result<()> {
	let mut s = read_stage(paths)?;
	let target = paths.root.join(file);
	if target.is_dir() {
		// recurse and normalize to forward slashes for consistency across platforms
		for entry in walkdir::WalkDir::new(&target) {
			let entry = entry?; if entry.file_type().is_file() {
				let rel_os = entry.path().strip_prefix(&paths.root).unwrap().to_string_lossy().to_string();
				let rel = rel_os.replace('\\', "/");
				if !s.contains(&rel) { s.push(rel); }
			}
		}
	} else {
		let norm = file.replace('\\', "/");
		if !s.contains(&norm) { s.push(norm); }
	}
	s.sort();
	write_stage(paths, &s)
}
pub fn remove(paths: &RepoPaths, file: &str) -> Result<()> { let mut s = read_stage(paths)?; s.retain(|f| f!=file); write_stage(paths, &s) }
pub fn clear(paths: &RepoPaths) -> Result<()> { write_stage(paths, &[]) }
