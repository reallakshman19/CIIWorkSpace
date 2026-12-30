//! Node-mapping-driven Element-wise and Node pointer-wise diff engine
//! with confidence bands, dual-field `NODENAME`, semantic `RIGID` / `SIF&TEES` / `RESTRANT`,
//! and `MISCEL_1` Spring Hanger presence comparison.

use crate::fixed_width::{is_missing_sentinel, parse_glued_floats};
use crate::mapping::{build_node_mapping, MappingOptions, MatchMethod, NodeMappingResult};
use crate::parser::{
    AuxBlock, CiiModel, ElementRecord, NodeAttachmentRole, NodeNameOwner, NodePointerRef,
    NodeRecord,
};
use crate::rules::{AuxKind, CiiProfile, ValidationReport};
use crate::scoring::{evaluate_match_score, ConfidenceBand};
use crate::semantic::{decode_restraint_block, decode_sif_tee_block, DecodedBend, DecodedRigid};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompareOptions {
    #[serde(default = "default_tol")]
    pub float_tol: f64,
    /// Distinct configurable location-reporting resolution in mm (raw mapping
    /// distances are retained even below this threshold).
    #[serde(default = "default_location_tol")]
    pub location_change_tol_mm: f64,
    #[serde(default = "default_true")]
    pub ignore_pointer_reindex_only: bool,
    #[serde(default = "default_true")]
    pub ignore_node_renumber_only: bool,
    #[serde(default = "default_true")]
    pub allow_reversed_elements: bool,
    #[serde(default)]
    pub ignore_reversed_orientation_only: bool,
    #[serde(default = "default_true")]
    pub compare_resolved_carry_forward: bool,
    /// Reports propagated 3D location changes at mapped nodes (e.g., `205 -> 20205` moved > 25 mm).
    #[serde(default = "default_true")]
    pub compare_propagated_coords: bool,
    #[serde(default)]
    pub mapping: MappingOptions,
}

fn default_tol() -> f64 {
    1e-4
}

fn default_location_tol() -> f64 {
    0.25
}

fn default_true() -> bool {
    true
}

impl Default for CompareOptions {
    fn default() -> Self {
        Self {
            float_tol: default_tol(),
            location_change_tol_mm: default_location_tol(),
            ignore_pointer_reindex_only: true,
            ignore_node_renumber_only: true,
            allow_reversed_elements: true,
            ignore_reversed_orientation_only: false,
            compare_resolved_carry_forward: true,
            compare_propagated_coords: true,
            mapping: MappingOptions::default(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum DiffStatus {
    Unchanged,
    Added,
    Removed,
    Modified,
    PointerReindexedOnly,
    RenumberedOnly,
    ReversedOrientationOnly,
    UnresolvedCorrespondence,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ElementOrientation {
    Forward,
    Reversed,
    Unmapped,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FieldDiff {
    pub field: String,
    pub value_a: String,
    pub value_b: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuxPointerDiff {
    pub kind: AuxKind,
    pub role: Option<NodeAttachmentRole>,
    pub source_element_a: Option<(i32, i32)>,
    pub source_element_b: Option<(i32, i32)>,
    pub status: DiffStatus,
    pub pointer_a: Option<usize>,
    pub pointer_b: Option<usize>,
    pub row_diffs: Vec<FieldDiff>,
    /// Exact raw block rows and pointer custody for review only; no write authority.
    pub source_block_rows: Option<Vec<String>>,
    pub target_block_rows: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ElementDiff {
    pub from_node_a: Option<i32>,
    pub to_node_a: Option<i32>,
    pub from_node_b: Option<i32>,
    pub to_node_b: Option<i32>,
    pub orientation: ElementOrientation,
    pub occurrence: usize,
    pub confidence: ConfidenceBand,
    pub confidence_reasons: Vec<String>,
    pub status: DiffStatus,
    pub index_a: Option<usize>,
    pub index_b: Option<usize>,
    pub property_diffs: Vec<FieldDiff>,
    pub aux_diffs: Vec<AuxPointerDiff>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NodeDiff {
    pub node_id_a: Option<i32>,
    pub node_id_b: Option<i32>,
    pub mapping_method: Option<MatchMethod>,
    pub confidence: ConfidenceBand,
    pub confidence_reasons: Vec<String>,
    pub coord_delta_mm: Option<f64>,
    pub name_owners_a: Vec<NodeNameOwner>,
    pub name_owners_b: Vec<NodeNameOwner>,
    pub status: DiffStatus,
    pub topology_diffs: Vec<FieldDiff>,
    pub pointer_diffs: Vec<AuxPointerDiff>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiffSummary {
    pub elements_total_a: usize,
    pub elements_total_b: usize,
    pub elements_added: usize,
    pub elements_removed: usize,
    pub elements_modified: usize,
    pub elements_unresolved: usize,
    pub elements_reindexed_only: usize,
    pub elements_renumbered_only: usize,
    pub elements_reversed_only: usize,
    pub nodes_total_a: usize,
    pub nodes_total_b: usize,
    pub nodes_added: usize,
    pub nodes_removed: usize,
    pub nodes_modified: usize,
    pub nodes_unresolved: usize,
    pub nodes_reindexed_only: usize,
    pub nodes_renumbered_only: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FullCompareReport {
    pub source_text_sha256: String,
    pub target_text_sha256: String,
    pub comparison_issues: Vec<String>,
    /// This release is read-only: correspondence is never writer permission.
    pub transfer_authorized: bool,
    pub profile_a: CiiProfile,
    pub profile_b: CiiProfile,
    pub validation_a: Option<ValidationReport>,
    pub validation_b: Option<ValidationReport>,
    pub mapping: NodeMappingResult,
    pub summary: DiffSummary,
    pub element_diffs: Vec<ElementDiff>,
    pub node_diffs: Vec<NodeDiff>,
}

fn el_field_name(idx: usize) -> String {
    match idx {
        0 => "FROM_NODE".into(),
        1 => "TO_NODE".into(),
        2 => "DELTA_X".into(),
        3 => "DELTA_Y".into(),
        4 => "DELTA_Z".into(),
        5 => "OUTSIDE_DIAMETER".into(),
        6 => "WALL_THICKNESS".into(),
        7 => "INSULATION_THICKNESS".into(),
        8 => "CORROSION_ALLOWANCE".into(),
        9..=17 => format!("TEMP_{}", idx - 8),
        18..=26 => format!("PRESSURE_{}", idx - 17),
        27 => "ELASTIC_MODULUS_COLD".into(),
        28 => "POISSON_RATIO".into(),
        29 => "PIPE_DENSITY".into(),
        30 => "INSULATION_DENSITY".into(),
        31 => "FLUID_DENSITY".into(),
        32 => "MINUS_MILL_TOL".into(),
        33 => "PLUS_MILL_TOL".into(),
        34 => "SEAM_WELD".into(),
        35 => "HYDRO_PRESSURE".into(),
        36..=44 => format!("ELASTIC_MODULUS_HOT_{}", idx - 35),
        _ => format!("EL_{idx}"),
    }
}

#[inline]
fn floats_differ(a: f64, b: f64, tol: f64) -> bool {
    (a - b).abs() > tol
}

fn push_f64_diff(diffs: &mut Vec<FieldDiff>, label: &str, a: f64, b: f64, tol: f64) {
    if floats_differ(a, b, tol) {
        diffs.push(FieldDiff {
            field: label.to_string(),
            value_a: format!("{a}"),
            value_b: format!("{b}"),
        });
    }
}

fn push_opt_f64_diff(
    diffs: &mut Vec<FieldDiff>,
    label: &str,
    a: Option<f64>,
    b: Option<f64>,
    tol: f64,
) {
    match (a, b) {
        (Some(va), Some(vb)) => push_f64_diff(diffs, label, va, vb, tol),
        (None, None) => {}
        _ => diffs.push(FieldDiff {
            field: label.to_string(),
            value_a: a.map(|v| format!("{v}")).unwrap_or_else(|| "NONE".into()),
            value_b: b.map(|v| format!("{v}")).unwrap_or_else(|| "NONE".into()),
        }),
    }
}

fn mapped_node_matches(
    na: i32,
    nb: i32,
    mapping: &NodeMappingResult,
    ignore_renumber: bool,
) -> (bool, bool) {
    if na == 0 && nb == 0 {
        return (true, false);
    }
    if let Some(expected_b) = mapping.map_a_to_b(na) {
        if expected_b == nb {
            return if na == nb || ignore_renumber {
                (true, na != nb)
            } else {
                (false, true)
            };
        }
    }
    (false, false)
}

fn semantic_rigid_diffs(a: &AuxBlock, b: &AuxBlock, tol: f64) -> Option<(Vec<FieldDiff>, bool)> {
    let ra = DecodedRigid::from_block(a)?;
    let rb = DecodedRigid::from_block(b)?;
    let mut diffs = Vec::new();
    push_f64_diff(&mut diffs, "RIGID.WEIGHT", ra.weight, rb.weight, tol);
    let max_ex = ra.extra_values.len().max(rb.extra_values.len());
    for i in 0..max_ex {
        let va = ra.extra_values.get(i).copied().unwrap_or(0.0);
        let vb = rb.extra_values.get(i).copied().unwrap_or(0.0);
        push_f64_diff(&mut diffs, &format!("RIGID.FIELD_{}", i + 2), va, vb, tol);
    }
    Some((diffs, false))
}

fn semantic_sif_diffs(
    a: &AuxBlock,
    b: &AuxBlock,
    mapping: &NodeMappingResult,
    opts: &CompareOptions,
) -> Option<(Vec<FieldDiff>, bool)> {
    let sa = decode_sif_tee_block(a);
    let sb = decode_sif_tee_block(b);
    if sa.is_empty() && sb.is_empty() {
        return None;
    }
    let mut diffs = Vec::new();
    let mut any_ren = false;
    let occupied: BTreeSet<usize> = sa.iter().chain(&sb).map(|s| s.slot_index).collect();
    for idx in occupied {
        let slot_label = if idx == 0 {
            "SIF&TEES".to_string()
        } else {
            format!("SIF&TEES[slot {}]", idx + 1)
        };
        match (
            sa.iter().find(|x| x.slot_index == idx),
            sb.iter().find(|x| x.slot_index == idx),
        ) {
            (Some(ra), Some(rb)) => {
                let (eq_n, ren_n) =
                    mapped_node_matches(ra.node, rb.node, mapping, opts.ignore_node_renumber_only);
                any_ren |= ren_n;
                if !eq_n {
                    diffs.push(FieldDiff {
                        field: format!("{slot_label}.NODE"),
                        value_a: ra.node.to_string(),
                        value_b: rb.node.to_string(),
                    });
                }
                push_f64_diff(
                    &mut diffs,
                    &format!("{slot_label}.RAW_CODE"),
                    ra.raw_code,
                    rb.raw_code,
                    opts.float_tol,
                );
                let max_rem = ra.remaining_row1.len().max(rb.remaining_row1.len());
                for i in 0..max_rem {
                    let va = ra.remaining_row1.get(i).copied().unwrap_or(0.0);
                    let vb = rb.remaining_row1.get(i).copied().unwrap_or(0.0);
                    push_f64_diff(
                        &mut diffs,
                        &format!("{slot_label}.ROW1_F{}", i + 3),
                        va,
                        vb,
                        opts.float_tol,
                    );
                }
            }
            (Some(ra), None) => diffs.push(FieldDiff {
                field: slot_label,
                value_a: format!("node={} code={}", ra.node, ra.raw_code),
                value_b: "REMOVED".into(),
            }),
            (None, Some(rb)) => diffs.push(FieldDiff {
                field: slot_label,
                value_a: "NONE".into(),
                value_b: format!("node={} code={}", rb.node, rb.raw_code),
            }),
            (None, None) => {}
        }
    }

    // Compare secondary non-header rows within each slot
    let half_a = if a.raw_lines.len() >= 10 {
        a.raw_lines.len() / 2
    } else {
        usize::MAX
    };
    let max_rows = a.raw_lines.len().max(b.raw_lines.len());
    for r in 1..max_rows {
        if r == half_a {
            continue; // Already semantically decoded as slot 2 header
        }
        let la = a.raw_lines.get(r).map(|s| s.trim()).unwrap_or("");
        let lb = b.raw_lines.get(r).map(|s| s.trim()).unwrap_or("");
        if la == lb {
            continue;
        }
        let fa = parse_glued_floats(la);
        let fb = parse_glued_floats(lb);
        let same = !fa.is_empty()
            && fa.len() == fb.len()
            && fa
                .iter()
                .zip(&fb)
                .all(|(&x, &y)| !floats_differ(x, y, opts.float_tol));
        if !same {
            diffs.push(FieldDiff {
                field: format!("SIF&TEES[row {}]", r + 1),
                value_a: la.to_string(),
                value_b: lb.to_string(),
            });
        }
    }
    Some((diffs, any_ren))
}

fn semantic_bend_diffs(
    a: &AuxBlock,
    b: &AuxBlock,
    mapping: &NodeMappingResult,
    opts: &CompareOptions,
) -> Option<(Vec<FieldDiff>, bool)> {
    let ba = DecodedBend::from_block(a)?;
    let bb = DecodedBend::from_block(b)?;
    let tol = opts.float_tol;
    let mut diffs = Vec::new();
    let mut any_renumbered = false;

    push_f64_diff(&mut diffs, "BEND.RADIUS", ba.radius, bb.radius, tol);
    push_f64_diff(
        &mut diffs,
        "BEND.TYPE_CODE",
        ba.type_code,
        bb.type_code,
        tol,
    );
    push_f64_diff(&mut diffs, "BEND.ANGLE1", ba.angle1, bb.angle1, tol);
    let (eq1, ren1) =
        mapped_node_matches(ba.node1, bb.node1, mapping, opts.ignore_node_renumber_only);
    any_renumbered |= ren1;
    if !eq1 {
        diffs.push(FieldDiff {
            field: "BEND.NODE1".into(),
            value_a: ba.node1.to_string(),
            value_b: bb.node1.to_string(),
        });
    }
    push_f64_diff(&mut diffs, "BEND.ANGLE2", ba.angle2, bb.angle2, tol);
    let (eq2, ren2) =
        mapped_node_matches(ba.node2, bb.node2, mapping, opts.ignore_node_renumber_only);
    any_renumbered |= ren2;
    if !eq2 {
        diffs.push(FieldDiff {
            field: "BEND.NODE2".into(),
            value_a: ba.node2.to_string(),
            value_b: bb.node2.to_string(),
        });
    }
    push_f64_diff(&mut diffs, "BEND.ANGLE3", ba.angle3, bb.angle3, tol);
    let (eq3, ren3) =
        mapped_node_matches(ba.node3, bb.node3, mapping, opts.ignore_node_renumber_only);
    any_renumbered |= ren3;
    if !eq3 {
        diffs.push(FieldDiff {
            field: "BEND.NODE3".into(),
            value_a: ba.node3.to_string(),
            value_b: bb.node3.to_string(),
        });
    }
    push_f64_diff(
        &mut diffs,
        "BEND.NUM_MITER",
        ba.num_miter,
        bb.num_miter,
        tol,
    );
    push_f64_diff(
        &mut diffs,
        "BEND.FITTING_THICKNESS",
        ba.fitting_thickness,
        bb.fitting_thickness,
        tol,
    );
    push_f64_diff(&mut diffs, "BEND.KFACTOR", ba.kfactor, bb.kfactor, tol);
    Some((diffs, any_renumbered))
}

fn semantic_restraint_diffs(
    a: &AuxBlock,
    b: &AuxBlock,
    mapping: &NodeMappingResult,
    opts: &CompareOptions,
) -> (Vec<FieldDiff>, bool) {
    let sa = decode_restraint_block(a);
    let sb = decode_restraint_block(b);
    let tol = opts.float_tol;
    let mut diffs = Vec::new();
    let mut any_renumbered = false;
    let occupied: BTreeSet<usize> = sa.iter().chain(&sb).map(|s| s.slot_index).collect();
    for idx in occupied {
        let prefix = format!("RESTRANT[slot {}]", idx + 1);
        match (
            sa.iter().find(|x| x.slot_index == idx),
            sb.iter().find(|x| x.slot_index == idx),
        ) {
            (Some(ra), Some(rb)) => {
                let (eq_n, ren_n) =
                    mapped_node_matches(ra.node, rb.node, mapping, opts.ignore_node_renumber_only);
                any_renumbered |= ren_n;
                if !eq_n {
                    diffs.push(FieldDiff {
                        field: format!("{prefix}.NODE"),
                        value_a: ra.node.to_string(),
                        value_b: rb.node.to_string(),
                    });
                }
                push_f64_diff(
                    &mut diffs,
                    &format!("{prefix}.TYPE_CODE"),
                    ra.type_code,
                    rb.type_code,
                    tol,
                );
                if !(ra.is_default_rigid_stiffness && rb.is_default_rigid_stiffness) {
                    push_f64_diff(
                        &mut diffs,
                        &format!("{prefix}.STIFFNESS"),
                        ra.stiffness,
                        rb.stiffness,
                        tol,
                    );
                }
                push_f64_diff(&mut diffs, &format!("{prefix}.GAP"), ra.gap, rb.gap, tol);
                push_f64_diff(
                    &mut diffs,
                    &format!("{prefix}.FRICTION"),
                    ra.friction,
                    rb.friction,
                    tol,
                );
                let (eq_c, ren_c) = mapped_node_matches(
                    ra.connecting_node,
                    rb.connecting_node,
                    mapping,
                    opts.ignore_node_renumber_only,
                );
                any_renumbered |= ren_c;
                if !eq_c {
                    diffs.push(FieldDiff {
                        field: format!("{prefix}.CNODE"),
                        value_a: ra.connecting_node.to_string(),
                        value_b: rb.connecting_node.to_string(),
                    });
                }
                push_f64_diff(&mut diffs, &format!("{prefix}.XCOS"), ra.xcos, rb.xcos, tol);
                push_f64_diff(&mut diffs, &format!("{prefix}.YCOS"), ra.ycos, rb.ycos, tol);
                push_f64_diff(&mut diffs, &format!("{prefix}.ZCOS"), ra.zcos, rb.zcos, tol);
            }
            (Some(ra), None) => diffs.push(FieldDiff {
                field: prefix,
                value_a: format!(
                    "node={} type={} cnode={}",
                    ra.node, ra.type_code, ra.connecting_node
                ),
                value_b: "REMOVED".into(),
            }),
            (None, Some(rb)) => diffs.push(FieldDiff {
                field: prefix,
                value_a: "NONE".into(),
                value_b: format!(
                    "node={} type={} cnode={}",
                    rb.node, rb.type_code, rb.connecting_node
                ),
            }),
            (None, None) => {}
        }
    }

    (diffs, any_renumbered)
}

fn row_has_leading_node_id(kind: AuxKind, row_idx: usize) -> bool {
    match kind {
        AuxKind::Displmnt | AuxKind::Forcmnt => row_idx == 0 || row_idx == 10,
        AuxKind::SifTees | AuxKind::Flanges | AuxKind::Equipmnt => row_idx == 0,
        _ => false,
    }
}

fn raw_row_diffs(
    kind: AuxKind,
    a: &AuxBlock,
    b: &AuxBlock,
    mapping: &NodeMappingResult,
    opts: &CompareOptions,
) -> (Vec<FieldDiff>, bool) {
    let mut row_diffs = Vec::new();
    let mut any_renumbered = false;
    let max_rows = a.raw_lines.len().max(b.raw_lines.len());

    for r in 0..max_rows {
        let la = a.raw_lines.get(r).map(|s| s.trim()).unwrap_or("");
        let lb = b.raw_lines.get(r).map(|s| s.trim()).unwrap_or("");
        if la == lb {
            continue;
        }
        let fa = parse_glued_floats(la);
        let fb = parse_glued_floats(lb);

        let mut row_equivalent = !fa.is_empty() && fa.len() == fb.len();
        if row_equivalent {
            for (col, (&x, &y)) in fa.iter().zip(&fb).enumerate() {
                if col == 0 && row_has_leading_node_id(kind, r) {
                    let na = x.round() as i32;
                    let nb = y.round() as i32;
                    let (eq, ren) =
                        mapped_node_matches(na, nb, mapping, opts.ignore_node_renumber_only);
                    any_renumbered |= ren;
                    if !eq {
                        row_equivalent = false;
                        break;
                    }
                } else if floats_differ(x, y, opts.float_tol) {
                    row_equivalent = false;
                    break;
                }
            }
        }

        if !row_equivalent {
            row_diffs.push(FieldDiff {
                field: format!("{}[row {}]", kind.section_name(), r + 1),
                value_a: la.to_string(),
                value_b: lb.to_string(),
            });
        }
    }

    (row_diffs, any_renumbered)
}

fn diff_aux_blocks(
    kind: AuxKind,
    role: Option<NodeAttachmentRole>,
    source_element_a: Option<(i32, i32)>,
    source_element_b: Option<(i32, i32)>,
    ptr_a: Option<usize>,
    block_a: Option<&AuxBlock>,
    ptr_b: Option<usize>,
    block_b: Option<&AuxBlock>,
    mapping: &NodeMappingResult,
    opts: &CompareOptions,
) -> AuxPointerDiff {
    match (block_a, block_b) {
        (None, None) => AuxPointerDiff {
            kind,
            role,
            source_element_a,
            source_element_b,
            status: DiffStatus::Unchanged,
            pointer_a: ptr_a,
            pointer_b: ptr_b,
            row_diffs: Vec::new(),
            source_block_rows: block_a.map(|x| x.raw_lines.clone()),
            target_block_rows: block_b.map(|x| x.raw_lines.clone()),
        },
        (None, Some(_)) => AuxPointerDiff {
            kind,
            role,
            source_element_a,
            source_element_b,
            status: DiffStatus::Added,
            pointer_a: None,
            pointer_b: ptr_b,
            row_diffs: Vec::new(),
            source_block_rows: block_a.map(|x| x.raw_lines.clone()),
            target_block_rows: block_b.map(|x| x.raw_lines.clone()),
        },
        (Some(_), None) => AuxPointerDiff {
            kind,
            role,
            source_element_a,
            source_element_b,
            status: DiffStatus::Removed,
            pointer_a: ptr_a,
            pointer_b: None,
            row_diffs: Vec::new(),
            source_block_rows: block_a.map(|x| x.raw_lines.clone()),
            target_block_rows: block_b.map(|x| x.raw_lines.clone()),
        },
        (Some(a), Some(b)) => {
            let (row_diffs, any_renumbered) = match kind {
                AuxKind::Restrant => semantic_restraint_diffs(a, b, mapping, opts),
                AuxKind::Rigid => semantic_rigid_diffs(a, b, opts.float_tol)
                    .unwrap_or_else(|| raw_row_diffs(kind, a, b, mapping, opts)),
                AuxKind::SifTees => semantic_sif_diffs(a, b, mapping, opts)
                    .unwrap_or_else(|| raw_row_diffs(kind, a, b, mapping, opts)),
                AuxKind::Bend => semantic_bend_diffs(a, b, mapping, opts)
                    .unwrap_or_else(|| raw_row_diffs(kind, a, b, mapping, opts)),
                _ => raw_row_diffs(kind, a, b, mapping, opts),
            };

            let status = if !row_diffs.is_empty() {
                DiffStatus::Modified
            } else if ptr_a != ptr_b {
                DiffStatus::PointerReindexedOnly
            } else if any_renumbered && !opts.ignore_node_renumber_only {
                DiffStatus::RenumberedOnly
            } else {
                DiffStatus::Unchanged
            };

            AuxPointerDiff {
                kind,
                role,
                source_element_a,
                source_element_b,
                status,
                pointer_a: ptr_a,
                pointer_b: ptr_b,
                row_diffs,
                source_block_rows: Some(a.raw_lines.clone()),
                target_block_rows: Some(b.raw_lines.clone()),
            }
        }
    }
}

fn diff_element_pair(
    a: &CiiModel,
    b: &CiiModel,
    ea: &ElementRecord,
    eb: &ElementRecord,
    orientation: ElementOrientation,
    occurrence: usize,
    mapping: &NodeMappingResult,
    opts: &CompareOptions,
) -> Option<ElementDiff> {
    let mut property_diffs = Vec::new();
    let reversed = orientation == ElementOrientation::Reversed;
    let max_el = ea.el_values.len().max(eb.el_values.len());

    for i in 2..max_el {
        let va = ea.el_values.get(i).copied().unwrap_or(0.0);
        let raw_vb = eb.el_values.get(i).copied().unwrap_or(0.0);
        if is_missing_sentinel(va) && is_missing_sentinel(raw_vb) {
            continue;
        }
        let vb_effective = if reversed && (2..=4).contains(&i) {
            -raw_vb
        } else {
            raw_vb
        };
        if floats_differ(va, vb_effective, opts.float_tol) {
            property_diffs.push(FieldDiff {
                field: el_field_name(i),
                value_a: format!("{va}"),
                value_b: format!("{raw_vb}"),
            });
        }
    }

    if opts.compare_resolved_carry_forward {
        let check_resolved = |diffs: &mut Vec<FieldDiff>,
                              raw_idx: usize,
                              label: &str,
                              ra: Option<f64>,
                              rb: Option<f64>| {
            let raw_a = ea.el_values.get(raw_idx).copied().unwrap_or(0.0);
            let raw_b = eb.el_values.get(raw_idx).copied().unwrap_or(0.0);
            if is_missing_sentinel(raw_a) || is_missing_sentinel(raw_b) {
                push_opt_f64_diff(diffs, label, ra, rb, opts.float_tol);
            }
        };

        check_resolved(
            &mut property_diffs,
            5,
            "RESOLVED_OUTSIDE_DIAMETER",
            ea.resolved_props.diameter,
            eb.resolved_props.diameter,
        );
        check_resolved(
            &mut property_diffs,
            6,
            "RESOLVED_WALL_THICKNESS",
            ea.resolved_props.wall_thickness,
            eb.resolved_props.wall_thickness,
        );
        check_resolved(
            &mut property_diffs,
            7,
            "RESOLVED_INSULATION_THICKNESS",
            ea.resolved_props.insulation_thickness,
            eb.resolved_props.insulation_thickness,
        );
        check_resolved(
            &mut property_diffs,
            8,
            "RESOLVED_CORROSION_ALLOWANCE",
            ea.resolved_props.corrosion_allowance,
            eb.resolved_props.corrosion_allowance,
        );
        check_resolved(
            &mut property_diffs,
            9,
            "RESOLVED_TEMP_1",
            ea.resolved_props.temperature1,
            eb.resolved_props.temperature1,
        );
        check_resolved(
            &mut property_diffs,
            10,
            "RESOLVED_TEMP_2",
            ea.resolved_props.temperature2,
            eb.resolved_props.temperature2,
        );
        check_resolved(
            &mut property_diffs,
            11,
            "RESOLVED_TEMP_3",
            ea.resolved_props.temperature3,
            eb.resolved_props.temperature3,
        );
        check_resolved(
            &mut property_diffs,
            18,
            "RESOLVED_PRESSURE_1",
            ea.resolved_props.pressure1,
            eb.resolved_props.pressure1,
        );
    }

    // Compare element-bound FROM/TO node names
    let b_from = if reversed {
        &eb.to_node_name
    } else {
        &eb.from_node_name
    };
    let b_to = if reversed {
        &eb.from_node_name
    } else {
        &eb.to_node_name
    };
    if &ea.from_node_name != b_from {
        property_diffs.push(FieldDiff {
            field: "NODENAME_FROM".into(),
            value_a: ea.from_node_name.clone().unwrap_or_default(),
            value_b: b_from.clone().unwrap_or_default(),
        });
    }
    if &ea.to_node_name != b_to {
        property_diffs.push(FieldDiff {
            field: "NODENAME_TO".into(),
            value_a: ea.to_node_name.clone().unwrap_or_default(),
            value_b: b_to.clone().unwrap_or_default(),
        });
    }

    let mut aux_diffs = Vec::new();
    let mut any_aux_modified = false;
    let mut any_reindexed = false;

    for kind in AuxKind::IEL_ORDER {
        if kind == AuxKind::NodeName {
            continue;
        }
        let pa = ea.pointers.get(&kind).copied();
        let pb = eb.pointers.get(&kind).copied();
        if pa.is_none() && pb.is_none() {
            continue;
        }
        let ba = pa.and_then(|p| a.aux_blocks.get(&kind)?.get(p.saturating_sub(1)));
        let bb = pb.and_then(|p| b.aux_blocks.get(&kind)?.get(p.saturating_sub(1)));
        let d = diff_aux_blocks(
            kind,
            None,
            Some((ea.from_node, ea.to_node)),
            Some((eb.from_node, eb.to_node)),
            pa,
            ba,
            pb,
            bb,
            mapping,
            opts,
        );

        match d.status {
            DiffStatus::Modified | DiffStatus::Added | DiffStatus::Removed => {
                any_aux_modified = true;
                aux_diffs.push(d);
            }
            DiffStatus::PointerReindexedOnly => {
                any_reindexed = true;
                if !opts.ignore_pointer_reindex_only {
                    aux_diffs.push(d);
                }
            }
            DiffStatus::RenumberedOnly => {
                if !opts.ignore_node_renumber_only {
                    aux_diffs.push(d);
                }
            }
            DiffStatus::Unchanged
            | DiffStatus::ReversedOrientationOnly
            | DiffStatus::UnresolvedCorrespondence => {}
        }
    }

    let renumbered = ea.from_node != eb.from_node || ea.to_node != eb.to_node;

    let status = if !property_diffs.is_empty() || any_aux_modified {
        DiffStatus::Modified
    } else if reversed && !opts.ignore_reversed_orientation_only {
        DiffStatus::ReversedOrientationOnly
    } else if any_reindexed && !opts.ignore_pointer_reindex_only {
        DiffStatus::PointerReindexedOnly
    } else if renumbered && !opts.ignore_node_renumber_only {
        DiffStatus::RenumberedOnly
    } else {
        DiffStatus::Unchanged
    };

    if status == DiffStatus::Unchanged {
        return None;
    }

    // Compute element-level confidence from endpoint deltas + element's own OD & WT agreement
    let d_from = mapping
        .entry_for_a(ea.from_node)
        .and_then(|e| e.score.coord_delta_mm);
    let d_to = mapping
        .entry_for_a(ea.to_node)
        .and_then(|e| e.score.coord_delta_mm);
    let max_ep_delta = match (d_from, d_to) {
        (Some(x), Some(y)) => Some(x.max(y)),
        (Some(x), None) | (None, Some(x)) => Some(x),
        (None, None) => None,
    };
    let od_a: Vec<f64> = ea.resolved_props.diameter.into_iter().collect();
    let od_b: Vec<f64> = eb.resolved_props.diameter.into_iter().collect();
    let wt_a: Vec<f64> = ea.resolved_props.wall_thickness.into_iter().collect();
    let wt_b: Vec<f64> = eb.resolved_props.wall_thickness.into_iter().collect();
    let elem_score = evaluate_match_score(
        max_ep_delta,
        &od_a,
        &od_b,
        &wt_a,
        &wt_b,
        &opts.mapping.scoring,
    );

    Some(ElementDiff {
        from_node_a: Some(ea.from_node),
        to_node_a: Some(ea.to_node),
        from_node_b: Some(eb.from_node),
        to_node_b: Some(eb.to_node),
        orientation,
        occurrence,
        confidence: if [ea.from_node, ea.to_node].iter().any(|n| {
            mapping.entry_for_a(*n).is_some_and(|m| {
                matches!(
                    m.confidence,
                    ConfidenceBand::Low | ConfidenceBand::Ambiguous
                )
            })
        }) {
            ConfidenceBand::Low
        } else if elem_score.confidence == ConfidenceBand::High
            && [ea.from_node, ea.to_node].iter().any(|n| {
                mapping
                    .entry_for_a(*n)
                    .is_some_and(|m| m.confidence != ConfidenceBand::High)
            })
        {
            ConfidenceBand::Medium
        } else {
            elem_score.confidence
        },
        confidence_reasons: elem_score.reasons,
        status,
        index_a: Some(ea.index),
        index_b: Some(eb.index),
        property_diffs,
        aux_diffs,
    })
}

pub fn compare_elements_mapped(
    a: &CiiModel,
    b: &CiiModel,
    mapping: &NodeMappingResult,
    opts: &CompareOptions,
) -> Vec<ElementDiff> {
    let key = |x: i32, y: i32| {
        if opts.allow_reversed_elements && x > y {
            (y, x)
        } else {
            (x, y)
        }
    };
    let mut a_groups: BTreeMap<(i32, i32), Vec<&ElementRecord>> = BTreeMap::new();
    let mut b_groups: BTreeMap<(i32, i32), Vec<&ElementRecord>> = BTreeMap::new();
    for ea in &a.elements {
        if let (Some(x), Some(y)) = (
            mapping.map_a_to_b(ea.from_node),
            mapping.map_a_to_b(ea.to_node),
        ) {
            a_groups.entry(key(x, y)).or_default().push(ea);
        }
    }
    for eb in &b.elements {
        b_groups
            .entry(key(eb.from_node, eb.to_node))
            .or_default()
            .push(eb);
    }
    let orientation = |ea: &ElementRecord, eb: &ElementRecord| {
        if mapping.map_a_to_b(ea.from_node) == Some(eb.from_node)
            && mapping.map_a_to_b(ea.to_node) == Some(eb.to_node)
        {
            ElementOrientation::Forward
        } else {
            ElementOrientation::Reversed
        }
    };
    let mut exact_opts = opts.clone();
    exact_opts.ignore_pointer_reindex_only = true;
    exact_opts.ignore_node_renumber_only = true;
    exact_opts.ignore_reversed_orientation_only = true;
    let exact = |ea: &ElementRecord, eb: &ElementRecord| {
        diff_element_pair(a, b, ea, eb, orientation(ea, eb), 0, mapping, &exact_opts).is_none()
    };
    let mut paired: BTreeMap<usize, (&ElementRecord, ElementOrientation)> = BTreeMap::new();
    let mut matched_b = BTreeSet::new();
    for (k, ag) in &a_groups {
        let Some(bg) = b_groups.get(k) else {
            continue;
        };
        if ag.len() == 1 && bg.len() == 1 {
            paired.insert(ag[0].index, (bg[0], orientation(ag[0], bg[0])));
            matched_b.insert(bg[0].index);
            continue;
        }
        for ea in ag {
            let matches: Vec<_> = bg.iter().copied().filter(|eb| exact(ea, eb)).collect();
            if matches.len() == 1 {
                let eb = matches[0];
                if ag.iter().filter(|other| exact(other, eb)).count() == 1
                    && !matched_b.contains(&eb.index)
                {
                    paired.insert(ea.index, (eb, orientation(ea, eb)));
                    matched_b.insert(eb.index);
                }
            }
        }
    }
    let mut diffs = Vec::new();
    let mut occ = BTreeMap::new();
    for ea in &a.elements {
        let count = occ.entry((ea.from_node, ea.to_node)).or_insert(0usize);
        let occurrence = *count;
        *count += 1;
        if let Some((eb, orient)) = paired.get(&ea.index) {
            if let Some(d) = diff_element_pair(a, b, ea, eb, *orient, occurrence, mapping, opts) {
                diffs.push(d);
            }
            continue;
        }
        let mapped = match (
            mapping.map_a_to_b(ea.from_node),
            mapping.map_a_to_b(ea.to_node),
        ) {
            (Some(x), Some(y)) => Some(key(x, y)),
            _ => None,
        };
        let confirmed_absence = mapped.is_some_and(|k| !b_groups.contains_key(&k));
        diffs.push(ElementDiff {
            from_node_a: Some(ea.from_node),
            to_node_a: Some(ea.to_node),
            from_node_b: None,
            to_node_b: None,
            orientation: ElementOrientation::Unmapped,
            occurrence,
            confidence: ConfidenceBand::Low,
            confidence_reasons: vec![if confirmed_absence {
                "MAPPED_ENDPOINT_EDGE_ABSENT"
            } else {
                "UNRESOLVED_ENDPOINT_OR_PARALLEL_OWNER"
            }
            .into()],
            status: if confirmed_absence {
                DiffStatus::Removed
            } else {
                DiffStatus::UnresolvedCorrespondence
            },
            index_a: Some(ea.index),
            index_b: None,
            property_diffs: vec![],
            aux_diffs: vec![],
        });
    }
    let mut occ_b = BTreeMap::new();
    for eb in &b.elements {
        let count = occ_b.entry((eb.from_node, eb.to_node)).or_insert(0usize);
        let occurrence = *count;
        *count += 1;
        if matched_b.contains(&eb.index) {
            continue;
        }
        let confirmed_absence = mapping.b_to_a.contains_key(&eb.from_node)
            && mapping.b_to_a.contains_key(&eb.to_node)
            && !a_groups.contains_key(&key(eb.from_node, eb.to_node));
        diffs.push(ElementDiff {
            from_node_a: None,
            to_node_a: None,
            from_node_b: Some(eb.from_node),
            to_node_b: Some(eb.to_node),
            orientation: ElementOrientation::Unmapped,
            occurrence,
            confidence: ConfidenceBand::Low,
            confidence_reasons: vec![if confirmed_absence {
                "MAPPED_ENDPOINT_NEW_EDGE"
            } else {
                "UNRESOLVED_TARGET_ENDPOINT_OR_PARALLEL_OWNER"
            }
            .into()],
            status: if confirmed_absence {
                DiffStatus::Added
            } else {
                DiffStatus::UnresolvedCorrespondence
            },
            index_a: None,
            index_b: Some(eb.index),
            property_diffs: vec![],
            aux_diffs: vec![],
        });
    }
    diffs
}

fn group_node_refs(
    node: &NodeRecord,
) -> BTreeMap<(AuxKind, NodeAttachmentRole), Vec<&NodePointerRef>> {
    let mut map: BTreeMap<(AuxKind, NodeAttachmentRole), Vec<&NodePointerRef>> = BTreeMap::new();
    for r in &node.attached_aux {
        map.entry((r.kind, r.role)).or_default().push(r);
    }
    map
}

fn coords_differ_shifted(
    a: Option<[f64; 3]>,
    b: Option<[f64; 3]>,
    offset: [f64; 3],
    tol: f64,
) -> bool {
    match (a, b) {
        (None, None) => false,
        (Some(ca), Some(cb)) => (0..3).any(|i| floats_differ(ca[i] + offset[i], cb[i], tol)),
        _ => true,
    }
}

fn normalized_neighbor_set_a(
    node: &NodeRecord,
    mapping: &NodeMappingResult,
) -> BTreeSet<(bool, i32)> {
    let mut out = BTreeSet::new();
    for &(u, v) in &node.connected_elements {
        let other = if u == node.node_id { v } else { u };
        if let Some(mb) = mapping.map_a_to_b(other) {
            out.insert((true, mb));
        } else {
            out.insert((false, other));
        }
    }
    out
}

fn normalized_neighbor_set_b(node: &NodeRecord) -> BTreeSet<(bool, i32)> {
    let mut out = BTreeSet::new();
    for &(u, v) in &node.connected_elements {
        let other = if u == node.node_id { v } else { u };
        out.insert((true, other));
    }
    out
}

pub fn compare_nodes_mapped(
    a: &CiiModel,
    b: &CiiModel,
    mapping: &NodeMappingResult,
    opts: &CompareOptions,
) -> Vec<NodeDiff> {
    let mut diffs = Vec::new();
    let offset = mapping.summary.calibrated_offset_mm;

    for entry in &mapping.mappings {
        let (Some(na), Some(nb)) = (a.nodes.get(&entry.node_a), b.nodes.get(&entry.node_b)) else {
            continue;
        };

        let mut topology_diffs = Vec::new();

        if na.node_name != nb.node_name
            || na
                .name_owners
                .iter()
                .map(|x| x.name.as_str())
                .collect::<BTreeSet<_>>()
                != nb
                    .name_owners
                    .iter()
                    .map(|x| x.name.as_str())
                    .collect::<BTreeSet<_>>()
        {
            let slot_tag = na
                .node_name_slot
                .as_deref()
                .or(nb.node_name_slot.as_deref())
                .map(|s| format!("NODENAME_{s}"))
                .unwrap_or_else(|| "NODENAME".into());
            topology_diffs.push(FieldDiff {
                field: slot_tag,
                value_a: na
                    .name_owners
                    .iter()
                    .map(|x| x.name.clone())
                    .collect::<BTreeSet<_>>()
                    .into_iter()
                    .collect::<Vec<_>>()
                    .join(" | "),
                value_b: nb
                    .name_owners
                    .iter()
                    .map(|x| x.name.clone())
                    .collect::<BTreeSet<_>>()
                    .into_iter()
                    .collect::<Vec<_>>()
                    .join(" | "),
            });
        }

        // Spring Hanger presence check (`MISCEL_1` / `CONTROL.NOHGRS`)
        let hanger_known = |m: &CiiModel| {
            m.hangers
                .layout
                .is_some_and(|l| l != crate::semantic::HangerLayout::Unresolved)
                && m.hangers.hanger_nodes.len() == m.control.nohgrs
        };
        if !hanger_known(a) || !hanger_known(b) {
            if na.hanger_count > 0 || nb.hanger_count > 0 {
                topology_diffs.push(FieldDiff {
                    field: "HANGER_INVENTORY_UNRESOLVED".into(),
                    value_a: if hanger_known(a) {
                        format!("count={}", na.hanger_count)
                    } else {
                        "UNKNOWN".into()
                    },
                    value_b: if hanger_known(b) {
                        format!("count={}", nb.hanger_count)
                    } else {
                        "UNKNOWN".into()
                    },
                });
            }
        } else if na.hanger_count != nb.hanger_count {
            topology_diffs.push(FieldDiff {
                field: "HANGER_PRESENCE".into(),
                value_a: format!(
                    "present={} (count={})",
                    na.hanger_count > 0,
                    na.hanger_count
                ),
                value_b: format!(
                    "present={} (count={})",
                    nb.hanger_count > 0,
                    nb.hanger_count
                ),
            });
        }

        if coords_differ_shifted(
            na.seed_coords,
            nb.seed_coords,
            offset,
            opts.location_change_tol_mm,
        ) {
            topology_diffs.push(FieldDiff {
                field: "COORDS_SEED".into(),
                value_a: format!("{:?}", na.seed_coords),
                value_b: format!("{:?}", nb.seed_coords),
            });
        }

        if opts.compare_propagated_coords
            && coords_differ_shifted(
                na.propagated_coords,
                nb.propagated_coords,
                offset,
                opts.location_change_tol_mm,
            )
        {
            topology_diffs.push(FieldDiff {
                field: "COORDS_LOCATION".into(),
                value_a: format!("{:?}", na.propagated_coords),
                value_b: format!("{:?}", nb.propagated_coords),
            });
        }

        let nbrs_a = normalized_neighbor_set_a(na, mapping);
        let nbrs_b = normalized_neighbor_set_b(nb);
        if nbrs_a != nbrs_b {
            topology_diffs.push(FieldDiff {
                field: "CONNECTED_NEIGHBORS_MAPPED".into(),
                value_a: format!("{:?}", na.connected_elements),
                value_b: format!("{:?}", nb.connected_elements),
            });
        }

        let refs_a = group_node_refs(na);
        let refs_b = group_node_refs(nb);
        let all_groups: BTreeSet<_> = refs_a.keys().chain(refs_b.keys()).copied().collect();

        let mut pointer_diffs = Vec::new();
        let mut any_modified = false;
        let mut any_reindexed = false;

        for group_key @ (kind, role) in all_groups {
            if kind == AuxKind::NodeName {
                continue;
            }
            let list_a = refs_a.get(&group_key).map(|v| v.as_slice()).unwrap_or(&[]);
            let list_b = refs_b.get(&group_key).map(|v| v.as_slice()).unwrap_or(&[]);
            let mut pairs = Vec::new();
            let mut used = BTreeSet::new();
            for ra in list_a {
                let expected = match (
                    mapping.map_a_to_b(ra.source_element.0),
                    mapping.map_a_to_b(ra.source_element.1),
                ) {
                    (Some(x), Some(y)) => Some((x, y)),
                    _ => None,
                };
                let matches: Vec<_> = list_b
                    .iter()
                    .enumerate()
                    .filter(|(i, rb)| {
                        !used.contains(i)
                            && expected.is_some_and(|(x, y)| {
                                rb.source_element == (x, y)
                                    || (opts.allow_reversed_elements && rb.source_element == (y, x))
                            })
                    })
                    .collect();
                if matches.len() == 1 {
                    let (i, rb) = matches[0];
                    used.insert(i);
                    pairs.push((Some(*ra), Some(*rb), false));
                } else {
                    pairs.push((Some(*ra), None, matches.len() > 1 || expected.is_none()));
                }
            }
            for (i, rb) in list_b.iter().enumerate() {
                if !used.contains(&i) {
                    pairs.push((
                        None,
                        Some(*rb),
                        !mapping.b_to_a.contains_key(&rb.source_element.0)
                            || !mapping.b_to_a.contains_key(&rb.source_element.1),
                    ));
                }
            }
            for (ra, rb, unresolved) in pairs {
                let mut d = diff_aux_blocks(
                    kind,
                    Some(role),
                    ra.map(|r| r.source_element),
                    rb.map(|r| r.source_element),
                    ra.map(|r| r.pointer_index),
                    ra.and_then(|r| r.resolved_block.as_ref()),
                    rb.map(|r| r.pointer_index),
                    rb.and_then(|r| r.resolved_block.as_ref()),
                    mapping,
                    opts,
                );
                if unresolved {
                    d.status = DiffStatus::UnresolvedCorrespondence;
                }

                match d.status {
                    DiffStatus::Modified
                    | DiffStatus::Added
                    | DiffStatus::Removed
                    | DiffStatus::UnresolvedCorrespondence => {
                        any_modified = true;
                        pointer_diffs.push(d);
                    }
                    DiffStatus::PointerReindexedOnly => {
                        any_reindexed = true;
                        if !opts.ignore_pointer_reindex_only {
                            pointer_diffs.push(d);
                        }
                    }
                    DiffStatus::RenumberedOnly => {
                        if !opts.ignore_node_renumber_only {
                            pointer_diffs.push(d);
                        }
                    }
                    DiffStatus::Unchanged | DiffStatus::ReversedOrientationOnly => {}
                }
            }
        }

        let status = if !topology_diffs.is_empty() || any_modified {
            DiffStatus::Modified
        } else if any_reindexed && !opts.ignore_pointer_reindex_only {
            DiffStatus::PointerReindexedOnly
        } else if entry.renumbered && !opts.ignore_node_renumber_only {
            DiffStatus::RenumberedOnly
        } else {
            DiffStatus::Unchanged
        };

        if status != DiffStatus::Unchanged {
            diffs.push(NodeDiff {
                node_id_a: Some(entry.node_a),
                node_id_b: Some(entry.node_b),
                mapping_method: Some(entry.method),
                confidence: entry.confidence,
                confidence_reasons: entry.score.reasons.clone(),
                coord_delta_mm: entry.score.coord_delta_mm,
                name_owners_a: na.name_owners.clone(),
                name_owners_b: nb.name_owners.clone(),
                status,
                topology_diffs,
                pointer_diffs,
            });
        }
    }

    for &na in &mapping.unmapped_a {
        diffs.push(NodeDiff {
            node_id_a: Some(na),
            node_id_b: None,
            mapping_method: None,
            confidence: ConfidenceBand::Low,
            confidence_reasons: vec!["UNMAPPED_SOURCE_NODE".into()],
            coord_delta_mm: None,
            name_owners_a: a
                .nodes
                .get(&na)
                .map(|x| x.name_owners.clone())
                .unwrap_or_default(),
            name_owners_b: vec![],
            status: DiffStatus::UnresolvedCorrespondence,
            topology_diffs: Vec::new(),
            pointer_diffs: Vec::new(),
        });
    }

    for &nb in &mapping.unmapped_b {
        diffs.push(NodeDiff {
            node_id_a: None,
            node_id_b: Some(nb),
            mapping_method: None,
            confidence: ConfidenceBand::Low,
            confidence_reasons: vec!["UNMAPPED_TARGET_NODE".into()],
            coord_delta_mm: None,
            name_owners_a: vec![],
            name_owners_b: b
                .nodes
                .get(&nb)
                .map(|x| x.name_owners.clone())
                .unwrap_or_default(),
            status: DiffStatus::UnresolvedCorrespondence,
            topology_diffs: Vec::new(),
            pointer_diffs: Vec::new(),
        });
    }

    diffs
}

pub fn compare_models(
    a: &CiiModel,
    b: &CiiModel,
    opts: &CompareOptions,
    validation_a: Option<ValidationReport>,
    validation_b: Option<ValidationReport>,
) -> FullCompareReport {
    let mut comparison_issues = Vec::new();
    if a.profile != b.profile {
        comparison_issues.push("Different neutral-file profiles require qualified conversion; hold comparison authority".into());
    }
    if a.units_signature.len() != crate::rules::UNITS_TOTAL_LINES
        || b.units_signature.len() != crate::rules::UNITS_TOTAL_LINES
        || a.units_signature != b.units_signature
    {
        comparison_issues
            .push("Unit signatures differ or are incomplete; no conversion inferred".into());
    }
    if !opts.float_tol.is_finite()
        || opts.float_tol < 0.0
        || !opts.location_change_tol_mm.is_finite()
        || opts.location_change_tol_mm < 0.0
    {
        comparison_issues.push("Invalid comparison tolerances".into());
    }
    let mapping = build_node_mapping(a, b, &opts.mapping);
    let element_diffs = compare_elements_mapped(a, b, &mapping, opts);
    let node_diffs = compare_nodes_mapped(a, b, &mapping, opts);

    let summary = DiffSummary {
        elements_total_a: a.elements.len(),
        elements_total_b: b.elements.len(),
        elements_added: element_diffs
            .iter()
            .filter(|d| d.status == DiffStatus::Added)
            .count(),
        elements_removed: element_diffs
            .iter()
            .filter(|d| d.status == DiffStatus::Removed)
            .count(),
        elements_modified: element_diffs
            .iter()
            .filter(|d| d.status == DiffStatus::Modified)
            .count(),
        elements_unresolved: element_diffs
            .iter()
            .filter(|d| d.status == DiffStatus::UnresolvedCorrespondence)
            .count(),
        elements_reindexed_only: element_diffs
            .iter()
            .filter(|d| d.status == DiffStatus::PointerReindexedOnly)
            .count(),
        elements_renumbered_only: element_diffs
            .iter()
            .filter(|d| d.status == DiffStatus::RenumberedOnly)
            .count(),
        elements_reversed_only: element_diffs
            .iter()
            .filter(|d| d.status == DiffStatus::ReversedOrientationOnly)
            .count(),
        nodes_total_a: a.nodes.len(),
        nodes_total_b: b.nodes.len(),
        nodes_added: node_diffs
            .iter()
            .filter(|d| d.status == DiffStatus::Added)
            .count(),
        nodes_removed: node_diffs
            .iter()
            .filter(|d| d.status == DiffStatus::Removed)
            .count(),
        nodes_modified: node_diffs
            .iter()
            .filter(|d| d.status == DiffStatus::Modified)
            .count(),
        nodes_unresolved: node_diffs
            .iter()
            .filter(|d| d.status == DiffStatus::UnresolvedCorrespondence)
            .count(),
        nodes_reindexed_only: node_diffs
            .iter()
            .filter(|d| d.status == DiffStatus::PointerReindexedOnly)
            .count(),
        nodes_renumbered_only: node_diffs
            .iter()
            .filter(|d| d.status == DiffStatus::RenumberedOnly)
            .count(),
    };

    FullCompareReport {
        source_text_sha256: a.text_sha256.clone(),
        target_text_sha256: b.text_sha256.clone(),
        comparison_issues,
        transfer_authorized: false,
        profile_a: a.profile,
        profile_b: b.profile,
        validation_a,
        validation_b,
        mapping,
        summary,
        element_diffs,
        node_diffs,
    }
}
