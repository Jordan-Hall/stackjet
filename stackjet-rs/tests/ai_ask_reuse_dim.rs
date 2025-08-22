use assert_cmd::Command; use serde_json::Value; use std::fs;

fn run_json(cwd: &std::path::Path, args: &[&str]) -> Value { let mut c = Command::cargo_bin("stackjet").unwrap(); let out = c.current_dir(cwd).args(args).assert().success().get_output().stdout.clone(); serde_json::from_slice(&out).unwrap() }

#[test]
fn ask_reuses_existing_dim() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path();
    Command::cargo_bin("stackjet").unwrap().current_dir(root).arg("init").assert().success();
    fs::write(root.join("lib.rs"), "pub fn foo(){}\n").unwrap();
    // build custom dim embeddings via rebuild
    let _ = run_json(root, &["--json","ai","rebuild","--dim","56"]);
    // ask should reuse dim 56 (not rebuild to 32)
    let v = run_json(root, &["--json","ai","ask","what is foo","--k","2"]);
    assert_eq!(v["dim"].as_u64().unwrap(), 56, "ask reused wrong embedding dim");
}
