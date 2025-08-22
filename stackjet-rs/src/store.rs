use std::{path::{Path, PathBuf}, fs};
use anyhow::Result;
use sha2::{Sha256, Digest};
use serde::{Serialize, Deserialize};
use crate::types::{StoredObject, ObjectId, TreeEntry, Refs, Remotes};
use flate2::{write::DeflateEncoder, Compression};
use std::io::Write;
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;

pub struct RepoPaths { pub root: PathBuf, pub objects: PathBuf, pub meta: PathBuf }

pub fn repo_paths(root: impl AsRef<Path>) -> RepoPaths {
    let r = root.as_ref();
    RepoPaths { root: r.to_path_buf(), objects: r.join(".stackjet/objects"), meta: r.join(".stackjet/meta") }
}

fn ensure_dir(p: &Path) -> Result<()> { fs::create_dir_all(p)?; Ok(()) }

fn sha256_hex(data: &[u8]) -> String { let mut h = Sha256::new(); h.update(data); format!("{:x}", h.finalize()) }

#[derive(Serialize, Deserialize, Clone)]
pub struct BlobObject { pub id: ObjectId, pub encoding: String, pub size: u64, pub content: String }

pub fn write_blob(paths: &RepoPaths, data: &[u8]) -> Result<BlobObject> {
    let (encoding, content) = if std::str::from_utf8(data).is_ok() { // treat as utf8
        if data.len() >= 256 { // attempt compression
            let mut enc = DeflateEncoder::new(Vec::new(), Compression::default());
            enc.write_all(data)?; let compressed = enc.finish()?;
        if compressed.len() + 8 < data.len() { ("utf8c".into(), B64.encode(&compressed)) } else { ("utf8".into(), String::from_utf8(data.to_vec()).unwrap()) }
        } else { ("utf8".into(), String::from_utf8(data.to_vec()).unwrap()) }
    } else { ("base64".into(), B64.encode(data)) };
    let size = data.len() as u64;
    let id = format!("oj_{}", sha256_hex(format!("blob:{}:{}:{}", encoding, size, sha256_hex(content.as_bytes())).as_bytes()));
    let blob = BlobObject { id: id.clone(), encoding, size, content };
    write_object(paths, "blob", &blob, &serde_json::to_vec(&blob)? )?;
    Ok(blob)
}

fn object_path(paths: &RepoPaths, id: &str) -> PathBuf { paths.objects.join(&id[0..6]).join(format!("{}.json", id)) }

pub fn write_object<T: Serialize + Clone>(paths: &RepoPaths, typ: &str, payload: &T, json: &[u8]) -> Result<StoredObject<T>> {
    ensure_dir(&paths.objects)?;
    let id = if let Some(id_field) = json_id(json) { id_field } else { format!("oj_{}", sha256_hex([typ.as_bytes(), json].concat().as_slice())) };
    let p = object_path(paths, &id);
    if let Some(dir) = p.parent() { ensure_dir(dir)?; }
    let obj = StoredObject { id: id.clone(), r#type: typ.into(), size: json.len(), payload: payload.clone() };
    fs::write(p, serde_json::to_vec(&obj)?)?;
    Ok(obj)
}

fn json_id(data: &[u8]) -> Option<String> { // naive: look for "id":
    let s = std::str::from_utf8(data).ok()?;
    let idx = s.find("\"id\"")?; let slice = &s[idx..]; let colon = slice.find(':')?; let rest = &slice[colon+1..];
    let start = rest.find('"')?+1; let end_rel = rest[start..].find('"')?; Some(rest[start..start+end_rel].to_string())
}

pub fn read_object(paths: &RepoPaths, id: &str) -> Result<serde_json::Value> {
    let raw = fs::read_to_string(object_path(paths, id))?; Ok(serde_json::from_str(&raw)?)
}

// Generic typed reader for objects previously written via write_object.
fn read_typed<T: for<'de> Deserialize<'de>>(paths: &RepoPaths, id: &str) -> Result<StoredObject<T>> {
    let raw = fs::read_to_string(object_path(paths, id))?;
    Ok(serde_json::from_str(&raw)?)
}

#[derive(Serialize, Deserialize, Clone)]
pub struct TreeObject { pub id: ObjectId, pub r#type: String, pub entries: Vec<TreeEntry> }

#[derive(Serialize, Deserialize, Clone)]
pub struct CommitObject { pub id: ObjectId, pub r#type: String, pub parents: Vec<ObjectId>, pub tree: ObjectId, pub message: Option<String>, pub author: String, pub timestamp: i64 }

pub fn write_tree(paths: &RepoPaths, mut entries: Vec<TreeEntry>) -> Result<TreeObject> {
    entries.sort_by(|a,b| a.name.cmp(&b.name));
    let id = format!("oj_{}", sha256_hex(format!("tree:{}", serde_json::to_string(&entries)?).as_bytes()));
    let tree = TreeObject { id: id.clone(), r#type:"tree".into(), entries };
    write_object(paths, "tree", &tree, &serde_json::to_vec(&tree)?)?; Ok(tree)
}

pub fn read_tree(paths: &RepoPaths, id: &str) -> Result<TreeObject> {
    Ok(read_typed::<TreeObject>(paths, id)?.payload)
}

pub fn write_commit(paths: &RepoPaths, parents: Vec<ObjectId>, tree: ObjectId, message: Option<String>, author: &str) -> Result<CommitObject> {
    let ts = chrono::Utc::now().timestamp();
    let id = format!("oj_{}", sha256_hex(format!("commit:{}:{}:{}", tree, parents.join("+"), ts).as_bytes()));
    let c = CommitObject { id: id.clone(), r#type:"commit".into(), parents, tree, message, author: author.to_string(), timestamp: ts };
    write_object(paths, "commit", &c, &serde_json::to_vec(&c)?)?; Ok(c)
}

pub fn read_refs(paths: &RepoPaths) -> Result<Refs> { let p = paths.meta.join("refs.json"); Ok(if p.exists(){ serde_json::from_str(&fs::read_to_string(p.clone())?)? } else { Refs::default() }) }
pub fn write_refs(paths: &RepoPaths, refs: &Refs) -> Result<()> { ensure_dir(&paths.meta)?; fs::write(paths.meta.join("refs.json"), serde_json::to_vec_pretty(refs)?)?; Ok(()) }

pub fn read_remotes(paths: &RepoPaths) -> Result<Remotes> { let p = paths.meta.join("remotes.json"); Ok(if p.exists(){ serde_json::from_str(&fs::read_to_string(p.clone())?)? } else { Remotes{ remotes: vec![] } }) }
pub fn write_remotes(paths: &RepoPaths, r: &Remotes) -> Result<()> { ensure_dir(&paths.meta)?; fs::write(paths.meta.join("remotes.json"), serde_json::to_vec_pretty(r)?)?; Ok(()) }

// Submodule metadata (lightweight pointer entries similar to git submodules but simplified)
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct SubmoduleConfig { pub modules: Vec<SubmoduleEntry> }

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct SubmoduleEntry { pub path: String, pub url: String, #[serde(skip_serializing_if="Option::is_none")] pub commit: Option<String> }

pub fn read_submodules(paths: &RepoPaths) -> Result<SubmoduleConfig> {
    let p = paths.meta.join("submodules.json");
    if p.exists() { Ok(serde_json::from_str(&fs::read_to_string(&p)?)?) } else { Ok(SubmoduleConfig::default()) }
}

pub fn write_submodules(paths: &RepoPaths, cfg: &SubmoduleConfig) -> Result<()> {
    ensure_dir(&paths.meta)?; fs::write(paths.meta.join("submodules.json"), serde_json::to_vec_pretty(cfg)?)?; Ok(())
}

pub fn snapshot_working(paths: &RepoPaths) -> Result<TreeObject> {
    // Load ignore file patterns
    let ignore_file = paths.root.join(".stackjetignore");
    let mut builder = globset::GlobSetBuilder::new();
    if ignore_file.exists() {
        let txt = fs::read_to_string(&ignore_file)?;
        for line in txt.lines() { let l = line.trim(); if l.is_empty() || l.starts_with('#') { continue; } if let Ok(g)=globset::Glob::new(l) { builder.add(g); } }
    }
    // Always ignore .stackjet directory
    builder.add(globset::Glob::new(".stackjet/**").unwrap());
    let matcher = builder.build()?;
    fn is_ignored(matcher: &globset::GlobSet, rel: &str) -> bool { if rel.is_empty() { return false; } matcher.is_match(rel) }
    fn walk(paths: &RepoPaths, matcher: &globset::GlobSet, dir: &Path, rel: &str, out: &mut Vec<TreeEntry>) -> Result<()> {
        for entry in fs::read_dir(dir)? {
            let entry = entry?; let file_type = entry.file_type()?; let name = entry.file_name().to_string_lossy().to_string();
            let full_rel = if rel.is_empty() { name.clone() } else { format!("{}/{}", rel, name) };
            if is_ignored(matcher, &full_rel) { continue; }
            if file_type.is_dir() {
                let mut child_entries: Vec<TreeEntry> = Vec::new();
                walk(paths, matcher, &entry.path(), &full_rel, &mut child_entries)?;
                if !child_entries.is_empty() { let child_tree = write_tree(paths, child_entries)?; out.push(TreeEntry { name, r#type: "tree".into(), id: child_tree.id }); }
            } else if file_type.is_file() {
                let data = fs::read(entry.path())?; let blob = write_blob(paths, &data)?; out.push(TreeEntry { name, r#type: "blob".into(), id: blob.id });
            }
        }
        Ok(())
    }
    let mut root_entries: Vec<TreeEntry> = Vec::new();
    walk(paths, &matcher, &paths.root, "", &mut root_entries)?;
    write_tree(paths, root_entries)
}

#[cfg(feature = "parallel")]
pub fn snapshot_working_parallel(paths: &RepoPaths) -> Result<TreeObject> {
    use rayon::prelude::*;
    // Build ignore matcher identical to sequential implementation
    let ignore_file = paths.root.join(".stackjetignore");
    let mut builder = globset::GlobSetBuilder::new();
    if ignore_file.exists() {
        if let Ok(txt) = fs::read_to_string(&ignore_file) {
            for line in txt.lines() { let l = line.trim(); if l.is_empty() || l.starts_with('#') { continue; } if let Ok(g)=globset::Glob::new(l) { builder.add(g); } }
        }
    }
    builder.add(globset::Glob::new(".stackjet/**").unwrap());
    let matcher = builder.build()?;
    fn is_ignored(m: &globset::GlobSet, rel: &str) -> bool { if rel.is_empty() { return false; } m.is_match(rel) }
    // Collect file paths (sequential directory walk to produce deterministic ordering of discovered files)
    let mut files: Vec<String> = Vec::new();
    fn walk(dir: &Path, rel: &str, matcher: &globset::GlobSet, out: &mut Vec<String>) -> Result<()> {
        let mut entries: Vec<std::fs::DirEntry> = fs::read_dir(dir)?.filter_map(|e| e.ok()).collect();
        // Deterministic ordering
        entries.sort_by(|a,b| a.file_name().cmp(&b.file_name()));
        for entry in entries { let name = entry.file_name().to_string_lossy().to_string(); let full_rel = if rel.is_empty() { name.clone() } else { format!("{}/{}", rel, name) }; if is_ignored(matcher, &full_rel) { continue; } let ft = entry.file_type()?; if ft.is_dir() { walk(&entry.path(), &full_rel, matcher, out)?; } else if ft.is_file() { out.push(full_rel); } }
        Ok(())
    }
    walk(&paths.root, "", &matcher, &mut files)?;
    // Parallel blob writes
    #[derive(Clone)] struct FileBlob { rel: String, blob: String }
    let file_blobs: Vec<FileBlob> = files.par_iter().map(|rel| {
        let data = fs::read(paths.root.join(rel)).unwrap_or_default();
        let blob = write_blob(paths, &data).expect("write blob");
        FileBlob { rel: rel.clone(), blob: blob.id }
    }).collect();
    // Build hierarchical Node identical to sequential snapshot to ensure identical tree IDs
    use std::collections::BTreeMap; use crate::types::TreeEntry;
    #[derive(Default)] struct Node { files: Vec<(String,String)>, dirs: BTreeMap<String, Node> }
    impl Node { fn insert(&mut self, parts: &[&str], blob_id: String) { if parts.is_empty() { return; } if parts.len()==1 { self.files.push((parts[0].to_string(), blob_id)); } else { let head = parts[0]; let child = self.dirs.entry(head.to_string()).or_insert_with(Node::default); child.insert(&parts[1..], blob_id); } } }
    fn write_node(paths: &RepoPaths, node: &Node) -> Result<TreeObject> {
        let mut entries: Vec<TreeEntry> = Vec::new();
        // Directories first (BTreeMap iteration is sorted)
        for (name, child) in &node.dirs { let child_tree = write_node(paths, child)?; entries.push(TreeEntry { name: name.clone(), r#type: "tree".into(), id: child_tree.id }); }
        let mut file_entries: Vec<TreeEntry> = node.files.iter().map(|(n,id)| TreeEntry { name: n.clone(), r#type: "blob".into(), id: id.clone() }).collect();
        file_entries.sort_by(|a,b| a.name.cmp(&b.name));
        entries.extend(file_entries);
        write_tree(paths, entries)
    }
    let mut root = Node::default();
    for fb in file_blobs { let parts: Vec<&str> = fb.rel.split('/').collect(); root.insert(&parts, fb.blob); }
    write_node(paths, &root)
}

#[cfg(not(feature = "parallel"))]
pub fn snapshot_working_parallel(paths: &RepoPaths) -> Result<TreeObject> { snapshot_working(paths) }

// Flatten a tree into path -> (type, id) map for diffing
pub fn flatten_tree(paths: &RepoPaths, tree: &TreeObject) -> Result<std::collections::HashMap<String, (String, String)>> {
    fn rec(paths: &RepoPaths, tree: &TreeObject, prefix: &str, out: &mut std::collections::HashMap<String,(String,String)>) -> Result<()> {
        for e in &tree.entries {
            let full = if prefix.is_empty() { e.name.clone() } else { format!("{}/{}", prefix, e.name) };
            if e.r#type == "tree" { let child = read_tree(paths, &e.id)?; rec(paths, &child, &full, out)?; } else { out.insert(full, (e.r#type.clone(), e.id.clone())); }
        }
        Ok(())
    }
    let mut map = std::collections::HashMap::new();
    rec(paths, tree, "", &mut map)?;
    Ok(map)
}

// List all object ids present in the repository (by reading filename stems under objects/*/*.json)
pub fn list_object_ids(paths: &RepoPaths) -> Result<Vec<String>> {
    let mut ids = Vec::new();
    if paths.objects.exists() {
        for entry in fs::read_dir(&paths.objects)? {
            let entry = entry?; if entry.file_type()?.is_dir() {
                for f in fs::read_dir(entry.path())? {
                    let f = f?; if f.file_type()?.is_file() {
                        if let Some(name) = f.path().file_stem().and_then(|s| s.to_str()) { ids.push(name.to_string()); }
                    }
                }
            }
        }
    }
    Ok(ids)
}

pub fn has_object(paths: &RepoPaths, id: &str) -> bool { object_path(paths, id).exists() }

pub fn copy_object(from: &RepoPaths, to: &RepoPaths, id: &str) -> Result<()> {
    let src = object_path(from, id); let dst = object_path(to, id);
    if dst.exists() { return Ok(()); }
    if let Some(parent) = dst.parent() { ensure_dir(parent)?; }
    fs::copy(src, dst)?; Ok(())
}
