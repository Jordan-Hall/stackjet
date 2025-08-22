use assert_cmd::Command;
use serde_json::Value;
use std::fs;

fn run(root: &std::path::Path, args: &[&str]) -> Value {
    let mut cmd = Command::cargo_bin("stackjet").unwrap();
    cmd.current_dir(root).arg("--json").args(args);
    let out = cmd.assert().success().get_output().stdout.clone();
    serde_json::from_slice(&out).unwrap()
}

#[test]
fn gc_dry_run_reports_without_deleting() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path();
    run(root, &["init"]);
    fs::write(root.join("file1.txt"), "hello").unwrap();
    run(root, &["stage","add","file1.txt"]);
    run(root, &["commit","-m","init"]);
    // duplicate an object to make unreachable
    let objects_dir = root.join(".stackjet/objects");
    let mut any_file: Option<std::path::PathBuf> = None;
    for d in fs::read_dir(&objects_dir).unwrap() { let d=d.unwrap(); if d.file_type().unwrap().is_dir() { for f in fs::read_dir(d.path()).unwrap() { let f=f.unwrap(); if f.file_type().unwrap().is_file() { any_file = Some(f.path()); break; } } }
        if any_file.is_some() { break; }
    }
    let some_path = any_file.expect("need object file");
    let dup_id = "oj_deadbeefdeadbeefdeadbeefdeadbeefdeadbf"; // unique id
    let dup_dir = objects_dir.join(&dup_id[0..6]);
    fs::create_dir_all(&dup_dir).unwrap();
    fs::copy(&some_path, dup_dir.join(format!("{}.json", dup_id))).unwrap();
    // dry run
    let dry = run(root, &["gc","--dry-run"]);
    assert!(dry.get("would_delete").unwrap().as_u64().unwrap() >= 1);
    assert_eq!(dry.get("dry_run").unwrap().as_bool().unwrap(), true);
    // real run
    let real = run(root, &["gc"]);
    assert!(real.get("deleted").unwrap().as_u64().unwrap() >= 1);
    assert_eq!(real.get("dry_run").unwrap().as_bool().unwrap(), false);
}
