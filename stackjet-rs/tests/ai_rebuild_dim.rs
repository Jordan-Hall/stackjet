use assert_cmd::Command; use serde_json::Value; use std::fs;

fn run_json(cwd: &std::path::Path, args: &[&str]) -> Value {
    let mut c = Command::cargo_bin("stackjet").unwrap();
    let out = c.current_dir(cwd).args(args).assert().success().get_output().stdout.clone();
    serde_json::from_slice(&out).unwrap()
}

#[test]
fn rebuild_with_custom_dim() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path();
    Command::cargo_bin("stackjet").unwrap().current_dir(root).arg("init").assert().success();
    fs::write(root.join("a.rs"), "pub fn alpha(){}\n").unwrap();
    let v = run_json(root, &["--json","ai","rebuild","--dim","48"]);
    assert_eq!(v["dim"].as_u64().unwrap(), 48);
    // check embeddings.json persisted with dim=48
    let emb_path = root.join(".stackjet/ai/embeddings.json");
    let data = std::fs::read_to_string(emb_path).unwrap();
    let emb: serde_json::Value = serde_json::from_str(&data).unwrap();
    assert_eq!(emb["dim"].as_u64().unwrap(), 48);
}
