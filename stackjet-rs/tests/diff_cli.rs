use assert_cmd::Command; use tempfile::tempdir; use std::fs; use serde_json::Value;

fn run(root: &std::path::Path, args: &[&str]) -> Value { let assert = Command::cargo_bin("stackjet").unwrap().current_dir(root).args(["--json"]).args(args).assert().success(); serde_json::from_slice(&assert.get_output().stdout).unwrap() }

#[test]
fn repo_and_file_diff() {
    let tmp = tempdir().unwrap(); let root = tmp.path();
    run(root, &["init"]);
    fs::write(root.join("a.txt"), "one\nline\n").unwrap();
    fs::write(root.join("b.txt"), "two\n").unwrap();
    run(root, &["commit","--message","first"]);
    // change a, delete b, add c
    fs::write(root.join("a.txt"), "one\nline-mod\n").unwrap();
    std::fs::remove_file(root.join("b.txt")).unwrap();
    fs::write(root.join("c.txt"), "three\n").unwrap();
    let repo_diff = run(root, &["diff"]); // summary
    assert!(repo_diff["changes"].as_array().unwrap().iter().any(|c| c["kind"]=="modified" && c["path"]=="a.txt"));
    assert!(repo_diff["changes"].as_array().unwrap().iter().any(|c| c["kind"]=="deleted" && c["path"]=="b.txt"));
    assert!(repo_diff["changes"].as_array().unwrap().iter().any(|c| c["kind"]=="added" && c["path"]=="c.txt"));
    let file_diff = run(root, &["diff","--path","a.txt","--context","0"]);
    assert!(file_diff["hunks"].as_array().unwrap().len()>=1);
}
