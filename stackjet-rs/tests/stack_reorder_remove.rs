use assert_cmd::Command; use tempfile::tempdir; use serde_json::Value;

fn run(root: &std::path::Path, args: &[&str]) -> Value { let assert = Command::cargo_bin("stackjet").unwrap().current_dir(root).args(["--json"]).args(args).assert().success(); serde_json::from_slice(&assert.get_output().stdout).unwrap() }

#[test]
fn stack_add_remove_reorder() {
    let tmp = tempdir().unwrap(); let root = tmp.path();
    run(root, &["init"]);
    let created = run(root, &["stack","--action","create","--name","MyStack"]);
    let id = created["created"]["id"].as_str().unwrap();
    // add items
    run(root, &["stack","--action","add","--id", id, "--add","A"]);
    run(root, &["stack","--action","add","--id", id, "--add","B"]);
    run(root, &["stack","--action","add","--id", id, "--add","C"]);
    // reorder to C,B,A
    let reordered = run(root, &["stack","--action","reorder","--id", id, "--add","C,B,A"]);
    let items = reordered["updated"]["items"].as_array().unwrap().iter().map(|v| v.as_str().unwrap()).collect::<Vec<_>>();
    assert_eq!(items, vec!["C","B","A"]);
    // remove B
    let removed = run(root, &["stack","--action","remove","--id", id, "--add","B"]);
    let items2 = removed["updated"]["items"].as_array().unwrap().iter().map(|v| v.as_str().unwrap()).collect::<Vec<_>>();
    assert_eq!(items2, vec!["C","A"]);
}
