use assert_cmd::Command; use serde_json::Value; use std::fs; use serial_test::serial;

fn cli() -> Command { let mut c = Command::cargo_bin("stackjet").unwrap(); c.arg("--json"); c }

#[test]
#[serial]
fn diff_summary_and_unified_patch() {
    let tmp = tempfile::tempdir().unwrap(); std::env::set_current_dir(&tmp).unwrap();
    cli().arg("init").assert().success();
    fs::write("file.txt", "line1\nline2\nline3\n").unwrap();
    cli().arg("snapshot").assert().success();
    cli().arg("commit").assert().success();
    fs::write("file.txt", "line1\nline2_changed\nline3\nline4_added\n").unwrap();
    let out = cli().args(["diff","--path","file.txt","--summary","--unified","--context","2"]).assert().success().get_output().stdout.clone();
    let v: Value = serde_json::from_slice(&out).unwrap();
    assert!(v.get("summary").is_some(),"summary missing");
    let added = v["summary"]["added_lines"].as_u64().unwrap();
    let removed = v["summary"]["removed_lines"].as_u64().unwrap();
    assert!(added>=1 && removed>=1, "expected added and removed lines");
    let patch = v["patch"].as_str().unwrap();
    assert!(patch.contains("@@"), "patch lacks hunk header");
    assert!(patch.contains("+line2_changed") || patch.contains("+line4_added"));
}

#[test]
#[serial]
fn diff_repo_stat() {
    let tmp = tempfile::tempdir().unwrap(); std::env::set_current_dir(&tmp).unwrap();
    cli().arg("init").assert().success();
    fs::write("a.txt", "A1\nA2\n").unwrap();
    fs::write("b.txt", "B1\nB2\n").unwrap();
    cli().arg("snapshot").assert().success();
    cli().arg("commit").assert().success();
    fs::write("a.txt", "A1_mod\nA2\nA3_new\n").unwrap();
    std::fs::remove_file("b.txt").unwrap();
    fs::write("c.txt", "C1\n").unwrap();
    let out = cli().args(["diff","--stat"]).assert().success().get_output().stdout.clone();
    let v: Value = serde_json::from_slice(&out).unwrap();
    let stat = v["stat"].as_array().expect("stat array");
    assert!(stat.len()>=3, "expected >=3 stat entries");
    let mut kinds = std::collections::HashSet::new();
    for e in stat { if let Some(k)=e.get("kind").and_then(|k| k.as_str()) { kinds.insert(k.to_string()); } }
    assert!(kinds.contains("modified") && kinds.contains("deleted") && kinds.contains("added"));
}
