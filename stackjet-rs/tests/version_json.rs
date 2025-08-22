use assert_cmd::Command;
use serde_json::Value;

#[test]
fn version_command_outputs_semver_json() {
    let mut cmd = Command::cargo_bin("stackjet").unwrap();
    let out = cmd.args(["--json","version"]).assert().success().get_output().stdout.clone();
    let v: Value = serde_json::from_slice(&out).unwrap();
    assert!(v["ok"].as_bool().unwrap());
    let ver = v["version"].as_str().unwrap();
    assert!(regex::Regex::new(r"^\d+\.\d+\.\d+").unwrap().is_match(ver));
}
