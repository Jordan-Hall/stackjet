use assert_cmd::Command;
use serde_json::Value;
use std::fs;

fn run(cwd: &std::path::Path, cmd: &[&str]) -> Value {
    let mut c = Command::cargo_bin("stackjet").unwrap();
    let assert = c.current_dir(cwd).args(cmd).assert().success();
    let stdout = String::from_utf8(assert.get_output().stdout.clone()).unwrap();
    serde_json::from_str(&stdout).expect(&format!("invalid json: {}", stdout))
}

#[test]
fn rebuild_then_context() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path();
    // init repo
    Command::cargo_bin("stackjet").unwrap().current_dir(root).arg("init").assert().success();
    // create a sample file
    fs::write(root.join("main.rs"), "fn alpha(){}\nfn beta(){}\n").unwrap();
    // rebuild AI assets
    let v = run(root, &["--json", "ai", "rebuild"]);
    assert!(v["ok"].as_bool().unwrap());
    // context for file
    let ctx = run(root, &["--json", "ai", "context", "main.rs"]);
    assert!(ctx["ok"].as_bool().unwrap());
    // Ensure at least one symbol is returned
    assert!(ctx["symbols"].as_array().unwrap().len() >= 1);
}
