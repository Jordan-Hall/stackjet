//! Placeholder modules for future parity features migrated from TS version.
//! Each function currently returns a not_implemented marker; to be filled in future steps.

pub fn not_impl(name: &str) -> serde_json::Value {
    serde_json::json!({"error":"not_implemented","command":name})
}
