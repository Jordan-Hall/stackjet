use assert_cmd::prelude::*; // Add methods on commands
use std::fs;
use std::process::Command;
use tempfile::tempdir;

fn run(repo: &std::path::Path, args: &[&str]) -> serde_json::Value {
    let mut cmd = Command::cargo_bin("stackjet").unwrap();
    cmd.current_dir(repo).arg("--json").args(args);
    let output = cmd.assert().success().get_output().stdout.clone();
    serde_json::from_slice(&output).unwrap()
}

#[test]
fn branch_create_switch_delete_and_log_limit() {
    let dir = tempdir().unwrap();
    let root = dir.path();

    // init
    run(root, &["init"]);
    // create file and commit
    fs::write(root.join("a.txt"), "one").unwrap();
    run(root, &["commit", "--message", "c1"]); // first commit

    // create branch from head
    let v = run(root, &["branch", "create", "feature"]);
    assert!(v.get("ok").is_some());

    // switch
    let v = run(root, &["branch", "switch", "feature"]);
    assert!(v.get("ok").is_some());

    // second commit on feature
    fs::write(root.join("b.txt"), "two").unwrap();
    run(root, &["commit", "--message", "c2"]);

    // log limit 1
    let log1 = run(root, &["log", "--limit", "1"]);
    let arr = log1.get("log").unwrap().as_array().unwrap();
    assert_eq!(arr.len(), 1);

    // list branches
    let branches = run(root, &["branch", "list"]);
    assert!(branches.get("branches").is_some());

    // delete branch (current) should unset current_branch
    let del = run(root, &["branch", "delete", "feature"]);
    assert!(del.get("ok").is_some());
    let branches2 = run(root, &["branch", "list"]);
    assert!(branches2.get("current").unwrap().is_null());
}

#[test]
fn remotes_add_list_remove() {
    let dir = tempdir().unwrap();
    let root = dir.path();

    run(root, &["init"]);
    let add = run(root, &["remote", "add", "origin", "file:///tmp/remote"]);
    assert!(add.get("ok").is_some());
    let list = run(root, &["remote", "list"]);
    let rem = list.get("remotes").unwrap().as_array().unwrap();
    assert_eq!(rem.len(), 1);
    let rm = run(root, &["remote", "remove", "origin"]);
    assert!(rm.get("ok").is_some());
    let list2 = run(root, &["remote", "list"]);
    let rem2 = list2.get("remotes").unwrap().as_array().unwrap();
    assert_eq!(rem2.len(), 0);
}
