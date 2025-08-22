use assert_cmd::Command; use serde_json::Value; use std::fs;

fn run_json(cwd: &std::path::Path, args: &[&str]) -> Value {
    let mut c = Command::cargo_bin("stackjet").unwrap();
    let out = c.current_dir(cwd).args(args).assert().success().get_output().stdout.clone();
    serde_json::from_slice(&out).unwrap()
}

#[test]
fn classifier_source_present() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path();
    Command::cargo_bin("stackjet").unwrap().current_dir(root).arg("init").assert().success();
    fs::write(root.join("lib.js"), "function foo(){}\nfunction bar(){}\n").unwrap();
    let v = run_json(root, &["--json","ai","intent","what","changed","in","staged","files"]);
    let intents = v["intents"].as_array().unwrap();
    assert!(intents.iter().any(|i| i["source"]=="classifier"), "expected classifier source in intents: {:?}", intents);
}
