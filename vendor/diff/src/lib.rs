//! `cii-wasm-diff` (v0.5.1) — Client-side Rust/WASM Node-Mapping & Gang-of-Pipe
//! Comparison Engine for CAESAR II neutral files (`.cii`).

pub mod compare;
pub mod fixed_width;
pub mod mapping;
pub mod parser;
pub mod rules;
pub mod scoring;
pub mod semantic;
pub mod transfer;

use compare::{compare_models, CompareOptions};
use mapping::{build_node_mapping as solve_node_mapping, MappingOptions};
use parser::parse_cii_model;
use rules::{validate_cii, CiiProfile, ControlCounts};
use serde::Serialize;
use transfer::build_transfer_plan;
use wasm_bindgen::prelude::*;

fn to_js_json<T: Serialize>(value: &T) -> Result<JsValue, JsValue> {
    // serde_json defines the stable wire format: integral Rust map keys become
    // decimal string keys in JSON objects, not invalid JS object-number keys.
    let wire = serde_json::to_value(value).map_err(|e| JsValue::from_str(&e.to_string()))?;
    let serializer = serde_wasm_bindgen::Serializer::json_compatible();
    wire.serialize(&serializer)
        .map_err(|e| JsValue::from_str(&e.to_string()))
}

#[derive(Serialize)]
struct ModelSummary {
    profile: CiiProfile,
    control: ControlCounts,
    parsed_elements: usize,
    indexed_nodes: usize,
    coord_seeds: usize,
    hanger_nodes: Vec<i32>,
}

#[wasm_bindgen]
pub fn validate_cii14(cii_text: &str) -> Result<JsValue, JsValue> {
    to_js_json(&validate_cii(cii_text, Some(CiiProfile::V14)))
}

#[wasm_bindgen]
pub fn validate_cii_auto(cii_text: &str) -> Result<JsValue, JsValue> {
    to_js_json(&validate_cii(cii_text, None))
}

#[wasm_bindgen]
pub fn parse_cii_summary(cii_text: &str) -> Result<JsValue, JsValue> {
    let model = parse_cii_model(cii_text, None).map_err(|e| JsValue::from_str(&e))?;
    let summary = ModelSummary {
        profile: model.profile,
        control: model.control,
        parsed_elements: model.elements.len(),
        indexed_nodes: model.nodes.len(),
        coord_seeds: model.coords_section.seeds.len(),
        hanger_nodes: model.hangers.hanger_nodes,
    };
    to_js_json(&summary)
}

#[wasm_bindgen]
pub fn build_node_mapping(
    cii_a: &str,
    cii_b: &str,
    mapping_options_json: Option<String>,
) -> Result<JsValue, JsValue> {
    let opts: MappingOptions = match mapping_options_json {
        Some(raw) if !raw.trim().is_empty() => {
            serde_json::from_str(&raw).map_err(|e| JsValue::from_str(&e.to_string()))?
        }
        _ => MappingOptions::default(),
    };
    opts.validate().map_err(|e| JsValue::from_str(&e))?;
    let va = validate_cii(cii_a, None);
    let vb = validate_cii(cii_b, None);
    if !va.ok || !vb.ok {
        return Err(JsValue::from_str(
            "Mapping-only API refuses unvalidated input; use compare for diagnostic disposition.",
        ));
    }
    let model_a = parse_cii_model(cii_a, None).map_err(|e| JsValue::from_str(&e))?;
    let model_b = parse_cii_model(cii_b, None).map_err(|e| JsValue::from_str(&e))?;
    if model_a.units_signature != model_b.units_signature || model_a.profile != model_b.profile {
        return Err(JsValue::from_str(
            "Mapping requires equal qualified unit/profile signatures",
        ));
    }
    to_js_json(&solve_node_mapping(&model_a, &model_b, &opts))
}

#[wasm_bindgen]
pub fn compare_cii_files(
    cii_a: &str,
    cii_b: &str,
    options_json: Option<String>,
) -> Result<JsValue, JsValue> {
    let opts: CompareOptions = match options_json {
        Some(raw) if !raw.trim().is_empty() => {
            serde_json::from_str(&raw).map_err(|e| JsValue::from_str(&e.to_string()))?
        }
        _ => CompareOptions::default(),
    };
    opts.mapping.validate().map_err(|e| JsValue::from_str(&e))?;
    if !opts.float_tol.is_finite()
        || opts.float_tol < 0.0
        || !opts.location_change_tol_mm.is_finite()
        || opts.location_change_tol_mm < 0.0
    {
        return Err(JsValue::from_str("Invalid comparison tolerances"));
    }
    let val_a = validate_cii(cii_a, None);
    let val_b = validate_cii(cii_b, None);
    let model_a = parse_cii_model(cii_a, None).map_err(|e| JsValue::from_str(&e))?;
    let model_b = parse_cii_model(cii_b, None).map_err(|e| JsValue::from_str(&e))?;
    let report = compare_models(&model_a, &model_b, &opts, Some(val_a), Some(val_b));
    to_js_json(&report)
}

#[wasm_bindgen]
pub fn build_cii_transfer_plan(
    cii_a: &str,
    cii_b: &str,
    options_json: Option<String>,
) -> Result<JsValue, JsValue> {
    let opts: CompareOptions = match options_json {
        Some(raw) if !raw.trim().is_empty() => {
            serde_json::from_str(&raw).map_err(|e| JsValue::from_str(&e.to_string()))?
        }
        _ => CompareOptions::default(),
    };
    opts.mapping.validate().map_err(|e| JsValue::from_str(&e))?;
    let va = validate_cii(cii_a, None);
    let vb = validate_cii(cii_b, None);
    let a = parse_cii_model(cii_a, None).map_err(|e| JsValue::from_str(&e))?;
    let b = parse_cii_model(cii_b, None).map_err(|e| JsValue::from_str(&e))?;
    let report = compare_models(&a, &b, &opts, Some(va), Some(vb));
    to_js_json(&build_transfer_plan(&report))
}

#[derive(Serialize)]
struct ComparisonReceipt {
    schema_version: &'static str,
    report: compare::FullCompareReport,
    transfer_plan: transfer::TransferPlan,
}
/// Single immutable read-only comparison/observation receipt; both views use
/// the exact same parsed inputs and mapping.
#[wasm_bindgen]
pub fn compare_cii_receipt(
    cii_a: &str,
    cii_b: &str,
    options_json: Option<String>,
) -> Result<JsValue, JsValue> {
    let opts: CompareOptions = match options_json {
        Some(raw) if !raw.trim().is_empty() => {
            serde_json::from_str(&raw).map_err(|e| JsValue::from_str(&e.to_string()))?
        }
        _ => CompareOptions::default(),
    };
    opts.mapping.validate().map_err(|e| JsValue::from_str(&e))?;
    if !opts.float_tol.is_finite()
        || opts.float_tol < 0.0
        || !opts.location_change_tol_mm.is_finite()
        || opts.location_change_tol_mm < 0.0
    {
        return Err(JsValue::from_str("Invalid comparison tolerances"));
    }
    let va = validate_cii(cii_a, None);
    let vb = validate_cii(cii_b, None);
    let a = parse_cii_model(cii_a, None).map_err(|e| JsValue::from_str(&e))?;
    let b = parse_cii_model(cii_b, None).map_err(|e| JsValue::from_str(&e))?;
    let report = compare_models(&a, &b, &opts, Some(va), Some(vb));
    let transfer_plan = build_transfer_plan(&report);
    to_js_json(&ComparisonReceipt {
        schema_version: "cii-compare-receipt/v0.5.1",
        report,
        transfer_plan,
    })
}
