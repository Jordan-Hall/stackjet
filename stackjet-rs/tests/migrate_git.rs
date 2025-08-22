use assert_cmd::Command; use serde_json::Value; use serial_test::serial; use std::fs; use std::process::Command as Proc;

fn stackjet() -> Command { let mut c = Command::cargo_bin("stackjet").unwrap(); c.arg("--json"); c }

fn git(args:&[&str], cwd:&std::path::Path) { let status = Proc::new("git").current_dir(cwd).args(args).status().expect("git run"); assert!(status.success(), "git {:?} failed", args); }

#[test]
#[serial]
fn migrate_git_full_and_limited() {
    let tmp = tempfile::tempdir().unwrap(); let src = tmp.path().join("srcgit"); let dst = tmp.path().join("dstsj");
    fs::create_dir_all(&src).unwrap(); fs::create_dir_all(&dst).unwrap();
    // init git repo with 3 commits
    git(&["init","-q"], &src);
    // user config for commits (avoid global requirement)
    git(&["config","user.name","Test"], &src); git(&["config","user.email","test@example.com"], &src);
    fs::write(src.join("file.txt"), "one\n").unwrap(); git(&["add","file.txt"], &src); git(&["commit","-m","c1"], &src);
    fs::write(src.join("file.txt"), "one\ntwo\n").unwrap(); git(&["add","file.txt"], &src); git(&["commit","-m","c2"], &src);
    fs::write(src.join("file.txt"), "one\ntwo\nthree\n" ).unwrap(); git(&["add","file.txt"], &src); git(&["commit","-m","c3"], &src);

    // init destination stackjet repo
    std::env::set_current_dir(&dst).unwrap();
    stackjet().arg("init").assert().success();

    // full migration (no limit)
    let out = stackjet().args(["migrate-git", src.to_string_lossy().as_ref()]).assert().success().get_output().stdout.clone();
    let v: Value = serde_json::from_slice(&out).unwrap();
    assert!(v.get("ok").and_then(|o| o.as_bool()).unwrap());
    let imported = v.get("imported").and_then(|i| i.as_u64()).unwrap();
    assert!(imported >= 3, "expected at least 3 commits imported, got {}", imported);
    // head commit present
    let head = v.get("head").and_then(|h| h.as_str()).unwrap(); assert!(!head.is_empty());

    // limited migration (fresh repo)
    let dst2 = tmp.path().join("dstsj2"); fs::create_dir_all(&dst2).unwrap(); std::env::set_current_dir(&dst2).unwrap(); stackjet().arg("init").assert().success();
    let out2 = stackjet().args(["migrate-git", src.to_string_lossy().as_ref(), "--limit","2"]).assert().success().get_output().stdout.clone();
    let v2: Value = serde_json::from_slice(&out2).unwrap();
    assert!(v2.get("ok").and_then(|o| o.as_bool()).unwrap());
    let imported2 = v2.get("imported").and_then(|i| i.as_u64()).unwrap();
    assert_eq!(imported2, 2, "limit=2 should import exactly 2 commits");
}
