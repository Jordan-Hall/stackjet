use assert_cmd::Command; use tempfile::tempdir; use serde_json::Value; use std::fs;

fn run(root: &std::path::Path, args: &[&str]) -> Value { let assert = Command::cargo_bin("stackjet").unwrap().current_dir(root).args(["--json"]).args(args).assert().success(); serde_json::from_slice(&assert.get_output().stdout).unwrap() }

#[test]
fn ai_index_and_search() {
    let tmp = tempdir().unwrap(); let root = tmp.path();
    // sample files
    fs::write(root.join("alpha.ts"), "export function alpha(){}\nclass Foo {}\n").unwrap();
    fs::write(root.join("beta.py"), "def beta():\n    pass\nclass Bar:\n    pass\n").unwrap();

    let idx = run(root, &["ai","index"]); assert_eq!(idx.get("ok").unwrap(), true);
    let emb = run(root, &["ai","embeddings","--dim","16"]); assert_eq!(emb.get("ok").unwrap(), true);
    let search = run(root, &["ai","search","alpha","--k","3"]);
    let hits = search["hits"].as_array().unwrap();
    assert!(hits.iter().any(|h| h["id"].as_str().unwrap().contains("alpha")));
}
