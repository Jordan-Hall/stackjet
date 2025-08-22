use assert_cmd::Command; use tempfile::tempdir; use std::fs;
use serde_json::Value;

fn run(root: &std::path::Path, args: &[&str]) -> Value { let assert = Command::cargo_bin("stackjet").unwrap().current_dir(root).args(["--json"]).args(args).assert().success(); serde_json::from_slice(&assert.get_output().stdout).unwrap() }

#[test]
fn staging_add_reset_clear() {
    let tmp = tempdir().unwrap(); let root = tmp.path();
    // init & create file
    run(root, &["init"]); fs::write(root.join("file.txt"), "hello\n").unwrap();
    // add stage
    run(root, &["stage","add","file.txt"]);
    let list = run(root, &["stage","list"]); assert_eq!(list["staged"].as_array().unwrap().len(), 1);
    run(root, &["stage","reset","file.txt"]);
    let list2 = run(root, &["stage","list"]); assert_eq!(list2["staged"].as_array().unwrap().len(), 0);
    run(root, &["stage","add","file.txt"]); run(root, &["stage","clear"]);
    let list3 = run(root, &["stage","list"]); assert_eq!(list3["staged"].as_array().unwrap().len(), 0);
}
