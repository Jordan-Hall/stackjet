use std::process::Command; use tempfile::tempdir; use std::fs;

fn run(repo: &std::path::Path, args: &[&str]) -> serde_json::Value { let out = Command::new(env!("CARGO_BIN_EXE_stackjet")).current_dir(repo).args(["--json"]).args(args).output().unwrap(); if !out.status.success() { panic!("stderr: {}\nstdout: {}", String::from_utf8_lossy(&out.stderr), String::from_utf8_lossy(&out.stdout)); } serde_json::from_slice(&out.stdout).unwrap() }

#[test]
fn graph_build_edges() {
    let td = tempdir().unwrap(); let root = td.path();
    run(root, &["init"]);
    // create simple ts files
    fs::write(root.join("a.ts"), "import {foo} from './b';\nexport const x=1;\n").unwrap();
    fs::write(root.join("b.ts"), "export const foo=2;\n").unwrap();
    run(root, &["commit", "-m", "base"]);
    let g = run(root, &["graph-build"]);
    assert!(g["ok"].as_bool().unwrap());
    let edges = g["edges"].as_array().unwrap();
    assert!(edges.iter().any(|e| e["from"].as_str()==Some("a.ts") && e["to"].as_str()==Some("b.ts")));
}
