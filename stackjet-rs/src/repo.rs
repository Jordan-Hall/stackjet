use anyhow::Result;
use crate::store::RepoPaths;

pub fn init_repo(paths: &RepoPaths) -> Result<()> {
    std::fs::create_dir_all(&paths.objects)?;
    std::fs::create_dir_all(&paths.meta)?;
    Ok(())
}
