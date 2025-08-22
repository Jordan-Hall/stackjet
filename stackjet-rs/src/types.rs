use serde::{Serialize, Deserialize};

pub type ObjectId = String; // format oj_<sha256>

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Identity { pub name: String, pub email: Option<String> }

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(tag="type")]
pub enum ObjectPayload {
    #[serde(rename="blob")] Blob{ id: ObjectId, encoding: String, size: u64, content: String },
    #[serde(rename="tree")] Tree{ id: ObjectId, entries: Vec<TreeEntry> },
    #[serde(rename="commit")] Commit{ id: ObjectId, parents: Vec<ObjectId>, tree: ObjectId, message: Option<String>, author: Identity, timestamp: i64 },
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct TreeEntry { pub name: String, pub r#type: String, pub id: ObjectId }

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct StoredObject<T=serde_json::Value> { pub id: ObjectId, pub r#type: String, pub size: usize, pub payload: T }

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Refs { pub head_commit: Option<ObjectId>, pub main: Option<ObjectId>, pub current_branch: Option<String>, pub branches: Option<std::collections::HashMap<String,ObjectId>> }

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct RemoteConfig { pub name: String, pub url: String }

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Remotes { pub remotes: Vec<RemoteConfig> }

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct PushPullResult { pub ok: bool, pub objects: Option<usize>, pub error: Option<String> }
