use assert_cmd::Command; use tempfile::tempdir; use std::fs; use serde_json::Value;

fn run(root: &std::path::Path, args: &[&str]) -> Value { let assert = Command::cargo_bin("stackjet").unwrap().current_dir(root).args(["--json"]).args(args).assert().success(); serde_json::from_slice(&assert.get_output().stdout).unwrap() }

#[test]
fn commit_only_staged_file() {
    let tmp = tempdir().unwrap(); let root = tmp.path();
    run(root, &["init"]);
    fs::write(root.join("a.txt"), "one\n").unwrap();
    fs::write(root.join("b.txt"), "two\n").unwrap();
    // stage only a.txt
    run(root, &["stage","add","a.txt"]);
    let commit = run(root, &["commit","--message","partial"]);
    assert!(commit["partial"].as_bool().unwrap());
    // status should show b.txt as added (unstaged) and a.txt not in added list
    let status = run(root, &["status"]);
    let added = status["added"].as_array().unwrap().iter().map(|v| v.as_str().unwrap()).collect::<Vec<_>>();
    assert!(added.contains(&"b.txt"));
    assert!(!added.contains(&"a.txt"));
}
