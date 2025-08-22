use assert_cmd::Command;
use serde_json::Value;

fn init_repo() -> tempfile::TempDir {
    let dir = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(dir.path().join(".stackjet")).unwrap();
    std::fs::write(dir.path().join("alpha.rs"), "fn alpha(){}\n// alpha function\n").unwrap();
    std::fs::write(dir.path().join("beta.rs"), "fn beta(){}\n// beta function\n").unwrap();
    let mut rebuild = Command::cargo_bin("stackjet").unwrap();
    rebuild.current_dir(dir.path());
    rebuild.args(["--json","ai","rebuild","--dim","16"]).assert().success();
    dir
}

#[test]
fn mcp_list_includes_continue_provider() {
    let dir = init_repo();
    let mut cmd = Command::cargo_bin("stackjet").unwrap();
    cmd.current_dir(dir.path());
    let out = cmd.args(["--json","mcp","--action","list"]).assert().success().get_output().stdout.clone();
    let v: Value = serde_json::from_slice(&out).unwrap();
    assert!(v["ok"].as_bool().unwrap());
    let providers = v["providers"].as_array().unwrap();
    assert!(providers.iter().any(|p| p["id"].as_str()==Some("continue")), "continue provider missing");
}

#[test]
fn mcp_continue_ai_search_tool_works() {
    let dir = init_repo();
    let mut cmd = Command::cargo_bin("stackjet").unwrap();
    cmd.current_dir(dir.path());
    cmd.env("STACKJET_MCP_INPUT", "alpha|k=2|strategy=linear");
    let out = cmd.args(["--json","mcp","--action","run","--provider","continue","--tool","ai_search"]).assert().success().get_output().stdout.clone();
    let v: Value = serde_json::from_slice(&out).unwrap();
    assert!(v["ok"].as_bool().unwrap());
    assert_eq!(v["provider"].as_str(), Some("continue"));
    assert_eq!(v["tool"].as_str(), Some("ai_search"));
    assert!(v["hits"].as_array().map(|a| !a.is_empty()).unwrap_or(false));
    assert!(v["scores"].as_array().map(|a| !a.is_empty()).unwrap_or(false));
}
