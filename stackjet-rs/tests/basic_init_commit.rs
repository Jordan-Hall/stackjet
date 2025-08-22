use assert_cmd::Command; use tempfile::tempdir; use std::fs; use serde_json::Value;

fn parse_json(out: &assert_cmd::assert::Assert) -> Value { let bytes: &Vec<u8> = &out.get_output().stdout; serde_json::from_str(&String::from_utf8_lossy(bytes)).unwrap() }

#[test]
fn init_snapshot_commit() {
    let tmp = tempdir().unwrap();
    let root = tmp.path();
    // init
    let assert = Command::cargo_bin("stackjet").unwrap().arg("--json").arg("init").current_dir(root).assert().success();
    let v = parse_json(&assert); assert!(v["ok"].as_bool().unwrap());
    // create file
    fs::write(root.join("a.txt"), "hello\n").unwrap();
    // commit
    let commit = Command::cargo_bin("stackjet").unwrap().args(["--json","commit","--message","init"]).current_dir(root).assert().success();
    let c = parse_json(&commit); assert!(c["ok"].as_bool().unwrap()); assert!(c["id"].as_str().unwrap().starts_with("oj_"));
}
