//! Semantic decoders for CAESAR II neutral-file blocks:
//! - Element `-1.0101` carry-forward properties (`OD`, `WT`, `Insul`, `Corr`, `T1..T3`, `P1`)
//! - `BEND` (3 rows)
//! - `RIGID` (1 row, field 1 = rigid weight)
//! - `RESTRANT` (24 rows = 6 slots x 4 lines with `NODE`, `TYPE`, `STIFFNESS`, `GAP`, `FRICTION`, `CNODE`, cosines)
//! - `SIF&TEES` (10 rows v11 / 14 rows v14, row 1 field 1 = node, field 2 = raw SIF/Tee code)
//! - `MISCEL_1` Spring Hangers (`CONTROL.NOHGRS` + dual-layout validated `IHGRNODE`)

use crate::fixed_width::{
    is_missing_sentinel, parse_glued_floats, parse_ints_strict, DEFAULT_LINEAR_STIFFNESS,
};
use crate::parser::AuxBlock;
use crate::rules::{ceil_div, rrmat_line_count, ControlCounts, MISCEL_EXECUTION_OPTION_LINES};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ResolvedElementProps {
    pub diameter: Option<f64>,
    pub wall_thickness: Option<f64>,
    pub insulation_thickness: Option<f64>,
    pub corrosion_allowance: Option<f64>,
    pub temperature1: Option<f64>,
    pub temperature2: Option<f64>,
    pub temperature3: Option<f64>,
    pub pressure1: Option<f64>,
}

pub fn resolve_carry_forward(raw_el_arrays: &[Vec<f64>]) -> Vec<ResolvedElementProps> {
    let mut carry = ResolvedElementProps::default();
    let mut out = Vec::with_capacity(raw_el_arrays.len());

    for vals in raw_el_arrays {
        let update = |slot: &mut Option<f64>, idx: usize| {
            if let Some(&v) = vals.get(idx) {
                if !is_missing_sentinel(v) {
                    *slot = Some(v);
                }
            }
        };

        update(&mut carry.diameter, 5);
        update(&mut carry.wall_thickness, 6);
        update(&mut carry.insulation_thickness, 7);
        update(&mut carry.corrosion_allowance, 8);
        update(&mut carry.temperature1, 9);
        update(&mut carry.temperature2, 10);
        update(&mut carry.temperature3, 11);
        update(&mut carry.pressure1, 18);

        out.push(carry.clone());
    }

    out
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DecodedRigid {
    pub weight: f64,
    pub extra_values: Vec<f64>,
}

impl DecodedRigid {
    pub fn from_block(block: &AuxBlock) -> Option<Self> {
        let vals: Vec<f64> = block
            .raw_lines
            .iter()
            .flat_map(|l| parse_glued_floats(l))
            .collect();
        let &weight = vals.first()?;
        Some(Self {
            weight,
            extra_values: vals[1..].to_vec(),
        })
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DecodedSifTeeSlot {
    pub slot_index: usize,
    pub node: i32,
    /// Raw field 2 integer/float code (e.g. `3 -> 5` at node `70 -> 20070` in `CII_COMPARE_EXPECTED.json`).
    pub raw_code: f64,
    pub remaining_row1: Vec<f64>,
}

/// Decodes up to 2 active node slots inside a `SIF&TEES` block:
/// - v11 (10 rows): slot 1 starts at row 0, slot 2 starts at row 5
/// - v14 (14 rows): slot 1 starts at row 0, slot 2 starts at row 7
pub fn decode_sif_tee_block(block: &AuxBlock) -> Vec<DecodedSifTeeSlot> {
    let n = block.raw_lines.len();
    let starts: Vec<usize> = if n >= 10 {
        vec![0, n / 2]
    } else if n > 0 {
        vec![0]
    } else {
        Vec::new()
    };

    let mut slots = Vec::new();
    for (slot_index, start_row) in starts.into_iter().enumerate() {
        let Some(line) = block.raw_lines.get(start_row) else {
            continue;
        };
        let vals = parse_glued_floats(line);
        if vals.len() < 2 {
            continue;
        }
        let raw_node = vals[0];
        if is_missing_sentinel(raw_node) || raw_node <= 0.0 {
            continue;
        }
        slots.push(DecodedSifTeeSlot {
            slot_index,
            node: raw_node.round() as i32,
            raw_code: vals[1],
            remaining_row1: vals[2..].to_vec(),
        });
    }
    slots
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DecodedBend {
    pub radius: f64,
    pub type_code: f64,
    pub angle1: f64,
    pub node1: i32,
    pub angle2: f64,
    pub node2: i32,
    pub angle3: f64,
    pub node3: i32,
    pub num_miter: f64,
    pub fitting_thickness: f64,
    pub kfactor: f64,
}

impl DecodedBend {
    pub fn from_block(block: &AuxBlock) -> Option<Self> {
        let vals: Vec<f64> = block
            .raw_lines
            .iter()
            .flat_map(|l| parse_glued_floats(l))
            .collect();
        if vals.len() < 8 {
            return None;
        }
        let get = |i: usize| vals.get(i).copied().unwrap_or(0.0);
        let node = |i: usize| {
            let v = get(i);
            if is_missing_sentinel(v) || v <= 0.0 {
                0
            } else {
                v.round() as i32
            }
        };
        Some(Self {
            radius: get(0),
            type_code: get(1),
            angle1: get(2),
            node1: node(3),
            angle2: get(4),
            node2: node(5),
            angle3: get(6),
            node3: node(7),
            num_miter: get(8),
            fitting_thickness: get(9),
            kfactor: get(10),
        })
    }

    pub fn intermediate_nodes(&self) -> Vec<i32> {
        [self.node1, self.node2, self.node3]
            .into_iter()
            .filter(|&n| n > 0)
            .collect()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DecodedRestraintSlot {
    pub slot_index: usize,
    pub node: i32,
    pub type_code: f64,
    pub stiffness: f64,
    pub is_default_rigid_stiffness: bool,
    pub gap: f64,
    pub friction: f64,
    pub connecting_node: i32,
    pub xcos: f64,
    pub ycos: f64,
    pub zcos: f64,
}

pub fn decode_restraint_block(block: &AuxBlock) -> Vec<DecodedRestraintSlot> {
    let mut slots = Vec::new();
    for (slot_index, chunk) in block.raw_lines.chunks(4).enumerate() {
        let vals: Vec<f64> = chunk.iter().flat_map(|l| parse_glued_floats(l)).collect();
        if vals.is_empty() {
            continue;
        }
        let raw_node = vals[0];
        if is_missing_sentinel(raw_node) || raw_node <= 0.0 {
            continue;
        }
        let get = |i: usize| vals.get(i).copied().unwrap_or(0.0);
        let stiffness = get(2);
        let raw_cnode = get(5);
        let connecting_node = if is_missing_sentinel(raw_cnode) || raw_cnode <= 0.0 {
            0
        } else {
            raw_cnode.round() as i32
        };

        slots.push(DecodedRestraintSlot {
            slot_index,
            node: raw_node.round() as i32,
            type_code: get(1),
            stiffness,
            is_default_rigid_stiffness: (stiffness - DEFAULT_LINEAR_STIFFNESS).abs() < 1e7
                || is_missing_sentinel(stiffness),
            gap: get(3),
            friction: get(4),
            connecting_node,
            xcos: get(6),
            ycos: get(7),
            zcos: get(8),
        });
    }
    slots
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum HangerLayout {
    None,
    SynchronizerIhgrNodeFirst,
    PackedPrefixFallback,
    Unresolved,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct HangerInventory {
    pub declared_count: usize,
    pub layout: Option<HangerLayout>,
    pub hanger_nodes: Vec<i32>,
    pub count_by_node: BTreeMap<i32, usize>,
}

/// Extracts spring hanger node presence from `#$ MISCEL_1` using the exact dual-layout rules
/// validated by `cii-writer2-benchmark-hanger-oracle.js`:
/// - `rrmat_rows = ceil_div(numelt, 6)`
/// - `nozzle_rows = numnoz * 4`
/// - `prefix_rows = rrmat_rows + nozzle_rows`
/// - Primary layout (`CAESAR_SYNCHRONIZER_IHGRNODE_FIRST`): `IHGRNODE` rows begin at `prefix_rows + 2`
/// - Fallback layout: packed integer rows directly at `prefix_rows`
pub fn parse_miscel1_hangers(
    miscel_rows: &[String],
    control: &ControlCounts,
    valid_model_nodes: Option<&std::collections::BTreeSet<i32>>,
) -> HangerInventory {
    if control.nohgrs == 0 {
        let expected =
            rrmat_line_count(control.numelt) + control.numnoz * 4 + MISCEL_EXECUTION_OPTION_LINES;
        return HangerInventory {
            declared_count: 0,
            layout: Some(if miscel_rows.len() == expected {
                HangerLayout::None
            } else {
                HangerLayout::Unresolved
            }),
            hanger_nodes: Vec::new(),
            count_by_node: BTreeMap::new(),
        };
    }

    let rrmat_rows = rrmat_line_count(control.numelt);
    let nozzle_rows = control.numnoz * 4;
    let prefix_rows = rrmat_rows + nozzle_rows;
    let packed_rows = ceil_div(control.nohgrs, 6);

    let try_extract = |start_row: usize| -> Option<Vec<i32>> {
        if start_row + packed_rows + MISCEL_EXECUTION_OPTION_LINES > miscel_rows.len() {
            return None;
        }
        let mut nodes = Vec::new();
        for idx in 0..packed_rows {
            let line = &miscel_rows[start_row + idx];
            let ints = parse_ints_strict(line)?;
            for v in ints {
                if v > 0 {
                    nodes.push(v as i32);
                }
            }
        }
        if nodes.len() != control.nohgrs {
            return None;
        }
        if let Some(known) = valid_model_nodes {
            if !known.is_empty() && !nodes.iter().all(|n| known.contains(n)) {
                return None;
            }
        }
        Some(nodes)
    };

    let (layout, hanger_nodes) = match (try_extract(prefix_rows + 2), try_extract(prefix_rows)) {
        (Some(a), Some(b)) if a != b => (HangerLayout::Unresolved, Vec::new()),
        (Some(a), _) => (HangerLayout::SynchronizerIhgrNodeFirst, a),
        (None, Some(b)) => (HangerLayout::PackedPrefixFallback, b),
        _ => (HangerLayout::Unresolved, Vec::new()),
    };

    let mut count_by_node = BTreeMap::new();
    for &n in &hanger_nodes {
        *count_by_node.entry(n).or_insert(0) += 1;
    }

    HangerInventory {
        declared_count: control.nohgrs,
        layout: Some(layout),
        hanger_nodes,
        count_by_node,
    }
}
