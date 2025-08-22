use assert_cmd::Command; use tempfile::tempdir; use std::fs; use serde_json::Value;
fn run(root:&std::path::Path, args:&[&str]) -> Value { let assert = Command::cargo_bin("stackjet").unwrap().current_dir(root).args(["--json"]).args(args).assert().success(); serde_json::from_slice(&assert.get_output().stdout).unwrap() }

#[test]
fn merge_conflict_same_file() {
    let tmp = tempdir().unwrap(); let root = tmp.path();
    run(root,&["init"]);
    fs::write(root.join("a.txt"),"one\n").unwrap();
    run(root,&["commit","--message","base"]);
    // create branch feature
    run(root,&["branch","create","feature"]);
    // modify on current (main) then commit
    fs::write(root.join("a.txt"),"one main\n").unwrap();
    run(root,&["commit","--message","main edit"]);
    // switch to feature and modify differently
    run(root,&["branch","switch","feature"]);
    fs::write(root.join("a.txt"),"one feature\n").unwrap();
    run(root,&["commit","--message","feature edit"]);
    // switch back to main and attempt merge feature (should conflict)
    run(root,&["branch","switch","master"]);
    let merge = run(root,&["merge","feature"]);
    assert!(merge.get("error").is_some());
    let contents = std::fs::read_to_string(root.join("a.txt")).unwrap();
    assert!(contents.contains("<<<<<<< OURS"));
}
