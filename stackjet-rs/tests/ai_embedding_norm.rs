use assert_cmd::Command; use serde_json::Value; use std::fs;

fn run_json(cwd: &std::path::Path, args: &[&str]) -> Value { let mut c = Command::cargo_bin("stackjet").unwrap(); let out = c.current_dir(cwd).args(args).assert().success().get_output().stdout.clone(); serde_json::from_slice(&out).unwrap() }

#[test]
fn embeddings_are_normalized() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path();
    Command::cargo_bin("stackjet").unwrap().current_dir(root).arg("init").assert().success();
    fs::write(root.join("a.ts"), "export function aaa(){}\n").unwrap();
    let _ = run_json(root, &["--json","ai","index"]); // ensure index
    let emb = run_json(root, &["--json","ai","embeddings","--dim","16"]);
    assert!(emb["ok"].as_bool().unwrap());
    // load file from generated embeddings file
    let path = root.join(".stackjet/ai/embeddings.json");
    let data = std::fs::read_to_string(path).unwrap();
    let parsed: serde_json::Value = serde_json::from_str(&data).unwrap();
    let items = parsed["items"].as_array().unwrap();
    assert!(!items.is_empty());
    // take first vector, compute norm
    let vec = items[0]["vector"].as_array().unwrap();
    let mut norm = 0f64; for v in vec { norm += v.as_f64().unwrap().powi(2); }
    norm = norm.sqrt();
    assert!((norm - 1.0).abs() < 1e-3, "vector not normalized: {}", norm);
}
