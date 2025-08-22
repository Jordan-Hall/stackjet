use assert_cmd::Command; use serde_json::Value; use serial_test::serial;

fn bin() -> Command { let mut c = Command::cargo_bin("stackjet").unwrap(); c.arg("--json"); c }

#[test]
#[serial]
fn tui_runs_with_no_args_json() {
    let tmp = tempfile::tempdir().unwrap(); std::env::set_current_dir(&tmp).unwrap();
    // Spawn binary with only global flag --json (no subcommand) to trigger fallback
    let mut cmd = bin();
    let output = cmd.output().expect("run");
    assert!(output.status.success());
    let v: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(v.get("reason").and_then(|r| r.as_str()), Some("no_args"));
    assert!(v.get("tree").is_some());
}

#[test]
#[serial]
fn tui_fallback_on_parse_error() {
    let tmp = tempfile::tempdir().unwrap(); std::env::set_current_dir(&tmp).unwrap();
    // Unknown flag triggers parse error -> TUI fallback
    let mut cmd = bin();
    cmd.arg("--totally_unknown_flag");
    let output = cmd.output().expect("run");
    assert!(output.status.success());
    let v: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(v.get("reason").and_then(|r| r.as_str()), Some("parse_error"));
}
