pub mod admission;
pub mod graph;
pub mod ports;
pub mod port_inventory;
pub mod directional_connectivity;
pub mod pipe_doubling;
pub mod reducer;
pub mod intersection;
pub mod reconstruction;
pub mod diagnose;
pub mod transaction;
use wasm_bindgen::prelude::*;
use serde::Serialize;
use diagnose::{Options,inspect};
fn to_js<T:Serialize>(x:&T)->Result<JsValue,JsValue>{let value=serde_json::to_value(x).map_err(|e|JsValue::from_str(&e.to_string()))?;value.serialize(&serde_wasm_bindgen::Serializer::json_compatible()).map_err(|e|JsValue::from_str(&e.to_string()))}
fn opts(raw:Option<String>)->Result<Options,JsValue>{match raw{Some(x)if !x.trim().is_empty()=>serde_json::from_str(&x).map_err(|e|JsValue::from_str(&e.to_string())),_=>Ok(Options::default())}}
#[wasm_bindgen]pub fn validate_cii_file(text:&str)->Result<JsValue,JsValue>{to_js(&inspect(text,&Options::default()))}
#[wasm_bindgen]pub fn diagnose_cii_topology(text:&str,options_json:Option<String>)->Result<JsValue,JsValue>{to_js(&inspect(text,&opts(options_json)?))}
/// Compatibility entry point deliberately cannot mutate. Even dry_run=false returns the original.
#[wasm_bindgen]pub fn repair_cii_topology(text:&str,options_json:Option<String>)->Result<JsValue,JsValue>{
 let d=inspect(text,&opts(options_json)?);to_js(&serde_json::json!({"ok":false,"status":"HOLD_EXPLICIT_PREVIEW_REQUIRED","dry_run":true,"actions_applied":[],"inspection":d,"repaired_cii_text":text,"write_authority":"NO_AUTO_REPAIR"}))
}
#[wasm_bindgen]pub fn preview_cii_action(text:&str,options_json:Option<String>,action_id:&str)->Result<JsValue,JsValue>{to_js(&transaction::preview(text,&opts(options_json)?,action_id))}
#[wasm_bindgen]pub fn apply_cii_action(text:&str,options_json:Option<String>,action_id:&str,preview_sha256:&str,confirmed:bool)->Result<JsValue,JsValue>{to_js(&transaction::apply(text,&opts(options_json)?,action_id,preview_sha256,confirmed))}
#[wasm_bindgen]pub fn undo_cii_action(original:&str,current:&str,source_sha256:&str,post_sha256:&str)->Result<JsValue,JsValue>{to_js(&transaction::undo(original,current,source_sha256,post_sha256))}
