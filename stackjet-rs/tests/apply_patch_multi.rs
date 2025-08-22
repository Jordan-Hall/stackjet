use assert_cmd::Command; use serde_json::Value; use std::fs; use tempfile::tempdir;

fn run(root:&std::path::Path,args:&[&str])->Value{let mut c=Command::cargo_bin("stackjet").unwrap();c.current_dir(root).arg("--json").args(args);let out=c.assert().success().get_output().stdout.clone();serde_json::from_slice(&out).unwrap()}

#[test]
fn apply_multi_hunk_and_rename_strict(){
  let tmp=tempdir().unwrap(); let root=tmp.path();
  run(root,&["init"]);
  // create two files
  fs::write(root.join("a.txt"),"line1\nkeepA\nline2\nkeepB\nline3\n").unwrap();
  fs::write(root.join("b.txt"),"alpha\nbeta\n").unwrap();
  run(root,&["stage","add","a.txt"]); run(root,&["stage","add","b.txt"]); run(root,&["commit","-m","base"]);
  // modify a.txt in two separate regions and rename b.txt -> c.txt simulated by delete+add
  fs::write(root.join("a.txt"),"line1_mod\nkeepA\nline2\nkeepB\nline3_mod\n").unwrap();
  // rename: delete b.txt create c.txt with slight mod
  fs::remove_file(root.join("b.txt")).unwrap();
  fs::write(root.join("c.txt"),"alpha\nbetaX\n").unwrap();
  // produce repo diff git-style (includes both files)
  let patch_json=run(root,&["diff","--git-style"]);
  let patch = patch_json.get("patch").unwrap().as_str().unwrap();
  // revert changes manually: restore originals
  fs::write(root.join("a.txt"),"line1\nkeepA\nline2\nkeepB\nline3\n").unwrap();
  fs::remove_file(root.join("c.txt")).unwrap();
  fs::write(root.join("b.txt"),"alpha\nbeta\n").unwrap();
  // apply patch in strict mode
  let mut cmd=Command::cargo_bin("stackjet").unwrap();
  let out=cmd.current_dir(root).arg("--json").arg("apply").arg("--strict").write_stdin(patch).assert().success().get_output().stdout.clone();
  let applied: Value = serde_json::from_slice(&out).unwrap();
  assert!(applied.get("applied").unwrap().as_array().unwrap().iter().filter(|e| e.get("ok").unwrap().as_bool().unwrap()).count()>=1);
  // Validate modifications present and rename simulation applied
  let a_final = fs::read_to_string(root.join("a.txt")).unwrap();
  assert!(a_final.contains("line1_mod"));
  assert!(a_final.contains("line3_mod"));
  // Deletion of b.txt and creation of c.txt (patch may reflect as modify/delete/add); ensure c.txt exists with betaX
  let c_final = fs::read_to_string(root.join("c.txt")).unwrap();
  assert!(c_final.contains("betaX"));
}
