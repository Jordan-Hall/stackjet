use assert_cmd::Command; use serial_test::serial; use std::fs;

fn cli() -> Command { let mut c = Command::cargo_bin("stackjet").unwrap(); c.arg("--json"); c }

#[test]
#[serial]
fn snapshot_parallel_matches_sequential() {
    let tmp = tempfile::tempdir().unwrap(); std::env::set_current_dir(&tmp).unwrap();
    cli().arg("init").assert().success();
    std::fs::create_dir_all("dir").unwrap();
    fs::write("a.txt", "A\n").unwrap();
    fs::write("dir/b.txt", "B\n").unwrap();
    // sequential
    let seq = cli().arg("snapshot").assert().success().get_output().stdout.clone();
    let v_seq: serde_json::Value = serde_json::from_slice(&seq).unwrap();
    // parallel (feature may be disabled -> still returns ok with parallel=false)
    let par = cli().args(["snapshot","--parallel"]).assert().success().get_output().stdout.clone();
    let v_par: serde_json::Value = serde_json::from_slice(&par).unwrap();
    assert!(v_seq.get("tree").is_some());
    assert!(v_par.get("tree").is_some());
    assert_eq!(v_seq["tree"], v_par["tree"], "parallel snapshot produced different tree id");
}
