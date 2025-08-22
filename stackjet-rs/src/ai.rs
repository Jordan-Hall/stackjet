use serde::{Serialize, Deserialize};
use sha2::{Sha256, Digest};
use std::{path::{Path, PathBuf}, fs};
use anyhow::Result;

// ---------------- Index Types ----------------
#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct FileSymbol { pub name: String, pub kind: String, pub line: usize }
#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct FileIndex { pub path: String, pub language: String, pub size: u64, pub symbols: Vec<FileSymbol> }
#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct RepoIndex { pub version: u32, pub files: Vec<FileIndex>, pub built_at: i64 }

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct EmbeddingRecord { pub id: String, pub kind: String, pub text: String, pub vector: Vec<f32> }
#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct EmbeddingIndex { pub version: u32, pub dim: usize, pub built_at: i64, pub items: Vec<EmbeddingRecord> }

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct GraphNode { pub id: String, pub kind: String, pub file: Option<String>, pub name: Option<String>, pub language: Option<String>, pub size: Option<u64> }
#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct GraphEdge { pub from: String, pub to: String, pub kind: String }
#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct CodeGraph { pub version: u32, pub built_at: i64, pub nodes: Vec<GraphNode>, pub edges: Vec<GraphEdge> }

const IGNORE_DIRS: &[&str] = &[".stackjet", ".git", "node_modules", "target", "dist", "build", ".next", "coverage", "out"];

fn is_hidden(path: &str) -> bool { path.split('/').any(|p| p.starts_with('.') && p.len()>1 && p!=".stackjet") }

fn guess_language(path: &str) -> &str { match Path::new(path).extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase().as_str() { "ts"|"tsx" => "typescript", "js"|"jsx" => "javascript", "json" => "json", "md" => "markdown", "py" => "python", "go" => "go", "rs" => "rust", _ => "text" } }

fn walk_files(root: &Path, out: &mut Vec<PathBuf>) -> Result<()> { for entry in fs::read_dir(root)? { let entry = entry?; let file_type = entry.file_type()?; let path = entry.path(); let name = entry.file_name().to_string_lossy().to_string(); if file_type.is_dir() { if IGNORE_DIRS.contains(&name.as_str()) { continue; } walk_files(&path, out)?; } else if file_type.is_file() { out.push(path); } } Ok(()) }

fn parse_symbols(language: &str, _path: &str, source: &str) -> Vec<FileSymbol> {
    let mut out = Vec::new();
    let lines: Vec<&str> = source.split('\n').collect();
    // Precompile regexes per invocation (could be optimized further with lazy_static)
    let re_fn = regex::Regex::new(r"function\s+([A-Za-z0-9_]+)").unwrap();
    let re_class = regex::Regex::new(r"class\s+([A-Za-z0-9_]+)").unwrap();
    let re_export = regex::Regex::new(r"export\s+(?:const|function|class|type|interface|enum)\s+([A-Za-z0-9_]+)").unwrap();
    let re_py_fn = regex::Regex::new(r"^\s*def\s+([A-Za-z0-9_]+)").unwrap();
    let re_py_class = regex::Regex::new(r"^\s*class\s+([A-Za-z0-9_]+)").unwrap();
    let re_go_fn = regex::Regex::new(r"^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z0-9_]+)").unwrap();
    let re_go_type = regex::Regex::new(r"^\s*type\s+([A-Za-z0-9_]+)\s+struct").unwrap();
    let re_rust_fn = regex::Regex::new(r"^\s*(?:pub\s+)?fn\s+([A-Za-z0-9_]+)").unwrap();
    let re_rust_struct = regex::Regex::new(r"^\s*(?:pub\s+)?struct\s+([A-Za-z0-9_]+)").unwrap();
    let re_rust_enum = regex::Regex::new(r"^\s*(?:pub\s+)?enum\s+([A-Za-z0-9_]+)").unwrap();
    for (i, line) in lines.iter().enumerate() {
        let line_no = i+1;
        if language=="typescript" || language=="javascript" {
            if let Some(cap) = re_fn.captures(line) { out.push(FileSymbol{ name: cap[1].to_string(), kind:"function".into(), line: line_no }); }
            if let Some(cap) = re_class.captures(line) { out.push(FileSymbol{ name: cap[1].to_string(), kind:"class".into(), line: line_no }); }
            if let Some(cap) = re_export.captures(line) { out.push(FileSymbol{ name: cap[1].to_string(), kind:"export".into(), line: line_no }); }
        } else if language=="python" {
            if let Some(cap) = re_py_fn.captures(line) { out.push(FileSymbol{ name: cap[1].to_string(), kind:"function".into(), line: line_no }); }
            if let Some(cap) = re_py_class.captures(line) { out.push(FileSymbol{ name: cap[1].to_string(), kind:"class".into(), line: line_no }); }
        } else if language=="go" {
            if let Some(cap) = re_go_fn.captures(line) { out.push(FileSymbol{ name: cap[1].to_string(), kind:"function".into(), line: line_no }); }
            if let Some(cap) = re_go_type.captures(line) { out.push(FileSymbol{ name: cap[1].to_string(), kind:"type".into(), line: line_no }); }
        } else if language=="rust" {
            if let Some(cap) = re_rust_fn.captures(line) { out.push(FileSymbol{ name: cap[1].to_string(), kind:"function".into(), line: line_no }); }
            if let Some(cap) = re_rust_struct.captures(line) { out.push(FileSymbol{ name: cap[1].to_string(), kind:"struct".into(), line: line_no }); }
            if let Some(cap) = re_rust_enum.captures(line) { out.push(FileSymbol{ name: cap[1].to_string(), kind:"enum".into(), line: line_no }); }
        } else {
            if let Some(cap) = re_fn.captures(line) { out.push(FileSymbol{ name: cap[1].to_string(), kind:"function".into(), line: line_no }); }
            if let Some(cap) = re_class.captures(line) { out.push(FileSymbol{ name: cap[1].to_string(), kind:"class".into(), line: line_no }); }
        }
    }
    out
}

pub fn build_index(root: &Path) -> Result<RepoIndex> {
    let mut files_vec = Vec::new();
    let mut file_paths = Vec::new();
    walk_files(root, &mut file_paths)?;
    for path in file_paths { let rel = path.strip_prefix(root).unwrap().to_string_lossy().replace('\\', "/"); if is_hidden(&rel) { continue; } let language = guess_language(&rel).to_string(); let meta = fs::metadata(&path)?; let size = meta.len(); if size > 1_048_576 { continue; } let source = fs::read_to_string(&path).unwrap_or_default(); let symbols = parse_symbols(&language, &rel, &source); files_vec.push(FileIndex{ path: rel, language, size, symbols }); }
    Ok(RepoIndex{ version:1, files: files_vec, built_at: chrono::Utc::now().timestamp() })
}

fn hash_to_vector(text: &str, dim: usize) -> Vec<f32> {
    let mut h = Sha256::new(); h.update(text.as_bytes()); let digest = h.finalize();
    let mut out = Vec::with_capacity(dim);
    for i in 0..dim { out.push(digest[i % digest.len()] as f32 / 255.0); }
    // Normalize to unit length
    let mut norm = 0f32; for v in &out { norm += v*v; } norm = norm.sqrt(); if norm > 0.0 { for v in &mut out { *v /= norm; } }
    out
}

pub fn build_embeddings(idx: &RepoIndex, dim: usize) -> EmbeddingIndex {
    let mut items = Vec::new();
    for f in &idx.files {
        items.push(EmbeddingRecord{ id: format!("file:{}", f.path), kind: "file".into(), text: f.path.clone(), vector: hash_to_vector(&f.path, dim) });
        for s in &f.symbols {
            let text = format!("{} in {}", s.name, f.path);
            items.push(EmbeddingRecord{ id: format!("sym:{}:{}:{}", f.path, s.name, s.line), kind:"symbol".into(), text, vector: hash_to_vector(&format!("{}:{}", f.path, s.name), dim) });
        }
    }
    EmbeddingIndex{ version:1, dim, built_at: idx.built_at, items }
}

// ---------------- ANN Abstraction (prototype) ----------------
pub trait EmbeddingSearcher {
    fn top_k(&self, query: &str, k: usize) -> Vec<EmbeddingRecord>;
}

pub struct LinearSearcher<'a> { pub emb: &'a EmbeddingIndex }
impl<'a> EmbeddingSearcher for LinearSearcher<'a> {
    fn top_k(&self, query: &str, k: usize) -> Vec<EmbeddingRecord> {
        let qv = hash_to_vector(query, self.emb.dim); // already normalized
        let mut scored: Vec<_> = self.emb.items.iter().map(|r| {
            let mut dot = 0f32; for i in 0..qv.len() { dot += qv[i]*r.vector[i]; }
            (r, dot)
        }).collect();
        scored.sort_by(|a,b| b.1.partial_cmp(&a.1).unwrap());
        scored.into_iter().take(k).map(|x| x.0.clone()).collect()
    }
}

// Backwards-compatible helper
pub fn top_k(query: &str, emb: &EmbeddingIndex, k: usize) -> Vec<EmbeddingRecord> {
    LinearSearcher { emb }.top_k(query, k)
}

// -------- Bucket ANN Prototype --------
#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct BucketAnnIndex { pub version: u32, pub dim: usize, pub buckets: usize, pub built_at: i64, pub assignments: Vec<usize> }

pub fn build_bucket_index(emb: &EmbeddingIndex, buckets: usize) -> BucketAnnIndex {
    // Deterministic hash-based bucket assignment using first component(s)
    let mut assignments = Vec::with_capacity(emb.items.len());
    for rec in &emb.items {
        // simple: derive bucket from first vector element scaled
        let first = rec.vector.get(0).cloned().unwrap_or(0.0); // in [0,1]
        let b = ((first * buckets as f32).floor() as usize).min(buckets-1);
        assignments.push(b);
    }
    BucketAnnIndex { version: 1, dim: emb.dim, buckets, built_at: emb.built_at, assignments }
}

pub fn ann_bucket_top_k(query: &str, emb: &EmbeddingIndex, ann: &BucketAnnIndex, k: usize) -> (Vec<EmbeddingRecord>, usize) {
    let qv = hash_to_vector(query, emb.dim);
    let qb = ((qv[0] * ann.buckets as f32).floor() as usize).min(ann.buckets-1);
    // Expand search to neighboring buckets until we have at least k candidates or exhaust buckets.
    let mut visited = std::collections::HashSet::new();
    let mut radius = 0usize;
    let mut candidate_indices: Vec<usize> = Vec::new();
    while candidate_indices.len() < k && visited.len() < ann.buckets {
        let candidates_round: Vec<usize> = (0..=radius).flat_map(|r| {
            if r==0 { vec![qb] } else { vec![qb.saturating_sub(r), (qb + r).min(ann.buckets-1)] }
        }).filter(|b| visited.insert(*b)).flat_map(|b| ann.assignments.iter().enumerate().filter_map(move |(i,ab)| if *ab==b { Some(i) } else { None })).collect();
        candidate_indices.extend(candidates_round);
        radius += 1;
        if radius > ann.buckets { break; }
    }
    if candidate_indices.is_empty() { candidate_indices.extend(0..emb.items.len()); }
    let candidate_count = candidate_indices.len();
    let mut scored: Vec<_> = candidate_indices.into_iter().map(|i| {
        let r = &emb.items[i];
        let mut dot=0f32; for j in 0..qv.len() { dot += qv[j]*r.vector[j]; } (r,dot)
    }).collect();
    scored.sort_by(|a,b| b.1.partial_cmp(&a.1).unwrap());
    let hits = scored.into_iter().take(k).map(|x| x.0.clone()).collect();
    (hits, candidate_count)
}

pub fn build_graph(idx: &RepoIndex) -> CodeGraph { let mut nodes=Vec::new(); let mut edges=Vec::new(); for f in &idx.files { let fid = format!("file:{}", f.path); nodes.push(GraphNode{ id: fid.clone(), kind:"file".into(), file: Some(f.path.clone()), name: None, language: Some(f.language.clone()), size: Some(f.size) }); for s in &f.symbols { let sid = format!("sym:{}:{}:{}", f.path, s.name, s.line); nodes.push(GraphNode{ id: sid.clone(), kind:"symbol".into(), file: Some(f.path.clone()), name: Some(s.name.clone()), language: None, size: None }); edges.push(GraphEdge{ from: fid.clone(), to: sid, kind:"contains".into() }); } }
    CodeGraph{ version:1, built_at: idx.built_at, nodes, edges }
}

pub fn save_json<T: Serialize>(root: &Path, name: &str, v: &T) -> Result<()> { let ai_dir = root.join(".stackjet/ai"); std::fs::create_dir_all(&ai_dir)?; let path = ai_dir.join(name); std::fs::write(path, serde_json::to_vec_pretty(v)?)?; Ok(()) }
pub fn load_json<T: for<'de> Deserialize<'de>>(root: &Path, name: &str) -> Result<T> { let path = root.join(".stackjet/ai").join(name); let data = std::fs::read_to_string(path)?; Ok(serde_json::from_str(&data)?) }

#[derive(Serialize, Deserialize, Debug)]
pub struct AskResult { pub answer: String, pub context: Vec<(String,String)>, pub dim: usize }

pub fn ask(root: &Path, question: &str, k: usize) -> Result<AskResult> {
    // Try to reuse existing index & embeddings; fall back to building
    let idx = match load_json::<RepoIndex>(root, "index.json") { Ok(i)=>i, Err(_)=> build_index(root)? };
    // Attempt to load embeddings; if missing build default dimension 32
    let emb = match load_json::<EmbeddingIndex>(root, "embeddings.json") { Ok(e)=>e, Err(_)=> {
        let e = build_embeddings(&idx, 32); let _ = save_json(root, "embeddings.json", &e); e }
    };
    let hits = top_k(question, &emb, k);
    let context: Vec<(String,String)> = hits.iter().map(|h| (h.id.clone(), h.text.clone())).collect();
    let answer = format!("Q: {}\nRelevant ({}):\n{}", question, context.len(), context.iter().map(|(_,t)| format!("- {}", t)).collect::<Vec<_>>().join("\n"));
    Ok(AskResult{ answer, context, dim: emb.dim })
}

// Compute cosine-like similarity scores (dot product of normalized vectors) for already retrieved hits.
// Returns scores parallel to hits slice.
pub fn score_hits(query: &str, emb: &EmbeddingIndex, hits: &[EmbeddingRecord]) -> Vec<f32> {
    let qv = hash_to_vector(query, emb.dim); // normalized
    hits.iter().map(|r| {
        let mut dot = 0f32; for i in 0..qv.len() { dot += qv[i]*r.vector[i]; } dot
    }).collect()
}
