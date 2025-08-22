use assert_cmd::Command; use tempfile::tempdir; use std::fs; use serde_json::Value;

fn run(root: &std::path::Path, args: &[&str]) -> Value { let assert = Command::cargo_bin("stackjet").unwrap().current_dir(root).args(["--json"]).args(args).assert().success(); serde_json::from_slice(&assert.get_output().stdout).unwrap() }

#[test]
fn stage_directory_recursive() {
    let tmp = tempdir().unwrap(); let root = tmp.path();
    run(root, &["init"]);
    fs::create_dir_all(root.join("dir/sub")).unwrap();
    fs::write(root.join("dir/a.txt"), "A\n").unwrap();
    fs::write(root.join("dir/sub/b.txt"), "B\n").unwrap();
    run(root, &["stage","add","dir"]);
    let list = run(root, &["stage","list"]);
    let staged = list["staged"].as_array().unwrap().iter().map(|v| v.as_str().unwrap().to_string()).collect::<Vec<_>>();
    assert!(staged.contains(&"dir/a.txt".to_string()));
    assert!(staged.contains(&"dir/sub/b.txt".to_string()));
}
