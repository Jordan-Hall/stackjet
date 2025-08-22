use assert_cmd::Command; use serde_json::Value; use tempfile::tempdir; use std::fs;

fn run(root: &std::path::Path, args: &[&str]) -> Value { let assert = Command::cargo_bin("stackjet").unwrap().current_dir(root).args(["--json"]).args(args).assert().success(); serde_json::from_slice(&assert.get_output().stdout).unwrap() }

#[test]
fn diff_file_hunks_and_context() {
    let tmp = tempdir().unwrap(); let root = tmp.path();
    run(root, &["init"]);
    fs::write(root.join("file.txt"), "a\nkeep1\nkeep2\nblockA1\nblockA2\nmid1\nmid2\nblockB1\nblockB2\nend\n").unwrap();
    run(root, &["commit","--message","base"]);
    fs::write(root.join("file.txt"), "a\nkeep1\nkeep2\nblockA1_mod\nblockA2\nmid1\nMIDX\nblockB1\nblockB2_mod\nend\n").unwrap();
    // diff vs HEAD working tree (from=HEAD, to=working) specify path and context=1 to compress
    let diff = run(root, &["diff","--path","file.txt","--context","1"]);
    let hunks = diff.get("hunks").unwrap().as_array().unwrap();
    assert!(!hunks.is_empty());
    // Ensure modifications detected contain changed lines markers in raw text fields
    let joined = serde_json::to_string(&hunks).unwrap();
    assert!(joined.contains("blockA1_mod"));
    assert!(joined.contains("MIDX"));
    assert!(joined.contains("blockB2_mod"));
    // commit new version and ensure diff becomes empty
    run(root, &["commit","--message","mod"]);
    let diff2 = run(root, &["diff","--path","file.txt"]);
    let hunks2 = diff2.get("hunks").unwrap().as_array().unwrap();
    // After committing there should be zero hunks (no changes vs HEAD)
    assert!(hunks2.is_empty(), "Expected no hunks after commit, got {:?}", hunks2);
}
