use assert_cmd::Command; use tempfile::tempdir; use std::fs; use serde_json::Value;

fn run(root: &std::path::Path, args: &[&str]) -> Value { let assert = Command::cargo_bin("stackjet").unwrap().current_dir(root).args(["--json"]).args(args).assert().success(); serde_json::from_slice(&assert.get_output().stdout).unwrap() }

#[test]
fn status_added_modified_deleted() {
    let tmp = tempdir().unwrap(); let root = tmp.path();
    run(root, &["init"]);
    fs::write(root.join("a.txt"), "one\n").unwrap();
    fs::write(root.join("b.txt"), "two\n").unwrap();
    run(root, &["commit","--message","first"]);
    // modify a.txt, delete b.txt, add c.txt
    fs::write(root.join("a.txt"), "one-mod\n").unwrap();
    std::fs::remove_file(root.join("b.txt")).unwrap();
    fs::write(root.join("c.txt"), "three\n").unwrap();
    let status = run(root, &["status"]);
    let added = status["added"].as_array().unwrap().iter().map(|v| v.as_str().unwrap()).collect::<Vec<_>>();
    let modified = status["modified"].as_array().unwrap().iter().map(|v| v.as_str().unwrap()).collect::<Vec<_>>();
    let deleted = status["deleted"].as_array().unwrap().iter().map(|v| v.as_str().unwrap()).collect::<Vec<_>>();
    assert!(added.contains(&"c.txt"));
    assert!(modified.contains(&"a.txt"));
    assert!(deleted.contains(&"b.txt"));
}
