use assert_cmd::Command; use serde_json::Value; use std::fs;

fn run(root: &std::path::Path, args: &[&str]) -> Value { let mut cmd = Command::cargo_bin("stackjet").unwrap(); cmd.current_dir(root).arg("--json").args(args); let out = cmd.assert().success().get_output().stdout.clone(); serde_json::from_slice(&out).unwrap() }

#[test]
fn show_payload_only_and_raw() {
    let tmp = tempfile::tempdir().unwrap(); let root = tmp.path();
    run(root, &["init"]); fs::write(root.join("f.txt"), "hi").unwrap(); run(root, &["stage","add","f.txt"]); let c = run(root, &["commit","-m","c1"]); let cid = c.get("id").unwrap().as_str().unwrap();
    let normal = run(root, &["show", cid]); assert!(normal.get("kind").is_some());
    let payload_only = run(root, &["show", cid, "--payload-only"]); assert!(payload_only.get("payload").is_some()); assert!(payload_only.get("kind").is_none());
    let raw = run(root, &["show", cid, "--raw"]); assert!(raw.get("raw").is_some());
}
