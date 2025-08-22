use assert_cmd::Command; use tempfile::tempdir; use std::fs; use serde_json::Value;
fn run(root:&std::path::Path, args:&[&str]) -> Value { let assert = Command::cargo_bin("stackjet").unwrap().current_dir(root).args(["--json"]).args(args).assert().success(); serde_json::from_slice(&assert.get_output().stdout).unwrap() }

#[test]
fn merge_clean_independent_changes() {
    let tmp = tempdir().unwrap(); let root = tmp.path();
    run(root,&["init"]);
    fs::write(root.join("a.txt"),"base a\n").unwrap();
    run(root,&["commit","--message","base"]);
    run(root,&["branch","create","feature"]);
    // main modifies a.txt
    fs::write(root.join("a.txt"),"base a main\n").unwrap();
    run(root,&["commit","--message","main edit"]);
    // feature adds b.txt
    run(root,&["branch","switch","feature"]);
    fs::write(root.join("b.txt"),"b file\n").unwrap();
    run(root,&["commit","--message","feature add"]);
    // switch to main and merge feature (should clean merge commit)
    run(root,&["branch","switch","master"]);
    let merge = run(root,&["merge","feature"]);
    assert!(merge.get("merge_commit").is_some());
    let merge_commit_parents = merge.get("parents").unwrap().as_array().unwrap();
    assert_eq!(merge_commit_parents.len(),2);
}
