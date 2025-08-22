use assert_cmd::Command; use serde_json::Value; use std::fs;

fn run_json(cwd: &std::path::Path, args: &[&str]) -> Value { let mut c = Command::cargo_bin("stackjet").unwrap(); let out = c.current_dir(cwd).args(args).assert().success().get_output().stdout.clone(); serde_json::from_slice(&out).unwrap() }

#[test]
fn search_bucket_strategy() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path();
    Command::cargo_bin("stackjet").unwrap().current_dir(root).arg("init").assert().success();
    fs::write(root.join("a.js"), "function alpha(){}\n").unwrap();
    fs::write(root.join("b.js"), "function beta(){}\n").unwrap();
    // Rebuild with custom dim to ensure ann index built; rebuild now creates ann_bucket.json
    let _ = run_json(root, &["--json","ai","rebuild","--dim","40"]);
    // Bucket search with different bucket count triggers rebuild of ann index
    let v = run_json(root, &["--json","ai","search","alpha","--k","2","--strategy","bucket","--buckets","8"]);
    assert_eq!(v["strategy"].as_str().unwrap(), "bucket");
    assert_eq!(v["buckets"].as_u64().unwrap(), 8);
    assert!(v["dim"].as_u64().unwrap() > 0);
    assert!(v["candidate_count"].as_u64().unwrap() >= v["hits"].as_array().unwrap().len() as u64);
    assert!(v["hits"].as_array().unwrap().len() > 0);
    let scores = v["scores"].as_array().unwrap();
    assert_eq!(scores.len(), v["hits"].as_array().unwrap().len());
    // Scores should be sorted non-increasing (approx)
    for w in scores.windows(2) { assert!(w[0].as_f64().unwrap() + 1e-6 >= w[1].as_f64().unwrap()); }
}
