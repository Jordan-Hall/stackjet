pub fn output(json: bool, v: serde_json::Value) { if json { println!("{}", serde_json::to_string_pretty(&v).unwrap()); } else { println!("{}", v); } }
