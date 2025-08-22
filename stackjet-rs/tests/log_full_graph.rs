use assert_cmd::Command; use tempfile::tempdir; use std::fs; use serde_json::Value;

fn run(root: &std::path::Path, args: &[&str]) -> Value { let assert = Command::cargo_bin("stackjet").unwrap().current_dir(root).args(["--json"]).args(args).assert().success(); serde_json::from_slice(&assert.get_output().stdout).unwrap() }

#[test]
fn log_full_graph_includes_all_parents() {
    let tmp = tempdir().unwrap(); let root = tmp.path();
    run(root, &["init"]);
    fs::write(root.join("a.txt"), "one\n").unwrap();
    let _c1 = run(root, &["commit","--message","c1"]);
    run(root, &["branch","create","feat"]);
    run(root, &["branch","switch","feat"]);
    fs::write(root.join("a.txt"), "one feat change\n").unwrap();
    let cf = run(root, &["commit","--message","feat"]);
    run(root, &["branch","switch","master"]);
    fs::write(root.join("b.txt"), "main side change\n").unwrap();
    let cm = run(root, &["commit","--message","main2"]);
    // merge feat into main producing merge commit (non fast-forward)
    let merge = run(root, &["merge","feat"]);
    if merge.get("merge_commit").is_none() { panic!("expected merge commit: {:?}", merge); }
    let log_linear = run(root, &["log","--limit","10"]);
    let log_graph = run(root, &["log","--limit","10","--full-graph"]);
    let linear_ids: Vec<String> = log_linear["log"].as_array().unwrap().iter().filter_map(|v| v.get("id").and_then(|i| i.as_str()).map(|s| s.to_string())).collect();
    let graph_ids: Vec<String> = log_graph["log"].as_array().unwrap().iter().filter_map(|v| v.get("id").and_then(|i| i.as_str()).map(|s| s.to_string())).collect();
    assert!(graph_ids.len() >= linear_ids.len());
    // Ensure both branch tip commits appear (cf and cm or their ids). The merge commit parents are cf.id and cm.id.
    let cf_id = cf["id"].as_str().unwrap();
    let cm_id = cm["id"].as_str().unwrap();
    assert!(graph_ids.iter().any(|x| x==cf_id));
    assert!(graph_ids.iter().any(|x| x==cm_id));
}
