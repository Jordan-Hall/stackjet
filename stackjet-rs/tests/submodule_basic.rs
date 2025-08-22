use assert_cmd::Command; use serial_test::serial;
use serde_json::Value;
use std::fs;

fn cli() -> Command { let mut c = Command::cargo_bin("stackjet").unwrap(); c.arg("--json"); c }

#[test]
#[serial]
fn submodule_add_and_list() {
    let temp = tempfile::tempdir().unwrap();
    std::env::set_current_dir(&temp).unwrap();
    // init repo
    let out = cli().arg("init").assert().success().get_output().stdout.clone();
    let _v: Value = serde_json::from_slice(&out).unwrap();
    // add submodule
    let out = cli().args(["submodule","add","lib/foo","https://example.com/foo.git"]).assert().success().get_output().stdout.clone();
    let v: Value = serde_json::from_slice(&out).unwrap();
    assert!(v.get("ok").and_then(|o| o.as_bool()).unwrap());
    // list
    let out = cli().args(["submodule","list"]).assert().success().get_output().stdout.clone();
    let v: Value = serde_json::from_slice(&out).unwrap();
    let arr = v.get("submodules").and_then(|a| a.as_array()).unwrap();
    assert_eq!(arr.len(), 1);
    assert_eq!(arr[0].get("path").and_then(|p| p.as_str()).unwrap(), "lib/foo");
}

#[test]
#[serial]
fn migrate_git_stub() {
    let temp = tempfile::tempdir().unwrap();
    let git_repo = temp.path().join("git_src");
    std::fs::create_dir_all(git_repo.join(".git/refs/heads")).unwrap();
    // create a fake branch ref file
    // Provide both legacy 'main' and 'master' refs to ensure migration picks up history regardless
    fs::write(git_repo.join(".git/refs/heads/main"), "0123456789abcdef0123456789abcdef01234567").unwrap();
    fs::write(git_repo.join(".git/refs/heads/master"), "0123456789abcdef0123456789abcdef01234567").unwrap();
    std::env::set_current_dir(&temp).unwrap();
    // init destination stackjet repo
    let _ = cli().arg("init").assert().success();
    let out = cli().args(["migrate-git", git_repo.to_string_lossy().as_ref()]).assert().success().get_output().stdout.clone();
    let v: Value = serde_json::from_slice(&out).unwrap();
    assert!(v.get("ok").and_then(|o| o.as_bool()).unwrap());
    let branches = v.get("branches").and_then(|b| b.as_array()).unwrap();
    // Expect at least one branch, and that master branch exists (migration maps to master default)
    assert!(branches.len() >= 1);
    assert!(branches.iter().any(|br| br.get("name").and_then(|n| n.as_str()) == Some("master")));
}
