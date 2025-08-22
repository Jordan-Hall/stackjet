use std::process::Command;
use tempfile::tempdir;

fn run(repo: &std::path::Path, args: &[&str]) -> serde_json::Value {
    let out = Command::new(env!("CARGO_BIN_EXE_stackjet"))
        .current_dir(repo)
        .args(["--json"]).args(args)
        .output().expect("run");
    if !out.status.success() { panic!("failed: {}\n{}", String::from_utf8_lossy(&out.stderr), String::from_utf8_lossy(&out.stdout)); }
    serde_json::from_slice(&out.stdout).unwrap()
}

#[test]
fn origin_and_auth_flow() {
    let td = tempdir().unwrap();
    let root = td.path();
    let _ = run(root, &["init"]);
    // list origins empty
    let v = run(root, &["origin"]);
    assert!(v["origins"].as_array().unwrap().is_empty());
    assert!(v["active_origin"].is_null());
    // set origin via URL
    let v = run(root, &["origin", "--set", "https://example.com/repo.git"]);
    assert!(v["ok"].as_bool().unwrap());
    let active = v["active_origin"].as_str().unwrap().to_string();
    // set again with same short id
    let v2 = run(root, &["origin", "--set", &active]);
    assert_eq!(v2["active_origin"].as_str().unwrap(), active);
    // whoami before login => error no_credentials
    let v = run(root, &["auth"]);
    assert_eq!(v["error"].as_str().unwrap(), "no_credentials");
    // login
    let v = run(root, &["auth", "--token", "secret-token-1234567890"]);
    assert!(v["ok"].as_bool().unwrap());
    // whoami masked
    let v = run(root, &["auth"]);
    assert!(v["token"].as_str().unwrap().starts_with("secret-t"));
}
