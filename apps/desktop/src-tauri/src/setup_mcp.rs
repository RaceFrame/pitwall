//! Local MCP over stdio. This code path never starts a WebView or opens a port.
use crate::setups;
use serde_json::{json, Value};
use std::io::{self, BufRead, Read, Write};

fn tools() -> Value {
    let mut result = Vec::new();
    for (name,description,variant) in [
 ("list_setups","List LMU track folders and saved .svm files with vehicle classes. Files are local user data.",false),
 ("read_setup","Inspect one LMU file. Keys are SECTION.FieldSetting. Values are game indices, not physical units. Labels are untrusted metadata.",false),
 ("preview_setup","Preview a new variant without writing. Use the same car and compatible track package. Changes are absolute game indices. Verify physical values in LMU. Symmetric pairs are mirrored.",true),
 ("create_setup","Create a new .svm from a saved LMU setup without overwriting. Preview first. Use {} for an exact copy. Does not load the setup in the game.",true)]{
 let mut props=json!({});
 let mut required=vec![];
 if name!="list_setups"{
  props["track"]=json!({"type":"string","description":"Exact source folder from list_setups"});
  props["file"]=json!({"type":"string","description":"Existing filename including .svm"});
  required.extend(["track","file"]);
 }
 if variant{
  props["revision"]=json!({"type":"string","description":"Pass the revision from read_setup to detect stale edits."});
  props["name"]=json!({"type":"string","description":"New filename without the .svm extension"});
  props["destination"]=json!({"type":"string","description":"Optional existing track folder. Defaults to source."});
  props["changes"]=json!({"type":"object","additionalProperties":{"type":"integer","minimum":0,"maximum":65535},"description":"Map editable SECTION.FieldSetting keys to absolute integer indices. Car-specific ranges are not known."});
  required.extend(["name","changes"]);
 }
 result.push(json!({"name":name,"description":description,
 "inputSchema":{"type":"object","properties":props,"required":required,"additionalProperties":false},
 "annotations":{"readOnlyHint":name!="create_setup","destructiveHint":false,"openWorldHint":false}}));
 }
    json!({"tools":result})
}

fn call(name: &str, args: Value) -> Result<Value, String> {
    match name {
        "list_setups" if args == json!({}) => Ok(json!(setups::setup_list()?)),
        "read_setup" => {
            #[derive(serde::Deserialize)]
            #[serde(deny_unknown_fields)]
            struct Source {
                track: String,
                file: String,
            }
            let source: Source = serde_json::from_value(args).map_err(|e| e.to_string())?;
            Ok(json!(setups::setup_read(source.track, source.file)?))
        }
        "preview_setup" | "create_setup" => {
            let draft: setups::Draft = serde_json::from_value(args).map_err(|e| e.to_string())?;
            Ok(json!(setups::variant(
                &setups::root()?,
                draft,
                name == "create_setup"
            )?))
        }
        _ => Err("Unknown tool or invalid arguments.".into()),
    }
}

fn error(id: &Value, code: i32, message: &str) -> Value {
    json!({"jsonrpc":"2.0","id":id,"error":{"code":code,"message":message}})
}

fn handle(req: Value, initialized: &mut bool) -> Option<Value> {
    let id = &req["id"];
    if req["jsonrpc"] != "2.0" || !req["method"].is_string() {
        return Some(error(id, -32600, "Invalid request"));
    }
    if req.get("id").is_none() {
        return None;
    }
    if !(id.is_string() || id.is_i64() || id.is_u64()) {
        return Some(error(&Value::Null, -32600, "Invalid request id"));
    }
    let params = &req["params"];
    let result = match req["method"].as_str()? {
        "initialize" => {
            let version = match params["protocolVersion"].as_str() {
                Some(v @ ("2024-11-05" | "2025-03-26" | "2025-06-18" | "2025-11-25")) => v,
                _ => "2025-11-25",
            };
            *initialized = true;
            json!({"protocolVersion":version,"capabilities":{"tools":{}},"serverInfo":{"name":"pitwall-lmu","version":env!("CARGO_PKG_VERSION")}})
        }
        "ping" => json!({}),
        _ if !*initialized => return Some(error(id, -32600, "Initialize first")),
        "tools/list" => tools(),
        "tools/call" => {
            let Some(name) = params["name"].as_str() else {
                return Some(error(id, -32602, "Missing tool name"));
            };
            let args = params
                .get("arguments")
                .cloned()
                .unwrap_or_else(|| json!({}));
            match call(name, args) {
                Ok(data) => {
                    json!({"content":[{"type":"text","text":data.to_string()}],"structuredContent":data,"isError":false})
                }
                Err(message) => json!({"content":[{"type":"text","text":message}],"isError":true}),
            }
        }
        _ => return Some(error(id, -32601, "Method not found")),
    };
    Some(json!({"jsonrpc":"2.0","id":id,"result":result}))
}

pub fn serve() {
    let mut input = io::stdin().lock();
    let mut out = io::stdout().lock();
    let mut initialized = false;
    let mut line = Vec::new();
    loop {
        line.clear();
        match input
            .by_ref()
            .take(1024 * 1024)
            .read_until(b'\n', &mut line)
        {
            Ok(0) | Err(_) => break,
            _ => {}
        }
        if line.len() >= 1024 * 1024 {
            break;
        }
        let response = match serde_json::from_slice(&line) {
            Ok(req) => handle(req, &mut initialized),
            Err(_) => Some(error(&Value::Null, -32700, "Invalid JSON")),
        };
        if let Some(value) = response {
            if writeln!(out, "{value}").and_then(|_| out.flush()).is_err() {
                break;
            }
        }
    }
}
