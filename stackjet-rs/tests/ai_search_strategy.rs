use assert_cmd::Command; use serde_json::Value; use std::fs;

fn run_json(cwd: &std::path::Path, args: &[&str]) -> Value { let mut c = Command::cargo_bin("stackjet").unwrap(); let out = c.current_dir(cwd).args(args).assert().success().get_output().stdout.clone(); serde_json::from_slice(&out).unwrap() }

#[test]
fn search_linear_strategy_flag() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path();
    Command::cargo_bin("stackjet").unwrap().current_dir(root).arg("init").assert().success();
    fs::write(root.join("a.js"), "function foo(){}\n").unwrap();
    // build embeddings to ensure reuse
    let _ = run_json(root, &["--json","ai","rebuild","--dim","40"]);
    let v = run_json(root, &["--json","ai","search","foo","--k","1","--strategy","linear"]);
    assert_eq!(v["strategy"].as_str().unwrap(), "linear");
    assert!(v["dim"].as_u64().unwrap() > 0);
    assert!(v["hits"].as_array().unwrap().len() > 0);
    let scores = v["scores"].as_array().unwrap();
    assert_eq!(scores.len(), v["hits"].as_array().unwrap().len());
    for w in scores.windows(2) { assert!(w[0].as_f64().unwrap() + 1e-6 >= w[1].as_f64().unwrap()); }
}
