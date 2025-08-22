use assert_cmd::Command; use tempfile::tempdir; use std::fs; use serde_json::Value;

fn run(root: &std::path::Path, args: &[&str]) -> Value { let assert = Command::cargo_bin("stackjet").unwrap().current_dir(root).args(["--json"]).args(args).assert().success(); serde_json::from_slice(&assert.get_output().stdout).unwrap() }

#[test]
fn proposal_update_sets_head_commit() {
    let tmp = tempdir().unwrap(); let root = tmp.path();
    run(root, &["init"]);
    fs::write(root.join("a.txt"), "one\n").unwrap();
    let first = run(root, &["commit","--message","first"]);
    // create proposal
    let created = run(root, &["propose","--action","create","--title","Test Prop"]);
    let id = created["created"]["id"].as_str().unwrap();
    // modify & commit again
    fs::write(root.join("a.txt"), "one-two\n").unwrap();
    let second = run(root, &["commit","--message","second"]);
    let second_id = second["id"].as_str().unwrap();
    assert_ne!(first["id"].as_str().unwrap(), second_id);
    // update proposal head_commit
    let updated = run(root, &["propose","--action","update","--id", id]);
    assert_eq!(updated["updated"]["head_commit"].as_str().unwrap(), second_id);
}
