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
fn save_auto_message_enriched() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path();
    run(root, &["init"]);
    fs::write(root.join("alpha.js"), "console.log('a')\n").unwrap();
    run(root, &["save"]); // first commit
    fs::write(root.join("alpha.js"), "console.log('aa')\n").unwrap();
    fs::write(root.join("beta.ts"), "export const b=1;\n").unwrap();
    fs::write(root.join("gamma.rs"), "fn main(){}\n").unwrap();
    let res = run(root, &["save"]);
    let msg = res.get("message").unwrap().as_str().unwrap();
    assert!(msg.contains("alpha.js") || msg.contains("alpha"));
    assert!(msg.contains("beta.ts") || msg.contains("beta"));
}
