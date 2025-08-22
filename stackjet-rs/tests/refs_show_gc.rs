use assert_cmd::Command;
use serde_json::Value;
use std::fs;

fn run(root: &std::path::Path, args: &[&str]) -> Value {
    let mut cmd = Command::cargo_bin("stackjet").unwrap();
    // Global flag must precede subcommand
    cmd.current_dir(root).arg("--json").args(args);
    let out = cmd.assert().success().get_output().stdout.clone();
    serde_json::from_slice(&out).unwrap()
}

#[test]
fn refs_show_gc_flow() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path();
    // init
    run(root, &["init"]);
    // create file and commit
    fs::write(root.join("a.txt"), "hello").unwrap();
    run(root, &["stage","add","a.txt"]);
    let commit = run(root, &["commit","-m","init"]);
    let head = commit.get("id").unwrap().as_str().unwrap().to_string();
    // refs
    let refs = run(root, &["refs"]);
    assert_eq!(refs.get("head").unwrap().as_str().unwrap(), head);
    // show commit
    let show_commit = run(root, &["show", &head]);
    assert_eq!(show_commit.get("kind").unwrap().as_str().unwrap(), "commit");
    let tree = show_commit.get("payload").unwrap().get("tree").unwrap().as_str().unwrap();
    // show tree
    let show_tree = run(root, &["show", tree]);
    assert_eq!(show_tree.get("kind").unwrap().as_str().unwrap(), "tree");
    // show blob
    // find blob id from tree entries
    let entries = show_tree.get("payload").unwrap().get("entries").unwrap().as_array().unwrap();
    let blob_id = entries.iter().find(|e| e.get("name").unwrap().as_str().unwrap()=="a.txt").unwrap().get("id").unwrap().as_str().unwrap();
    let show_blob = run(root, &["show", blob_id]);
    assert_eq!(show_blob.get("kind").unwrap().as_str().unwrap(), "blob");

    // create unreachable object artificially by copying blob file under new id
    let objects_dir = root.join(".stackjet/objects");
    // pick an existing blob file and duplicate
    let mut any_file: Option<std::path::PathBuf> = None;
    for d in fs::read_dir(&objects_dir).unwrap() { let d=d.unwrap(); if d.file_type().unwrap().is_dir() { for f in fs::read_dir(d.path()).unwrap() { let f=f.unwrap(); if f.file_type().unwrap().is_file() { any_file = Some(f.path()); break; } } }
        if any_file.is_some() { break; }
    }
    let some_path = any_file.expect("need object file");
    let dup_id = "oj_deadbeefdeadbeefdeadbeefdeadbeefdeadbee"; // 42 chars, pattern similar
    let dup_dir = objects_dir.join(&dup_id[0..6]);
    fs::create_dir_all(&dup_dir).unwrap();
    fs::copy(&some_path, dup_dir.join(format!("{}.json", dup_id))).unwrap();
    // run gc
    let gc = run(root, &["gc"]);
    assert!(gc.get("deleted").unwrap().as_u64().unwrap() >= 1);
}
