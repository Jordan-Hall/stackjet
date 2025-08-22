use assert_cmd::Command; use tempfile::tempdir; use std::fs;

fn run(root: &std::path::Path, args: &[&str]) -> serde_json::Value { let assert = Command::cargo_bin("stackjet").unwrap().current_dir(root).args(["--json"]).args(args).assert().success(); serde_json::from_slice(&assert.get_output().stdout).unwrap() }

#[test]
fn proposal_records_head_commit() {
    let tmp = tempdir().unwrap(); let root = tmp.path();
    run(root, &["init"]);
    // create initial commit
    fs::write(root.join("one.txt"), "one").unwrap();
    let c1 = run(root, &["commit","--message","c1"]);
    let head_id = c1.get("id").unwrap().as_str().unwrap().to_string();
    let p = run(root, &["propose","--action","create","--title","WithHead"]);
    let created = p.get("created").unwrap();
    let rec_head = created.get("head_commit").unwrap().as_str().unwrap();
    assert_eq!(rec_head, head_id);
}
