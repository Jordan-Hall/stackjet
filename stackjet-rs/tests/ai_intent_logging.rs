use assert_cmd::Command; use serde_json::Value; use std::fs; use std::fs::read_to_string;

fn run_json(cwd: &std::path::Path, args: &[&str]) -> Value {
    let mut c = Command::cargo_bin("stackjet").unwrap();
    let out = c.current_dir(cwd).args(args).assert().success().get_output().stdout.clone();
    serde_json::from_slice(&out).unwrap()
}

#[test]
fn chat_and_ask_logged() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path();
    // init repo in temp dir
    Command::cargo_bin("stackjet").unwrap().current_dir(root).arg("init").assert().success();
    fs::write(root.join("lib.js"), "function foo(){}\n").unwrap();
    // run chat (will fallback quickly if no model)
    let _ = run_json(root, &["--json","ai","chat","hello","world"]);
    let _ = run_json(root, &["--json","ai","ask","list functions","--k","2"]);
    // inspect log
    let log_path = root.join(".stackjet/meta/intents_changes.json");
    let data = read_to_string(log_path).expect("log exists");
    let v: serde_json::Value = serde_json::from_str(&data).unwrap();
    let arr = v.as_array().unwrap();
    assert!(arr.iter().any(|e| e["kind"] == "Intent" && e["command"]=="chat"));
    assert!(arr.iter().any(|e| e["kind"] == "Intent" && e["command"]=="ask"));
}
