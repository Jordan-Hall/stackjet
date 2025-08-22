use assert_cmd::Command; use tempfile::tempdir; use std::fs; use serde_json::Value;

fn run_at(dir: &std::path::Path, args: &[&str]) -> Value { let assert = Command::cargo_bin("stackjet").unwrap().current_dir(dir).args(["--json"]).args(args).assert().success(); serde_json::from_slice(&assert.get_output().stdout).unwrap() }

fn run_expect_err(dir: &std::path::Path, args: &[&str]) -> Value { let assert = Command::cargo_bin("stackjet").unwrap().current_dir(dir).args(["--json"]).args(args).assert(); serde_json::from_slice(&assert.get_output().stdout).unwrap_or_else(|_| serde_json::json!({"_parse":"err"})) }

fn copy_dir(src: &std::path::Path, dst: &std::path::Path) { for entry in walkdir::WalkDir::new(src) { let entry = entry.unwrap(); let rel = entry.path().strip_prefix(src).unwrap(); if rel.as_os_str().is_empty() { continue; } let target = dst.join(rel); if entry.file_type().is_dir() { std::fs::create_dir_all(&target).unwrap(); } else { std::fs::create_dir_all(target.parent().unwrap()).unwrap(); std::fs::copy(entry.path(), &target).unwrap(); } } }

#[test]
fn push_and_pull_fast_forward() {
    let remote = tempdir().unwrap(); let remote_root = remote.path();
    run_at(remote_root, &["init"]);
    // initial commit on remote
    fs::write(remote_root.join("base.txt"), "base\n").unwrap();
    run_at(remote_root, &["commit","--message","base"]);

    // create local by copying remote (simulate clone)
    let local = tempdir().unwrap(); copy_dir(remote_root, local.path());
    // add remote config to local
    run_at(local.path(), &["remote","add","origin", &format!("file://{}", remote_root.display())]);

    // create new local commit
    fs::write(local.path().join("feat.txt"), "feature\n").unwrap();
    let new_commit = run_at(local.path(), &["commit","--message","feat"]);
    let cid = new_commit.get("id").unwrap().as_str().unwrap();

    // push
    let push_res = run_at(local.path(), &["remote","push"]);
    assert_eq!(push_res.get("ok").unwrap(), true);
    assert_eq!(push_res.get("new_head").unwrap().as_str().unwrap(), cid);

    // verify remote head updated by pulling into fresh clone
    let fresh = tempdir().unwrap(); copy_dir(remote_root, fresh.path());
    run_at(fresh.path(), &["remote","add","origin", &format!("file://{}", remote_root.display())]);
    let pull_res = run_at(fresh.path(), &["remote","pull"]);
    assert_eq!(pull_res.get("ok").unwrap(), true);
    assert_eq!(pull_res.get("new_head").unwrap().as_str().unwrap(), cid);
}

#[test]
fn push_rejects_non_fast_forward() {
    let remote = tempdir().unwrap(); let remote_root = remote.path();
    run_at(remote_root, &["init"]);
    fs::write(remote_root.join("base.txt"), "base\n").unwrap();
    run_at(remote_root, &["commit","--message","base"]); // commit A

    // clone to local1 and local2
    let local1 = tempdir().unwrap(); copy_dir(remote_root, local1.path());
    let local2 = tempdir().unwrap(); copy_dir(remote_root, local2.path());

    run_at(local1.path(), &["remote","add","origin", &format!("file://{}", remote_root.display())]);
    run_at(local2.path(), &["remote","add","origin", &format!("file://{}", remote_root.display())]);

    // local1 adds commit B and pushes
    fs::write(local1.path().join("b.txt"), "B\n").unwrap();
    run_at(local1.path(), &["commit","--message","B"]);
    let push1 = run_at(local1.path(), &["remote","push"]); assert_eq!(push1.get("ok").unwrap(), true);

    // local2 (still at A) adds divergent commit C and tries to push -> should error
    fs::write(local2.path().join("c.txt"), "C\n").unwrap();
    run_at(local2.path(), &["commit","--message","C"]);
    let push2 = run_at(local2.path(), &["remote","push"]);
    assert!(push2.get("error").is_some());
}

#[test]
fn pull_fast_forward_only() {
    let remote = tempdir().unwrap(); let remote_root = remote.path();
    run_at(remote_root, &["init"]);
    fs::write(remote_root.join("base.txt"), "base\n").unwrap();
    run_at(remote_root, &["commit","--message","base"]); // A

    // clone to local
    let local = tempdir().unwrap(); copy_dir(remote_root, local.path());
    run_at(local.path(), &["remote","add","origin", &format!("file://{}", remote_root.display())]);

    // remote adds B
    fs::write(remote_root.join("b.txt"), "B\n").unwrap();
    run_at(remote_root, &["commit","--message","B"]);

    // local adds C based on A (diverges)
    fs::write(local.path().join("c.txt"), "C\n").unwrap();
    run_at(local.path(), &["commit","--message","C"]);

    // pull should reject divergence (would create merge)
    let pull_res = run_expect_err(local.path(), &["remote","pull"]);
    assert!(pull_res.get("error").is_some());
}
