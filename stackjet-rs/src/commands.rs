use clap::{Subcommand, Args};

#[derive(clap::Parser, Debug)]
#[command(name="stackjet", version, about="StackJet DVCS (Rust)")]
pub struct Cli { #[arg(long)] pub json: bool, #[command(subcommand)] pub command: Command }

#[derive(Subcommand, Debug)]
pub enum Command {
    Init,
    Snapshot(SnapshotArgs),
    Commit(CommitArgs),
    Status,
    Stage(StageArgs),
    Diff(DiffArgs),
    Apply(ApplyArgs),
    Remote(RemoteArgs),
    Branch(BranchArgs),
    Log(LogArgs),
    Merge(MergeArgs),
    Tui,
    Ai(AiArgs),
    Embeddings(EmbeddingsArgs),
    Save(SaveArgs),
    GraphBuild,
    Graph,
    LoginClone(LoginCloneArgs),
    Origin(OriginArgs),
    Auth(AuthArgs),
    Mcp(McpArgs),
    Prompt(PromptArgs),
    Refs,
    Propose(ProposeArgs),
    Stack(StackArgs),
    Pipeline(PipelineArgs),
    Gc(GcArgs),
    Show(ShowArgs),
    Git(GitArgs),
    Submodule(SubmoduleArgs),
    MigrateGit(MigrateGitArgs)
    ,Intents(IntentsArgs)
    ,Version
}

#[derive(Args, Debug)]
pub struct CommitArgs { #[arg(long, short='m')] pub message: Option<String> }

#[derive(Args, Debug)]
pub struct SnapshotArgs { #[arg(long, default_value_t=false)] pub parallel: bool }

#[derive(Args, Debug)]
pub struct DiffArgs {
    #[arg(long)] pub from_commit: Option<String>,
    #[arg(long)] pub to_commit: Option<String>,
    #[arg(long)] pub path: Option<String>,
    #[arg(long, default_value_t=3)] pub context: usize,
    #[arg(long, default_value_t=false)] pub summary: bool,
    #[arg(long, default_value_t=false)] pub stat: bool,
    #[arg(long, default_value_t=false)] pub unified: bool,
    #[arg(long, default_value_t=false)] pub detect_renames: bool,
    #[arg(long, default_value_t=false)] pub ignore_whitespace: bool,
    #[arg(long, default_value_t=false)] pub git_style: bool,
    #[arg(long, default_value_t=false)] pub name_only: bool,
    #[arg(long, default_value_t=false)] pub name_status: bool
}

#[derive(Args, Debug)]
pub struct ApplyArgs { #[arg(long)] pub file: Option<String>, #[arg(long, default_value_t=false)] pub strict: bool }

#[derive(Args, Debug)]
pub struct StageArgs { #[command(subcommand)] pub sub: StageSub }

#[derive(Subcommand, Debug)]
pub enum StageSub { Add{ file: String }, Reset{ file: String }, List, Clear }

#[derive(Args, Debug)]
pub struct RemoteArgs { #[command(subcommand)] pub sub: RemoteSub }

#[derive(Subcommand, Debug)]
pub enum RemoteSub { Push{ #[arg(long)] origin: Option<String> }, Pull{ #[arg(long)] origin: Option<String> }, List, Add{ name: String, url: String }, Remove { name: String } }
// Extend later: remote add/remove

#[derive(Args, Debug)]
pub struct BranchArgs { #[command(subcommand)] pub sub: BranchSub }

#[derive(Subcommand, Debug)]
pub enum BranchSub { Create { name: String }, Switch { name: String }, Delete { name: String }, List }

#[derive(Args, Debug)]
pub struct LogArgs { #[arg(long)] pub limit: Option<usize>, #[arg(long, default_value_t=false)] pub full_graph: bool }

#[derive(Args, Debug)]
pub struct MergeArgs { pub branch: Option<String>, #[arg(long)] pub r#continue: bool, #[arg(long)] pub abort: bool }

#[derive(Args, Debug)]
pub struct AiArgs {
    #[arg(long)] pub model: Option<String>,
    #[arg(long)] pub cmd: Option<String>,
    #[command(subcommand)] pub sub: AiSub
}

#[derive(Subcommand, Debug)]
pub enum AiSub {
    Index,
    Embeddings { #[arg(long, default_value_t=32)] dim: usize },
    Search { query: String, #[arg(long, default_value_t=5)] k: usize, #[arg(long, default_value="linear")] strategy: String, #[arg(long, default_value_t=16)] buckets: usize },
    Graph,
    Ask { question: String, #[arg(long, default_value_t=5)] k: usize },
    Chat { prompt: Vec<String>, #[arg(long)] system: Option<String> },
    Intent { text: Vec<String> },
    Rebuild { #[arg(long, default_value_t=32)] dim: usize }, // rebuild all AI assets (index, embeddings with dim)
    Context { file: String, #[arg(long, default_value_t=10)] symbols: usize, #[arg(long, default_value_t=32)] dim: usize, #[arg(long, default_value_t=5)] k: usize }
}

#[derive(Args, Debug)]
pub struct EmbeddingsArgs { #[arg(long, default_value_t=32)] pub dim: usize }

#[derive(Args, Debug)]
pub struct SaveArgs { #[arg(long)] pub message: Option<String> }

#[derive(Args, Debug)]
pub struct LoginCloneArgs { #[arg(long)] pub url: Option<String> }

#[derive(Args, Debug)]
pub struct OriginArgs { #[arg(long)] pub set: Option<String> }

#[derive(Args, Debug)]
pub struct AuthArgs { #[arg(long)] pub token: Option<String> }

#[derive(Args, Debug)]
pub struct McpArgs { #[arg(long)] pub action: Option<String>, #[arg(long)] pub tool: Option<String>, #[arg(long)] pub provider: Option<String>, #[arg(long)] pub file: Option<String> }

#[derive(Args, Debug)]
pub struct PromptArgs { pub text: Vec<String> }

#[derive(Args, Debug)]
pub struct ProposeArgs { #[arg(long)] pub title: Option<String>, #[arg(long)] pub base: Option<String>, #[arg(long)] pub head: Option<String>, #[arg(long)] pub id: Option<String>, #[arg(long)] pub action: Option<String> }

#[derive(Args, Debug)]
pub struct StackArgs { #[arg(long)] pub name: Option<String>, #[arg(long)] pub add: Option<String>, #[arg(long)] pub id: Option<String>, #[arg(long)] pub action: Option<String> }

#[derive(Args, Debug)]
pub struct PipelineArgs { #[arg(long)] pub action: Option<String> }

#[derive(Args, Debug)]
pub struct GcArgs { #[arg(long, default_value_t=false)] pub dry_run: bool }

#[derive(Args, Debug)]
pub struct ShowArgs { pub id: Option<String>, #[arg(long, default_value_t=false)] pub payload_only: bool, #[arg(long, default_value_t=false)] pub raw: bool }

#[derive(Args, Debug)]
pub struct GitArgs { pub args: Vec<String> }

#[derive(Args, Debug)]
pub struct SubmoduleArgs { #[command(subcommand)] pub sub: SubmoduleSub }

#[derive(Subcommand, Debug)]
pub enum SubmoduleSub {
    Add { path: String, url: String, #[arg(long)] commit: Option<String> },
    List,
    Show { path: String },
    Remove { path: String },
    Update { path: String, commit: Option<String> },
    Sync { #[arg(long, default_value_t=false)] init: bool, #[arg(long, default_value_t=false)] update: bool }
}

#[derive(Args, Debug)]
pub struct MigrateGitArgs { pub path: String, #[arg(long)] pub limit: Option<usize> }

#[derive(Args, Debug)]
pub struct IntentsArgs { #[arg(long)] pub limit: Option<usize> }
