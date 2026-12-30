//! Full CAESAR II neutral-file parser:
//! - Fixed-width auxiliary block slicer (preserving blanks per `cii14_section_rules.py`)
//! - Dual-field 53-char `#$ NODENAME` (`from_name [2..28]`, `to_name [28..53]`)
//! - `#$ MISCEL_1` Spring Hanger inventory (`CONTROL.NOHGRS` + `IHGRNODE`)
//! - `#$ COORDS` seed parser + physical BFS 3D coordinate propagator
//! - 15-line `#$ ELEMENTS` parser with `-1.0101` carry-forward and deterministic Node Index

use crate::fixed_width::{
    is_missing_sentinel, parse_fixed_ints, parse_fixed_numbers, parse_glued_floats,
    parse_nodename_row,
};
use crate::rules::{
    detect_profile, nonblank_rows, parse_control_counts, parse_sections, AuxKind, CiiProfile,
    ControlCounts, ELEMENT_LINES_PER_BLOCK,
};
use crate::semantic::{
    decode_restraint_block, decode_sif_tee_block, parse_miscel1_hangers, resolve_carry_forward,
    DecodedBend, HangerInventory, ResolvedElementProps,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet, VecDeque};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuxBlock {
    pub kind: AuxKind,
    pub pointer_index: usize,
    pub raw_lines: Vec<String>,
    pub numeric_tokens: Vec<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CoordsSection {
    pub declared_seed_count: Option<usize>,
    pub seeds: BTreeMap<i32, [f64; 3]>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ElementRecord {
    pub index: usize,
    pub from_node: i32,
    pub to_node: i32,
    pub el_values: Vec<f64>,
    pub resolved_props: ResolvedElementProps,
    pub meta_lines: Vec<String>,
    pub pointers: BTreeMap<AuxKind, usize>,
    pub from_node_name: Option<String>,
    pub to_node_name: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum NodeAttachmentRole {
    PrimaryNode,
    ConnectingNode,
    BendIntermediate,
    ElementEndpoint,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NodePointerRef {
    pub kind: AuxKind,
    pub role: NodeAttachmentRole,
    pub source_element: (i32, i32),
    pub pointer_index: usize,
    pub resolved_block: Option<AuxBlock>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct NodeNameOwner {
    pub element_index: usize,
    pub element: (i32, i32),
    pub end: String,
    pub pointer_index: usize,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NodeRecord {
    pub node_id: i32,
    /// Node name attached to this node from either `FROM` (`[2..28]`) or `TO` (`[28..53]`)
    /// slot of `#$ NODENAME`.
    pub node_name: Option<String>,
    pub node_name_slot: Option<String>,
    pub name_owners: Vec<NodeNameOwner>,
    pub seed_coords: Option<[f64; 3]>,
    pub propagated_coords: Option<[f64; 3]>,
    pub incident_diameters: Vec<f64>,
    pub incident_wall_thicknesses: Vec<f64>,
    pub hanger_count: usize,
    pub connected_elements: Vec<(i32, i32)>,
    pub attached_aux: Vec<NodePointerRef>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CiiModel {
    /// Exact UTF-8 text digest; used only for read-only comparison custody.
    pub text_sha256: String,
    /// Canonical numeric factors and unit labels, retained for pair compatibility.
    pub units_signature: Vec<String>,
    pub profile: CiiProfile,
    pub control: ControlCounts,
    pub coords_section: CoordsSection,
    pub hangers: HangerInventory,
    pub elements: Vec<ElementRecord>,
    pub aux_blocks: BTreeMap<AuxKind, Vec<AuxBlock>>,
    pub node_names: Vec<String>,
    pub nodes: BTreeMap<i32, NodeRecord>,
}

pub fn parse_coords_section(coord_rows: &[String]) -> CoordsSection {
    let rows = nonblank_rows(coord_rows);
    if rows.is_empty() {
        return CoordsSection {
            declared_seed_count: None,
            seeds: BTreeMap::new(),
        };
    }

    let first_nums = parse_glued_floats(rows[0]);
    let (declared_seed_count, start_idx) = if first_nums.len() == 1 {
        (Some(first_nums[0].round().max(0.0) as usize), 1)
    } else {
        (None, 0)
    };

    let mut seeds = BTreeMap::new();
    for row in &rows[start_idx..] {
        let nums = parse_glued_floats(row);
        if nums.len() >= 4 {
            let node_id = nums[0].round() as i32;
            seeds.entry(node_id).or_insert([nums[1], nums[2], nums[3]]);
        }
    }

    CoordsSection {
        declared_seed_count,
        seeds,
    }
}

pub fn propagate_coordinates(
    elements: &[ElementRecord],
    seeds: &BTreeMap<i32, [f64; 3]>,
) -> BTreeMap<i32, [f64; 3]> {
    let mut adj: BTreeMap<i32, Vec<(i32, [f64; 3])>> = BTreeMap::new();
    for elem in elements {
        let dx = elem.el_values.get(2).copied().unwrap_or(0.0);
        let dy = elem.el_values.get(3).copied().unwrap_or(0.0);
        let dz = elem.el_values.get(4).copied().unwrap_or(0.0);
        adj.entry(elem.from_node)
            .or_default()
            .push((elem.to_node, [dx, dy, dz]));
        adj.entry(elem.to_node)
            .or_default()
            .push((elem.from_node, [-dx, -dy, -dz]));
    }

    let mut resolved = BTreeMap::new();
    let mut queue = VecDeque::new();

    for (&node_id, &pos) in seeds {
        resolved.insert(node_id, pos);
        queue.push_back(node_id);
    }

    while let Some(curr) = queue.pop_front() {
        let curr_pos = resolved[&curr];
        if let Some(neighbors) = adj.get(&curr) {
            for &(next, delta) in neighbors {
                if !resolved.contains_key(&next) {
                    let next_pos = [
                        curr_pos[0] + delta[0],
                        curr_pos[1] + delta[1],
                        curr_pos[2] + delta[2],
                    ];
                    resolved.insert(next, next_pos);
                    queue.push_back(next);
                }
            }
        }
    }

    resolved
}

fn extract_target_nodes(block: &AuxBlock, elem: &ElementRecord) -> Vec<(i32, NodeAttachmentRole)> {
    let mut targets: BTreeSet<(i32, NodeAttachmentRole)> = BTreeSet::new();

    match block.kind {
        AuxKind::Restrant => {
            for slot in decode_restraint_block(block) {
                targets.insert((slot.node, NodeAttachmentRole::PrimaryNode));
                if slot.connecting_node > 0 {
                    targets.insert((slot.connecting_node, NodeAttachmentRole::ConnectingNode));
                }
            }
        }
        AuxKind::Bend => {
            targets.insert((elem.to_node, NodeAttachmentRole::PrimaryNode));
            if let Some(bend) = DecodedBend::from_block(block) {
                for n in bend.intermediate_nodes() {
                    targets.insert((n, NodeAttachmentRole::BendIntermediate));
                }
            }
        }
        AuxKind::Displmnt | AuxKind::Forcmnt => {
            for chunk in block.raw_lines.chunks(10) {
                if let Some(first) = chunk.first() {
                    if let Some(&n) = parse_glued_floats(first).first() {
                        if !is_missing_sentinel(n) && n > 0.0 {
                            targets.insert((n.round() as i32, NodeAttachmentRole::PrimaryNode));
                        }
                    }
                }
            }
        }
        AuxKind::SifTees => {
            for slot in decode_sif_tee_block(block) {
                targets.insert((slot.node, NodeAttachmentRole::PrimaryNode));
            }
        }
        AuxKind::Flanges | AuxKind::Equipmnt => {
            if let Some(&v) = block.numeric_tokens.first() {
                if !is_missing_sentinel(v) && v > 0.0 {
                    targets.insert((v.round() as i32, NodeAttachmentRole::PrimaryNode));
                }
            }
        }
        _ => {}
    }

    if targets.is_empty() {
        targets.insert((elem.from_node, NodeAttachmentRole::ElementEndpoint));
        targets.insert((elem.to_node, NodeAttachmentRole::ElementEndpoint));
    }

    targets.into_iter().collect()
}

fn ensure_node_entry<'a>(
    nodes: &'a mut BTreeMap<i32, NodeRecord>,
    node_id: i32,
    seeds: &BTreeMap<i32, [f64; 3]>,
    propagated: &BTreeMap<i32, [f64; 3]>,
) -> &'a mut NodeRecord {
    nodes.entry(node_id).or_insert_with(|| NodeRecord {
        node_id,
        node_name: None,
        node_name_slot: None,
        name_owners: Vec::new(),
        seed_coords: seeds.get(&node_id).copied(),
        propagated_coords: propagated.get(&node_id).copied(),
        incident_diameters: Vec::new(),
        incident_wall_thicknesses: Vec::new(),
        hanger_count: 0,
        connected_elements: Vec::new(),
        attached_aux: Vec::new(),
    })
}

pub fn parse_cii_model(
    cii_text: &str,
    profile_override: Option<CiiProfile>,
) -> Result<CiiModel, String> {
    let (_order, sections) = parse_sections(cii_text);
    let profile = profile_override.unwrap_or_else(|| detect_profile(&sections));
    let control = sections
        .get("CONTROL")
        .ok_or_else(|| "Missing #$ CONTROL section.".to_string())
        .and_then(|rows| parse_control_counts(rows))?;

    let mut aux_blocks: BTreeMap<AuxKind, Vec<AuxBlock>> = BTreeMap::new();
    for kind in AuxKind::IEL_ORDER {
        let Some(width) = kind.lines_per_block(profile) else {
            continue;
        };
        if let Some(rows) = sections.get(kind.section_name()) {
            let blocks: Vec<AuxBlock> = rows
                .chunks(width)
                .enumerate()
                .map(|(idx, chunk)| {
                    let raw_lines = chunk.to_vec();
                    let numeric_tokens = raw_lines
                        .iter()
                        .flat_map(|l| parse_glued_floats(l))
                        .collect();
                    AuxBlock {
                        kind,
                        pointer_index: idx + 1,
                        raw_lines,
                        numeric_tokens,
                    }
                })
                .collect();
            aux_blocks.insert(kind, blocks);
        }
    }

    let node_names: Vec<String> = sections.get("NODENAME").cloned().unwrap_or_default();
    let coords_section = sections
        .get("COORDS")
        .map(|rows| parse_coords_section(rows))
        .unwrap_or_else(|| CoordsSection {
            declared_seed_count: None,
            seeds: BTreeMap::new(),
        });

    let elem_rows = sections
        .get("ELEMENTS")
        .map(|r| r.iter().map(String::as_str).collect::<Vec<_>>())
        .ok_or_else(|| "Missing #$ ELEMENTS section.".to_string())?;

    let mut raw_el_arrays: Vec<Vec<f64>> = Vec::new();
    let mut partial_elements = Vec::new();

    for (idx, chunk) in elem_rows.chunks(ELEMENT_LINES_PER_BLOCK).enumerate() {
        if chunk.len() != ELEMENT_LINES_PER_BLOCK {
            return Err(format!("Element #{idx} incomplete 15-row record."));
        }
        let mut el_values = Vec::new();
        for (row, line) in chunk[..9].iter().enumerate() {
            // Retained v11 native files have 5 cells on row 9; the legacy synthetic
            // fixtures use six. Treat both as explicit layouts, not missing-cell repair.
            let vals = parse_fixed_numbers(line, 6)
                .or_else(|| {
                    if row == 8 {
                        parse_fixed_numbers(line, 5)
                    } else {
                        None
                    }
                })
                .ok_or_else(|| format!("Element #{idx} malformed fixed numeric row {}", row + 1))?;
            el_values.extend(vals);
        }
        let as_node = |v: f64| -> Option<i32> {
            (v.is_finite() && v.fract() == 0.0 && v > 0.0 && v <= i32::MAX as f64)
                .then_some(v as i32)
        };
        let from_node =
            as_node(el_values[0]).ok_or_else(|| format!("Element #{idx} invalid FROM node"))?;
        let to_node =
            as_node(el_values[1]).ok_or_else(|| format!("Element #{idx} invalid TO node"))?;
        let meta_slice = &chunk[9..12];
        let mut iel_ints = Vec::with_capacity(15);
        for (r, n) in [6, 6, 3].into_iter().enumerate() {
            let row = parse_fixed_ints(chunk[12 + r], n).ok_or_else(|| {
                format!(
                    "Element #{idx} invalid lexical IEL row {} (expected {n} fixed integer cells)",
                    13 + r
                )
            })?;
            iel_ints.extend(row);
        }

        let mut pointers = BTreeMap::new();
        for (slot, &kind) in AuxKind::IEL_ORDER.iter().enumerate() {
            if let Some(&ptr) = iel_ints.get(slot) {
                if ptr > 0 {
                    pointers.insert(kind, ptr);
                }
            }
        }

        // Decode dual-field 53-char NODENAME row (`from_name` [2..28], `to_name` [28..53])
        let (from_node_name, to_node_name) = pointers
            .get(&AuxKind::NodeName)
            .and_then(|&ptr| node_names.get(ptr.saturating_sub(1)))
            .map(|row| parse_nodename_row(row))
            .unwrap_or((None, None));

        raw_el_arrays.push(el_values.clone());
        partial_elements.push((
            idx,
            from_node,
            to_node,
            el_values,
            meta_slice.iter().map(|s| s.to_string()).collect::<Vec<_>>(),
            pointers,
            from_node_name,
            to_node_name,
        ));
    }

    let resolved_all = resolve_carry_forward(&raw_el_arrays);
    let elements: Vec<ElementRecord> = partial_elements
        .into_iter()
        .zip(resolved_all)
        .map(
            |(
                (
                    index,
                    from_node,
                    to_node,
                    el_values,
                    meta_lines,
                    pointers,
                    from_node_name,
                    to_node_name,
                ),
                resolved_props,
            )| ElementRecord {
                index,
                from_node,
                to_node,
                el_values,
                resolved_props,
                meta_lines,
                pointers,
                from_node_name,
                to_node_name,
            },
        )
        .collect();

    let propagated = propagate_coordinates(&elements, &coords_section.seeds);

    let mut nodes: BTreeMap<i32, NodeRecord> = BTreeMap::new();

    for &seed_node in coords_section.seeds.keys() {
        ensure_node_entry(&mut nodes, seed_node, &coords_section.seeds, &propagated);
    }

    for elem in &elements {
        for &n in &[elem.from_node, elem.to_node] {
            let rec = ensure_node_entry(&mut nodes, n, &coords_section.seeds, &propagated);
            rec.connected_elements.push((elem.from_node, elem.to_node));
            if let Some(od) = elem.resolved_props.diameter.filter(|&v| v > 0.0) {
                rec.incident_diameters.push(od);
            }
            if let Some(wt) = elem.resolved_props.wall_thickness.filter(|&v| v > 0.0) {
                rec.incident_wall_thicknesses.push(wt);
            }
        }

        // Attach FROM_NAME to from_node and TO_NAME to to_node
        if let Some(ref fname) = elem.from_node_name {
            let rec = ensure_node_entry(
                &mut nodes,
                elem.from_node,
                &coords_section.seeds,
                &propagated,
            );
            rec.name_owners.push(NodeNameOwner {
                element_index: elem.index,
                element: (elem.from_node, elem.to_node),
                end: "FROM".into(),
                pointer_index: elem.pointers[&AuxKind::NodeName],
                name: fname.clone(),
            });
        }
        if let Some(ref tname) = elem.to_node_name {
            let rec =
                ensure_node_entry(&mut nodes, elem.to_node, &coords_section.seeds, &propagated);
            rec.name_owners.push(NodeNameOwner {
                element_index: elem.index,
                element: (elem.from_node, elem.to_node),
                end: "TO".into(),
                pointer_index: elem.pointers[&AuxKind::NodeName],
                name: tname.clone(),
            });
        }

        for &kind in &AuxKind::NODE_SCOPED {
            if kind == AuxKind::NodeName {
                continue;
            }
            let Some(&ptr) = elem.pointers.get(&kind) else {
                continue;
            };
            let resolved = aux_blocks
                .get(&kind)
                .and_then(|v| v.get(ptr.saturating_sub(1)))
                .cloned();

            let targets = match &resolved {
                Some(block) => extract_target_nodes(block, elem),
                None => vec![
                    (elem.from_node, NodeAttachmentRole::ElementEndpoint),
                    (elem.to_node, NodeAttachmentRole::ElementEndpoint),
                ],
            };

            for (target_node, role) in targets {
                let rec =
                    ensure_node_entry(&mut nodes, target_node, &coords_section.seeds, &propagated);
                rec.attached_aux.push(NodePointerRef {
                    kind,
                    role,
                    source_element: (elem.from_node, elem.to_node),
                    pointer_index: ptr,
                    resolved_block: resolved.clone(),
                });
            }
        }
    }

    // Parse spring hangers from #$ MISCEL_1 validated against known model nodes
    let known_nodes: BTreeSet<i32> = nodes.keys().copied().collect();
    let hangers = sections
        .get("MISCEL_1")
        .map(|rows| parse_miscel1_hangers(rows, &control, Some(&known_nodes)))
        .unwrap_or_else(|| HangerInventory {
            declared_count: control.nohgrs,
            layout: Some(crate::semantic::HangerLayout::Unresolved),
            ..Default::default()
        });

    for (&hnode, &hcount) in &hangers.count_by_node {
        let rec = ensure_node_entry(&mut nodes, hnode, &coords_section.seeds, &propagated);
        rec.hanger_count = hcount;
    }

    for rec in nodes.values_mut() {
        let names: BTreeSet<&str> = rec.name_owners.iter().map(|x| x.name.as_str()).collect();
        let ends: BTreeSet<&str> = rec.name_owners.iter().map(|x| x.end.as_str()).collect();
        // Conflicting names are not arbitrarily chosen as matching authority.
        rec.node_name = if names.len() == 1 {
            names.iter().next().map(|v| v.to_string())
        } else {
            None
        };
        rec.node_name_slot = if ends.len() == 1 {
            ends.iter().next().map(|v| v.to_string())
        } else if ends.len() > 1 {
            Some("BOTH".into())
        } else {
            None
        };
        rec.incident_diameters.sort_by(|a, b| a.total_cmp(b));
        rec.incident_wall_thicknesses.sort_by(|a, b| a.total_cmp(b));
        rec.connected_elements.sort_unstable();
        rec.attached_aux
            .sort_by_key(|r| (r.kind, r.role, r.source_element, r.pointer_index));
    }

    let units_signature = sections
        .get("UNITS")
        .map(|rows| {
            rows.iter()
                .enumerate()
                .map(|(i, l)| {
                    if i < 4 {
                        parse_glued_floats(l)
                            .iter()
                            .map(|v| v.to_string())
                            .collect::<Vec<_>>()
                            .join(",")
                    } else {
                        l.trim()
                            .to_ascii_lowercase()
                            .split_whitespace()
                            .collect::<Vec<_>>()
                            .join(" ")
                    }
                })
                .collect()
        })
        .unwrap_or_default();
    Ok(CiiModel {
        text_sha256: format!("{:x}", Sha256::digest(cii_text.as_bytes())),
        units_signature,
        profile,
        control,
        coords_section,
        hangers,
        elements,
        aux_blocks,
        node_names,
        nodes,
    })
}
