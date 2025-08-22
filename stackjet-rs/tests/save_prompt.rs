use std::process::Command; use tempfile::tempdir; use std::fs;

fn run(repo: &std::path::Path, args: &[&str]) -> serde_json::Value { let out = Command::new(env!("CARGO_BIN_EXE_stackjet")).current_dir(repo).args(["--json"]).args(args).output().unwrap(); if !out.status.success() { panic!("stderr: {}\nstdout: {}", String::from_utf8_lossy(&out.stderr), String::from_utf8_lossy(&out.stdout)); } serde_json::from_slice(&out.stdout).unwrap() }

#[test]
fn save_auto_message_and_unchanged() {
    let td = tempdir().unwrap(); let root = td.path();
    run(root, &["init"]);
    fs::write(root.join("file.txt"), "one\n").unwrap();
    let first = run(root, &["save"]);
    assert!(first["ok"].as_bool().unwrap());
    assert_eq!(first["unchanged"].as_bool().unwrap(), false);
    assert!(first["message"].is_string());
    // second save without changes -> unchanged
    let second = run(root, &["save"]);
    assert!(second["ok"].as_bool().unwrap());
    assert_eq!(second["unchanged"].as_bool().unwrap(), true);
}

#[test]
fn prompt_detect() {
    let td = tempdir().unwrap(); let root = td.path();
    run(root, &["init"]);
    let v = run(root, &["prompt", "detect"]);
    assert!(v["providers"].is_array());
}
