use assert_cmd::Command; use serde_json::Value; use std::fs;

fn run(root:&std::path::Path,args:&[&str])->Value{let mut cmd=Command::cargo_bin("stackjet").unwrap();cmd.current_dir(root).arg("--json").args(args);let out=cmd.assert().success().get_output().stdout.clone();serde_json::from_slice(&out).unwrap()}

#[test]
fn pipeline_run_and_list(){
  let tmp=tempfile::tempdir().unwrap(); let root=tmp.path();
  run(root,&["init"]);
  fs::write(root.join("Cargo.toml"),"[package]\nname='demo'\nversion='0.1.0'\nedition='2021'\n").unwrap();
  // create minimal main.rs to satisfy cargo detection; not actually building
  std::fs::create_dir_all(root.join("src")).unwrap();
  fs::write(root.join("src/main.rs"),"fn main(){}\n").unwrap();
  let run_res=run(root,&["pipeline","--action","run"]);
  assert!(run_res.get("run").is_some());
  let list=run(root,&["pipeline","--action","list"]);
  let runs=list.get("runs").unwrap().as_array().unwrap();
  assert!(runs.len()>=1);
}
