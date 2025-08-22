use std::fs; use std::path::Path;
fn main() {
    let problematic = Path::new("tests/diff_enhanced.test.rs");
    let target = Path::new("tests/diff_enhanced_legacy.rs");
    if problematic.exists() {
        // Attempt rename; ignore errors so build proceeds even if tool can't
        let _ = fs::rename(problematic, target);
    }
}