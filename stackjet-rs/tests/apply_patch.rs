use assert_cmd::Command; use serde_json::Value; use std::fs;

fn run(root:&std::path::Path,args:&[&str])->Value{let mut c=Command::cargo_bin("stackjet").unwrap();c.current_dir(root).arg("--json").args(args);let out=c.assert().success().get_output().stdout.clone();serde_json::from_slice(&out).unwrap()}

#[test]
fn generate_and_apply_patch(){
  let tmp=tempfile::tempdir().unwrap(); let root=tmp.path();
  run(root,&["init"]);
  fs::write(root.join("demo.txt"),"one\n").unwrap();
  run(root,&["stage","add","demo.txt"]); run(root,&["commit","-m","init"]);
  // modify file
  fs::write(root.join("demo.txt"),"one\ntwo\nthree\n").unwrap();
  // generate git-style patch vs HEAD
  let patch_json=run(root,&["diff","--path","demo.txt","--git-style","--summary"]);
  let patch = patch_json.get("patch").unwrap().as_str().unwrap().to_string();
  // revert file to original
  fs::write(root.join("demo.txt"),"one\n").unwrap();
  // apply patch via stdin
  let mut cmd=Command::cargo_bin("stackjet").unwrap();
  let out=cmd.current_dir(root).arg("--json").arg("apply").write_stdin(patch).assert().success().get_output().stdout.clone();
  let applied: Value = serde_json::from_slice(&out).unwrap();
  assert!(applied.get("applied").unwrap().as_array().unwrap().iter().any(|e| e.get("ok").unwrap().as_bool().unwrap()));
  // ensure file now has added lines
  let final_contents = fs::read_to_string(root.join("demo.txt")).unwrap();
  assert!(final_contents.contains("two"));
}
