use assert_cmd::Command; use tempfile::tempdir; use std::fs; use serde_json::Value;

fn run(root: &std::path::Path, args: &[&str]) -> Value { let assert = Command::cargo_bin("stackjet").unwrap().current_dir(root).args(["--json"]).args(args).assert().success(); serde_json::from_slice(&assert.get_output().stdout).unwrap() }

#[test]
fn ignore_patterns_exclude_files() {
    let tmp = tempdir().unwrap(); let root = tmp.path();
    run(root, &["init"]);
    fs::write(root.join("a.txt"), "one\n").unwrap();
    let _ = fs::create_dir_all(root.join("dir"));
    fs::write(root.join("dir/skip.log"), "secret\n").unwrap();
    fs::write(root.join("dir/keep.md"), "readme\n").unwrap();
    fs::write(root.join(".stackjetignore"), "*.log\n# comment\ndir/*.tmp\n").unwrap();
    let status = run(root, &["status"]);
    let added = status["added"].as_array().unwrap();
    let names: Vec<String> = added.iter().map(|v| v.as_str().unwrap().to_string()).collect();
    assert!(names.contains(&"a.txt".to_string()));
    assert!(names.contains(&"dir/keep.md".to_string()));
    assert!(!names.contains(&"dir/skip.log".to_string()));
}
