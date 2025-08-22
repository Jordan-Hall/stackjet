use assert_cmd::Command;
use tempfile::tempdir;
use std::fs;

fn init_repo(path: &std::path::Path) {
    fs::create_dir_all(path).unwrap();
    // create empty repo
    let mut cmd = Command::cargo_bin("stackjet").unwrap();
    cmd.current_dir(path).arg("init").assert().success();
}

#[test]
fn test_propose_stack_flow() {
    let dir = tempdir().unwrap();
    init_repo(dir.path());
    // create file and save commit
    fs::write(dir.path().join("a.txt"), "hello").unwrap();
    Command::cargo_bin("stackjet").unwrap().current_dir(dir.path()).args(["save"]).assert().success();
    // create proposal
    let out = Command::cargo_bin("stackjet").unwrap().current_dir(dir.path()).args(["propose","--action","create","--title","Test"]).assert().success().get_output().stdout.clone();
    let s = String::from_utf8_lossy(&out);
    assert!(s.contains("\"created\""));
    // list proposals
    let out2 = Command::cargo_bin("stackjet").unwrap().current_dir(dir.path()).args(["propose","--action","list"]).assert().success().get_output().stdout.clone();
    let s2 = String::from_utf8_lossy(&out2);
    assert!(s2.contains("Test"));
    // create stack
    let out3 = Command::cargo_bin("stackjet").unwrap().current_dir(dir.path()).args(["stack","--action","create","--name","MyStack"]).assert().success().get_output().stdout.clone();
    let s3 = String::from_utf8_lossy(&out3);
    assert!(s3.contains("created"));
}

#[test]
fn test_pipeline_detect_and_mcp_git() {
    let dir = tempdir().unwrap();
    init_repo(dir.path());
    // create package.json
    fs::write(dir.path().join("package.json"), r#"{ "scripts": { "test": "echo test", "build": "echo build" } }"#).unwrap();
    let out = Command::cargo_bin("stackjet").unwrap().current_dir(dir.path()).args(["pipeline"]).assert().success().get_output().stdout.clone();
    let s = String::from_utf8_lossy(&out);
    // Should include at least test and build steps from scripts
    assert!(s.contains("test"), "pipeline output missing test step: {}", s);
    assert!(s.contains("build"), "pipeline output missing build step: {}", s);
    // mcp list
    let out2 = Command::cargo_bin("stackjet").unwrap().current_dir(dir.path()).args(["mcp"]).assert().success().get_output().stdout.clone();
    let s2 = String::from_utf8_lossy(&out2);
    assert!(s2.contains("providers"));
    // mcp run echo (empty input)
    let out3 = Command::cargo_bin("stackjet").unwrap().current_dir(dir.path()).args(["mcp","--action","run"]).assert().success().get_output().stdout.clone();
    let s3 = String::from_utf8_lossy(&out3);
    assert!(s3.contains("echo"));
    // git passthrough expected to fail (repo not a git repo)
    let out4 = Command::cargo_bin("stackjet").unwrap().current_dir(dir.path()).args(["git","status"]).assert().success().get_output().stdout.clone();
    let s4 = String::from_utf8_lossy(&out4);
    assert!(s4.contains("not a git repository") || s4.contains("fatal"));
}
