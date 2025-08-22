use assert_cmd::Command; use tempfile::tempdir; use serde_json::Value; use std::fs;

fn run(root: &std::path::Path, args: &[&str], extra_env: Option<(&str,&str)>) -> Value { let mut cmd = Command::cargo_bin("stackjet").unwrap(); cmd.current_dir(root).args(["--json"]).args(args); if let Some((k,v))=extra_env { cmd.env(k,v); } let assert = cmd.assert().success(); serde_json::from_slice(&assert.get_output().stdout).unwrap() }

#[test]
fn mcp_custom_provider_list_and_run() {
    let tmp = tempdir().unwrap(); let root = tmp.path();
    run(root, &["init"], None);
    let provider_file = root.join("providers.json");
    let json = serde_json::json!({"providers":[{"id":"custom","tools":[{"name":"echo2","description":"Alt echo"}]}]});
    fs::write(&provider_file, serde_json::to_vec_pretty(&json).unwrap()).unwrap();
    let listed = run(root, &["mcp","--action","list","--file", provider_file.to_str().unwrap()], None);
    assert!(listed["providers"].as_array().unwrap().iter().any(|p| p.get("id").and_then(|s| s.as_str())==Some("custom")));
    let result = run(root, &["mcp","--action","run","--provider","custom","--tool","echo2","--file", provider_file.to_str().unwrap()], Some(("STACKJET_MCP_INPUT","hello")));
    assert_eq!(result["result"].as_str().unwrap(), "hello");
}
