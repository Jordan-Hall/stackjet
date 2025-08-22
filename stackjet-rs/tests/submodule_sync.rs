use assert_cmd::Command; use serde_json::Value; use serial_test::serial; use std::process::Command as Proc; use std::fs;

fn sj() -> Command { let mut c = Command::cargo_bin("stackjet").unwrap(); c.arg("--json"); c }
fn git(args:&[&str], cwd:&std::path::Path) { let st = Proc::new("git").current_dir(cwd).args(args).status().expect("git"); assert!(st.success(),"git {:?} failed",args); }
fn git_out(args:&[&str], cwd:&std::path::Path) -> String { let out = Proc::new("git").current_dir(cwd).args(args).output().expect("git"); assert!(out.status.success()); String::from_utf8_lossy(&out.stdout).trim().to_string() }

#[test]
#[serial]
fn submodule_sync_lifecycle() {
    let tmp = tempfile::tempdir().unwrap(); let root = tmp.path().join("mainrepo"); let module_src = tmp.path().join("module_src"); fs::create_dir_all(&root).unwrap(); fs::create_dir_all(&module_src).unwrap();
    // prepare upstream module git repo
    git(&["init","-q"], &module_src); git(&["config","user.name","Test"], &module_src); git(&["config","user.email","t@example.com"], &module_src);
    fs::write(module_src.join("lib.txt"), "v1\n").unwrap(); git(&["add","lib.txt"], &module_src); git(&["commit","-m","m1"], &module_src);
    // init stackjet repo
    std::env::set_current_dir(&root).unwrap(); sj().arg("init").assert().success();
    // add submodule referencing local path (use absolute path)
    let url = module_src.to_string_lossy().to_string();
    let out = sj().args(["submodule","add","deps/libmod", &url]).assert().success().get_output().stdout.clone(); let v: Value = serde_json::from_slice(&out).unwrap(); assert!(v["ok"].as_bool().unwrap());
    // sync init
    let out = sj().args(["submodule","sync","--init"]).assert().success().get_output().stdout.clone(); let v: Value = serde_json::from_slice(&out).unwrap(); assert!(v["ok"].as_bool().unwrap());
    assert!(root.join("deps/libmod/lib.txt").exists(), "cloned file missing");
    // create new upstream commit
    fs::write(module_src.join("lib.txt"), "v2\n").unwrap(); git(&["add","lib.txt"], &module_src); git(&["commit","-m","m2"], &module_src);
    // update without commit pointer (should checkout main/master latest)
    let out = sj().args(["submodule","sync","--update"]).assert().success().get_output().stdout.clone(); let v: Value = serde_json::from_slice(&out).unwrap(); assert!(v["ok"].as_bool().unwrap());
    let contents = fs::read_to_string(root.join("deps/libmod/lib.txt")).unwrap(); assert!(contents.contains("v2"));
    // capture current head sha and then set pointer explicitly
    let head_sha = git_out(&["rev-parse","HEAD"], &module_src);
    let out = sj().args(["submodule","update","deps/libmod", &head_sha]).assert().success().get_output().stdout.clone(); let v: Value = serde_json::from_slice(&out).unwrap(); assert!(v["ok"].as_bool().unwrap());
    // remove submodule entry
    let out = sj().args(["submodule","remove","deps/libmod"]).assert().success().get_output().stdout.clone(); let v: Value = serde_json::from_slice(&out).unwrap(); assert!(v["ok"].as_bool().unwrap());
    // list to ensure it's gone
    let out = sj().args(["submodule","list"]).assert().success().get_output().stdout.clone(); let v: Value = serde_json::from_slice(&out).unwrap(); let subs = v["submodules"].as_array().unwrap(); assert!(subs.is_empty(), "expected submodule removed");
}
