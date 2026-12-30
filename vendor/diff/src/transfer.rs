//! Read-only observation plan. No writer is implemented or qualified in 0.5.1.
//! Mapping confidence and engineering field authority are deliberately distinct.
use crate::compare::{AuxPointerDiff, DiffStatus, FullCompareReport};
use crate::rules::{AuxKind, CiiProfile};
use crate::scoring::ConfidenceBand;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum TransferGate {
    AutoReady,
    ManualReviewRequired,
    Blocked,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransferAction {
    pub scope: String,
    pub family: String,
    pub source_ref: String,
    pub target_ref: String,
    pub confidence: ConfidenceBand,
    pub gate: TransferGate,
    pub rationale: Vec<String>,
    pub field_summary: Vec<String>,
    /// Observed comparison operation; NOT an instruction to copy/write either way.
    pub observed_operation: String,
    pub evidence: Value,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransferPlan {
    pub schema_version: String,
    pub source_text_sha256: String,
    pub target_text_sha256: String,
    pub direction_status: String,
    pub write_authority: String,
    pub global_blockers: Vec<String>,
    pub auto_ready_count: usize,
    pub manual_review_count: usize,
    pub blocked_count: usize,
    pub actions: Vec<TransferAction>,
}
fn observed(d: DiffStatus) -> String {
    match d {
        DiffStatus::Added => "TARGET_HAS_ADDITIONAL_RECORD",
        DiffStatus::Removed => "TARGET_LACKS_SOURCE_RECORD",
        DiffStatus::Modified => "SOURCE_TARGET_RECORD_DIFFERS",
        DiffStatus::UnresolvedCorrespondence => "CORRESPONDENCE_UNRESOLVED",
        _ => "DIAGNOSTIC_ONLY",
    }
    .into()
}
fn observed_block(block: &AuxPointerDiff) -> bool {
    matches!(
        block.status,
        DiffStatus::Added
            | DiffStatus::Removed
            | DiffStatus::Modified
            | DiffStatus::UnresolvedCorrespondence
    )
}
fn pointer_key(p: &AuxPointerDiff) -> String {
    match p.status {
        DiffStatus::Removed => format!(
            "{:?}|REMOVE|{:?}|{:?}",
            p.kind, p.source_element_a, p.pointer_a
        ),
        DiffStatus::Added => format!(
            "{:?}|ADD|{:?}|{:?}",
            p.kind, p.source_element_b, p.pointer_b
        ),
        _ => format!(
            "{:?}|{:?}|{:?}|{:?}|{:?}|{:?}",
            p.kind, p.source_element_a, p.source_element_b, p.pointer_a, p.pointer_b, p.status
        ),
    }
}
fn pointer_summary(pd: &AuxPointerDiff) -> Vec<String> {
    let mut v: Vec<_> = pd
        .row_diffs
        .iter()
        .map(|r| format!("{}: {} -> {}", r.field, r.value_a, r.value_b))
        .collect();
    if v.is_empty() {
        v.push(format!(
            "{}: source pointer {:?} at {:?}; target pointer {:?} at {:?}",
            observed(pd.status),
            pd.pointer_a,
            pd.source_element_a,
            pd.pointer_b,
            pd.source_element_b
        ));
    }
    v
}

pub fn build_transfer_plan(report: &FullCompareReport) -> TransferPlan {
    let mut blockers = Vec::new();
    if !report.validation_a.as_ref().is_some_and(|v| v.ok)
        || !report.validation_b.as_ref().is_some_and(|v| v.ok)
    {
        blockers.push("INPUT_VALIDATION_FAILED_OR_NOT_PROVIDED".into());
    }
    if report.profile_a != CiiProfile::V11 || report.profile_b != CiiProfile::V11 {
        blockers.push("PROFILE_NOT_QUALIFIED_FOR_REVIEW".into());
    }
    blockers.extend(report.comparison_issues.iter().cloned());
    if !report.mapping.ambiguities.is_empty() {
        blockers.push("UNRESOLVED_MAPPING_OR_FRAME_CONFLICT".into());
    }
    if !report.mapping.unmapped_a.is_empty()
        || !report.mapping.unmapped_b.is_empty()
        || report.summary.elements_unresolved > 0
    {
        blockers.push("INCOMPLETE_CORRESPONDENCE".into());
    }
    let gate = |conf: ConfidenceBand, known: bool| {
        if blockers.is_empty()
            && known
            && matches!(conf, ConfidenceBand::High | ConfidenceBand::Medium)
        {
            TransferGate::ManualReviewRequired
        } else {
            TransferGate::Blocked
        }
    };
    let mut actions = Vec::new();
    let mut canonical_names = BTreeSet::new();
    let mut pointer_actions: BTreeMap<String, TransferAction> = BTreeMap::new();
    for nd in &report.node_diffs {
        let (Some(na), Some(nb)) = (nd.node_id_a, nd.node_id_b) else {
            continue;
        };
        for td in &nd.topology_diffs {
            let is_name = td.field.starts_with("NODENAME");
            if is_name || td.field.starts_with("HANGER_") {
                if is_name {
                    canonical_names.insert(na);
                }
                let known = is_name || td.field == "HANGER_PRESENCE";
                actions.push(TransferAction{scope:"NODE".into(),family:td.field.clone(),source_ref:na.to_string(),target_ref:nb.to_string(),confidence:nd.confidence,gate:gate(nd.confidence,known),rationale:nd.confidence_reasons.clone(),field_summary:vec![format!("{} -> {}",td.value_a,td.value_b)],observed_operation:"SOURCE_TARGET_FIELD_DIFFERS".into(),evidence:json!({"field":td.field,"source_value":td.value_a,"target_value":td.value_b,"source_name_owners":nd.name_owners_a,"target_name_owners":nd.name_owners_b})});
            }
        }
        for pd in &nd.pointer_diffs {
            if !observed_block(pd) {
                continue;
            }
            // Two node views of one owner pointer are a single observation.
            let k = pointer_key(pd);
            let known =
                pd.kind == AuxKind::Restrant && pd.status != DiffStatus::UnresolvedCorrespondence;
            let next_gate = gate(nd.confidence, known);
            if let Some(a) = pointer_actions.get_mut(&k) {
                if next_gate == TransferGate::Blocked {
                    a.gate = TransferGate::Blocked;
                }
                if let Some(nodes) = a.evidence["node_pairs"].as_array_mut() {
                    nodes.push(json!([na, nb]));
                }
            } else {
                pointer_actions.insert(k,TransferAction{scope:"OWNER_POINTER".into(),family:pd.kind.section_name().into(),source_ref:na.to_string(),target_ref:nb.to_string(),confidence:nd.confidence,gate:next_gate,rationale:nd.confidence_reasons.clone(),field_summary:pointer_summary(pd),observed_operation:observed(pd.status),evidence:json!({"pointer_receipt":pd,"node_pairs":[[na,nb]],"role":pd.role,"unresolved_raw_semantics":pd.kind!=AuxKind::Restrant})});
            }
        }
    }
    for ed in &report.element_diffs {
        let (Some(fa), Some(ta), Some(fb), Some(tb)) =
            (ed.from_node_a, ed.to_node_a, ed.from_node_b, ed.to_node_b)
        else {
            continue;
        };
        if ed.status != DiffStatus::Modified {
            continue;
        }
        let properties: Vec<_> = ed
            .property_diffs
            .iter()
            .filter(|p| {
                if p.field == "NODENAME_FROM" {
                    !canonical_names.contains(&fa)
                } else if p.field == "NODENAME_TO" {
                    !canonical_names.contains(&ta)
                } else {
                    true
                }
            })
            .collect();
        if !properties.is_empty() {
            actions.push(TransferAction{scope:"ELEMENT".into(),family:"ELEMENT_PROPERTIES".into(),source_ref:format!("{fa}-{ta}"),target_ref:format!("{fb}-{tb}"),confidence:ed.confidence,gate:TransferGate::Blocked,rationale:vec!["GENERIC_ELEMENT_PROPERTY_WRITER_NOT_QUALIFIED".into()],field_summary:properties.iter().map(|p|format!("{}: {} -> {}",p.field,p.value_a,p.value_b)).collect(),observed_operation:"SOURCE_TARGET_FIELD_DIFFERS".into(),evidence:json!({"source_index":ed.index_a,"target_index":ed.index_b,"occurrence":ed.occurrence,"orientation":ed.orientation,"properties":properties})});
        }
        for pd in &ed.aux_diffs {
            if !observed_block(pd) {
                continue;
            }
            let k = pointer_key(pd);
            if let Some(a) = pointer_actions.get_mut(&k) {
                a.evidence["source_element_index"] = json!(ed.index_a);
                a.evidence["target_element_index"] = json!(ed.index_b);
                a.evidence["mapped_owner_source"] = json!([fa, ta]);
                a.evidence["mapped_owner_target"] = json!([fb, tb]);
                a.evidence["occurrence"] = json!(ed.occurrence);
                if gate(ed.confidence, pd.kind == AuxKind::Restrant) == TransferGate::Blocked {
                    a.gate = TransferGate::Blocked;
                }
            } else {
                pointer_actions.insert(k,TransferAction{scope:"OWNER_POINTER".into(),family:pd.kind.section_name().into(),source_ref:format!("{fa}-{ta}"),target_ref:format!("{fb}-{tb}"),confidence:ed.confidence,gate:TransferGate::Blocked,rationale:vec!["OWNER_BLOCK_WRITER_NOT_QUALIFIED".into()],field_summary:pointer_summary(pd),observed_operation:observed(pd.status),evidence:json!({"pointer_receipt":pd,"source_element_index":ed.index_a,"target_element_index":ed.index_b,"occurrence":ed.occurrence})});
            }
        }
    }
    actions.extend(pointer_actions.into_values());
    let manual_review_count = actions
        .iter()
        .filter(|x| x.gate == TransferGate::ManualReviewRequired)
        .count();
    let blocked_count = actions.len() - manual_review_count;
    TransferPlan {
        schema_version: "cii-observation-plan/v0.5.1".into(),
        source_text_sha256: report.source_text_sha256.clone(),
        target_text_sha256: report.target_text_sha256.clone(),
        direction_status: "SOURCE_VS_TARGET_OBSERVATION_ONLY; WRITE_DIRECTION_NOT_AUTHORIZED"
            .into(),
        write_authority: "HOLD_READ_ONLY_NO_WRITER".into(),
        global_blockers: blockers,
        auto_ready_count: 0,
        manual_review_count,
        blocked_count,
        actions,
    }
}
