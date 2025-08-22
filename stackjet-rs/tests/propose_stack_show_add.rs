use assert_cmd::Command; use tempfile::tempdir; use std::fs;

fn run(root: &std::path::Path, args: &[&str]) -> serde_json::Value {
    let assert = Command::cargo_bin("stackjet").unwrap().current_dir(root).args(["--json"]).args(args).assert().success();
    serde_json::from_slice(&assert.get_output().stdout).unwrap()
}

#[test]
fn propose_show_and_stack_add() {
    let tmp = tempdir().unwrap(); let root = tmp.path();
    run(root, &["init"]);
    fs::write(root.join("file.txt"), "hello").unwrap();
    run(root, &["save"]);
    let created = run(root, &["propose","--action","create","--title","ShowMe"]);
    let pid = created.get("created").unwrap().get("id").unwrap().as_str().unwrap().to_string();
    let show = run(root, &["propose","--action","show","--id", &pid]);
    assert_eq!(show.get("proposal").unwrap().get("id").unwrap().as_str().unwrap(), pid);
    let stack_created = run(root, &["stack","--action","create","--name","S1"]);
    let sid = stack_created.get("created").unwrap().get("id").unwrap().as_str().unwrap().to_string();
    let updated = run(root, &["stack","--action","add","--id", &sid, "--add", &pid]);
    let items = updated.get("updated").unwrap().get("items").unwrap().as_array().unwrap();
    assert!(items.iter().any(|v| v.as_str()==Some(&pid)));
}
