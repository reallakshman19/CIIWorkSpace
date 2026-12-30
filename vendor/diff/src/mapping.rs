//! Deterministic, fail-closed Node & Gang-of-Pipe Correspondence Engine
//! implementing **Method A** (Weighted Coordinate / Size / Wall) and
//! **Method B** (Weighted Gang-of-Pipe Topological Chain / Size / Wall),
//! plus Base Anchor auto-offset calibration (never using numbering offsets as authority).

use crate::parser::{CiiModel, NodeAttachmentRole, NodeRecord};
use crate::rules::AuxKind;
use crate::scoring::{
    evaluate_match_score, ConfidenceBand, MappingMode, ScoreBreakdown, ScoringConfig,
};
use crate::semantic::{decode_restraint_block, DecodedBend};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MappingOptions {
    #[serde(default = "default_mode")]
    pub mode: MappingMode,
    /// Optional explicit user-supplied `node_a -> node_b` seeds (highest priority; Base Anchor).
    #[serde(default)]
    pub explicit_map: BTreeMap<i32, i32>,
    /// Weighted Method A / Method B tolerances and weights (`+-100mm w:50`, `+-10% w:30`, `+-10% w:30`).
    #[serde(default)]
    pub scoring: ScoringConfig,
    /// Vector tolerance (mm) for topological walk edges.
    #[serde(default = "default_vector_tol")]
    pub vector_tol_mm: f64,
    /// Optional explicit `[dx, dy, dz]` coordinate translation (`pos_b ~= pos_a + offset`).
    /// When omitted and an explicit anchor pair has coordinates on both sides, automatically calibrated.
    #[serde(default)]
    pub coord_offset_b_minus_a: Option<[f64; 3]>,
    #[serde(default = "default_true")]
    pub enable_nodename_matching: bool,
    #[serde(default = "default_true")]
    pub enable_topological_walk: bool,
    #[serde(default = "default_true")]
    pub enable_cnode_partner_matching: bool,
    /// Fail-closed default: do NOT blindly match unverified nodes by identical ID when offset differs.
    #[serde(default)]
    pub allow_exact_id_fallback: bool,
}

fn default_mode() -> MappingMode {
    MappingMode::HybridAB
}
fn default_vector_tol() -> f64 {
    2.0
}
fn default_true() -> bool {
    true
}

impl Default for MappingOptions {
    fn default() -> Self {
        Self {
            mode: default_mode(),
            explicit_map: BTreeMap::new(),
            scoring: ScoringConfig::default(),
            vector_tol_mm: default_vector_tol(),
            coord_offset_b_minus_a: None,
            enable_nodename_matching: true,
            enable_topological_walk: true,
            enable_cnode_partner_matching: true,
            allow_exact_id_fallback: false,
        }
    }
}

impl MappingOptions {
    pub fn validate(&self) -> Result<(), String> {
        let c = &self.scoring;
        let nums = [
            c.coord_tol_mm,
            c.coord_weight,
            c.size_tol_pct,
            c.size_weight,
            c.wall_tol_pct,
            c.wall_weight,
            c.high_confidence_max_coord_delta_mm,
            c.min_accept_score_pct,
            c.ambiguity_margin_pts,
            self.vector_tol_mm,
        ];
        if nums.iter().any(|v| !v.is_finite() || *v < 0.0)
            || c.coord_weight + c.size_weight + c.wall_weight <= 0.0
            || c.min_accept_score_pct > 100.0
            || c.min_gang_nodes < 3
            || c.ambiguity_margin_pts > c.coord_weight + c.size_weight + c.wall_weight
            || self
                .coord_offset_b_minus_a
                .is_some_and(|o| o.iter().any(|v| !v.is_finite()))
        {
            return Err("Invalid mapping options: use finite nonnegative tolerances/weights, positive total weight, score 0..100 and gang length >=3".into());
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum MatchMethod {
    ExplicitAnchor,
    MethodACoordWeighted,
    MethodBGangEndpoint,
    MethodBGangInternal,
    NodeNameUnique,
    TopologicalWalk,
    CNodePartner,
    ExactNodeIdFallback,
}

impl MatchMethod {
    pub fn as_str(self) -> &'static str {
        match self {
            MatchMethod::ExplicitAnchor => "ExplicitAnchor",
            MatchMethod::MethodACoordWeighted => "MethodACoordWeighted",
            MatchMethod::MethodBGangEndpoint => "MethodBGangEndpoint",
            MatchMethod::MethodBGangInternal => "MethodBGangInternal",
            MatchMethod::NodeNameUnique => "NodeNameUnique",
            MatchMethod::TopologicalWalk => "TopologicalWalk",
            MatchMethod::CNodePartner => "CNodePartner",
            MatchMethod::ExactNodeIdFallback => "ExactNodeIdFallback",
        }
    }
}

/// Maximal consecutive physical pipe run between topological junctions (degree != 2),
/// inclusive of at least `min_gang_nodes` nodes (default >= 3, i.e., >= 2 elements).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PipeGang {
    pub gang_id: String,
    pub ordered_nodes: Vec<i32>,
    pub start_node: i32,
    pub end_node: i32,
    pub start_coords: Option<[f64; 3]>,
    pub end_coords: Option<[f64; 3]>,
    pub span_vector: [f64; 3],
    pub total_arc_length_mm: f64,
    pub cumulative_s_mm: Vec<f64>,
    pub diameters: Vec<f64>,
    pub wall_thicknesses: Vec<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GangMappingEntry {
    pub gang_id_a: String,
    pub gang_id_b: String,
    pub source_nodes: Vec<i32>,
    pub target_nodes: Vec<i32>,
    pub reversed: bool,
    pub endpoint_error_mm: f64,
    pub span_vector_error_mm: f64,
    pub score: ScoreBreakdown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NodeMappingEntry {
    pub node_a: i32,
    pub node_b: i32,
    pub method: MatchMethod,
    pub confidence: ConfidenceBand,
    pub score: ScoreBreakdown,
    pub renumbered: bool,
    pub gang_id: Option<String>,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MappingConflict {
    pub side: String,
    pub node_id: i32,
    pub reason: String,
    pub candidate_nodes: Vec<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MappingSummary {
    pub mode: MappingMode,
    pub calibrated_offset_mm: [f64; 3],
    pub total_nodes_a: usize,
    pub total_nodes_b: usize,
    pub mapped_count: usize,
    pub renumbered_count: usize,
    pub high_confidence_count: usize,
    pub medium_confidence_count: usize,
    pub low_confidence_count: usize,
    pub gang_mapped_count: usize,
    pub unmapped_a_count: usize,
    pub unmapped_b_count: usize,
    pub ambiguity_count: usize,
    pub by_method: BTreeMap<String, usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NodeMappingResult {
    pub mappings: Vec<NodeMappingEntry>,
    pub gang_mappings: Vec<GangMappingEntry>,
    pub a_to_b: BTreeMap<i32, i32>,
    pub b_to_a: BTreeMap<i32, i32>,
    pub unmapped_a: Vec<i32>,
    pub unmapped_b: Vec<i32>,
    pub ambiguities: Vec<MappingConflict>,
    pub summary: MappingSummary,
}

impl NodeMappingResult {
    pub fn map_a_to_b(&self, node_a: i32) -> Option<i32> {
        self.a_to_b.get(&node_a).copied()
    }

    pub fn entry_for_a(&self, node_a: i32) -> Option<&NodeMappingEntry> {
        self.mappings
            .binary_search_by_key(&node_a, |m| m.node_a)
            .ok()
            .map(|i| &self.mappings[i])
    }
}

#[derive(Debug, Clone)]
struct PhysicalEdge {
    elem_index: usize,
    neighbor: i32,
    delta: [f64; 3],
    length: f64,
    od: Option<f64>,
    wt: Option<f64>,
}

#[inline]
fn vec_norm(v: [f64; 3]) -> f64 {
    (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt()
}

#[inline]
fn vec_dist(a: [f64; 3], b: [f64; 3]) -> f64 {
    vec_norm([a[0] - b[0], a[1] - b[1], a[2] - b[2]])
}

#[inline]
fn node_coords(node: &NodeRecord) -> Option<[f64; 3]> {
    node.propagated_coords.or(node.seed_coords)
}

fn build_physical_adj(model: &CiiModel) -> BTreeMap<i32, Vec<PhysicalEdge>> {
    let mut adj: BTreeMap<i32, Vec<PhysicalEdge>> = BTreeMap::new();
    for elem in &model.elements {
        let dx = elem.el_values.get(2).copied().unwrap_or(0.0);
        let dy = elem.el_values.get(3).copied().unwrap_or(0.0);
        let dz = elem.el_values.get(4).copied().unwrap_or(0.0);
        let len = vec_norm([dx, dy, dz]);
        let od = elem.resolved_props.diameter;
        let wt = elem.resolved_props.wall_thickness;
        adj.entry(elem.from_node).or_default().push(PhysicalEdge {
            elem_index: elem.index,
            neighbor: elem.to_node,
            delta: [dx, dy, dz],
            length: len,
            od,
            wt,
        });
        adj.entry(elem.to_node).or_default().push(PhysicalEdge {
            elem_index: elem.index,
            neighbor: elem.from_node,
            delta: [-dx, -dy, -dz],
            length: len,
            od,
            wt,
        });
    }
    adj
}

/// Extracts all maximal **Gangs of Pipe** (consecutive physical element chains between
/// junction nodes of degree != 2, inclusive of at least `min_gang_nodes` nodes).
fn compact_gang_id(prefix: &str, nodes: &[i32]) -> String {
    if nodes.len() <= 16 {
        return format!(
            "{prefix}-{}",
            nodes
                .iter()
                .map(i32::to_string)
                .collect::<Vec<_>>()
                .join("-")
        );
    }
    use sha2::{Digest, Sha256};
    let mut hash = Sha256::new();
    for n in nodes {
        hash.update(n.to_be_bytes());
    }
    let digest = format!("{:x}", hash.finalize());
    format!(
        "{prefix}-{}-{}-N{}-{}",
        nodes[0],
        nodes[nodes.len() - 1],
        nodes.len(),
        &digest[..16]
    )
}

pub fn extract_pipe_gangs(model: &CiiModel, min_gang_nodes: usize) -> Vec<PipeGang> {
    let adj = build_physical_adj(model);
    let mut visited_edges: BTreeSet<usize> = BTreeSet::new();
    let mut gangs = Vec::new();

    // Junction nodes: degree != 2 (endpoints, tees, branches)
    let junctions: Vec<i32> = adj
        .iter()
        .filter(|(_, edges)| edges.len() != 2)
        .map(|(&n, _)| n)
        .collect();

    for &start in &junctions {
        let Some(start_edges) = adj.get(&start) else {
            continue;
        };
        for first_edge in start_edges {
            if visited_edges.contains(&first_edge.elem_index) {
                continue;
            }
            let mut ordered = vec![start];
            let mut cum_s = vec![0.0_f64];
            let mut span = [0.0_f64; 3];
            let mut ods = Vec::new();
            let mut wts = Vec::new();

            let mut curr_edge = first_edge.clone();

            loop {
                visited_edges.insert(curr_edge.elem_index);
                span[0] += curr_edge.delta[0];
                span[1] += curr_edge.delta[1];
                span[2] += curr_edge.delta[2];
                let next_s = cum_s.last().copied().unwrap_or(0.0) + curr_edge.length;
                if let Some(od) = curr_edge.od.filter(|&v| v > 0.0) {
                    ods.push(od);
                }
                if let Some(wt) = curr_edge.wt.filter(|&v| v > 0.0) {
                    wts.push(wt);
                }
                let next = curr_edge.neighbor;
                ordered.push(next);
                cum_s.push(next_s);

                // Stop when reaching another junction or closing a loop
                let Some(next_edges) = adj.get(&next) else {
                    break;
                };
                if next_edges.len() != 2 || next == start {
                    break;
                }
                let Some(follow) = next_edges.iter().find(|e| {
                    e.elem_index != curr_edge.elem_index && !visited_edges.contains(&e.elem_index)
                }) else {
                    break;
                };
                curr_edge = follow.clone();
            }

            if ordered.len() >= min_gang_nodes {
                let end = *ordered.last().unwrap();
                ods.sort_by(|a, b| a.total_cmp(b));
                wts.sort_by(|a, b| a.total_cmp(b));
                let gang_id = compact_gang_id("GANG", &ordered);
                gangs.push(PipeGang {
                    gang_id,
                    start_node: start,
                    end_node: end,
                    start_coords: model.nodes.get(&start).and_then(node_coords),
                    end_coords: model.nodes.get(&end).and_then(node_coords),
                    span_vector: span,
                    total_arc_length_mm: cum_s.last().copied().unwrap_or(0.0),
                    cumulative_s_mm: cum_s,
                    ordered_nodes: ordered,
                    diameters: ods,
                    wall_thicknesses: wts,
                });
            }
        }
    }

    gangs.sort_by(|a, b| a.ordered_nodes.cmp(&b.ordered_nodes));
    gangs
}

struct MappingState {
    mappings: Vec<NodeMappingEntry>,
    gang_mappings: Vec<GangMappingEntry>,
    a_to_b: BTreeMap<i32, i32>,
    b_to_a: BTreeMap<i32, i32>,
    ambiguities: Vec<MappingConflict>,
    blocked_a: BTreeSet<i32>,
    blocked_b: BTreeSet<i32>,
}

impl MappingState {
    fn new() -> Self {
        Self {
            mappings: Vec::new(),
            gang_mappings: Vec::new(),
            a_to_b: BTreeMap::new(),
            b_to_a: BTreeMap::new(),
            ambiguities: Vec::new(),
            blocked_a: BTreeSet::new(),
            blocked_b: BTreeSet::new(),
        }
    }

    fn try_bind(
        &mut self,
        node_a: i32,
        node_b: i32,
        method: MatchMethod,
        score: ScoreBreakdown,
        gang_id: Option<String>,
        detail: String,
    ) -> bool {
        if self.a_to_b.contains_key(&node_a)
            || self.b_to_a.contains_key(&node_b)
            || self.blocked_a.contains(&node_a)
            || self.blocked_b.contains(&node_b)
        {
            return false;
        }
        let confidence = score.confidence;
        self.a_to_b.insert(node_a, node_b);
        self.b_to_a.insert(node_b, node_a);
        self.mappings.push(NodeMappingEntry {
            node_a,
            node_b,
            method,
            confidence,
            score,
            renumbered: node_a != node_b,
            gang_id,
            detail,
        });
        true
    }
}

fn score_node_pair(
    a: &CiiModel,
    b: &CiiModel,
    na: i32,
    nb: i32,
    offset: [f64; 3],
    cfg: &ScoringConfig,
) -> ScoreBreakdown {
    let rec_a = a.nodes.get(&na);
    let rec_b = b.nodes.get(&nb);
    let coord_delta = match (rec_a.and_then(node_coords), rec_b.and_then(node_coords)) {
        (Some(pa), Some(pb)) => Some(vec_dist(
            [pa[0] + offset[0], pa[1] + offset[1], pa[2] + offset[2]],
            pb,
        )),
        _ => None,
    };
    let sizes_a = rec_a
        .map(|r| r.incident_diameters.as_slice())
        .unwrap_or(&[]);
    let sizes_b = rec_b
        .map(|r| r.incident_diameters.as_slice())
        .unwrap_or(&[]);
    let walls_a = rec_a
        .map(|r| r.incident_wall_thicknesses.as_slice())
        .unwrap_or(&[]);
    let walls_b = rec_b
        .map(|r| r.incident_wall_thicknesses.as_slice())
        .unwrap_or(&[]);
    evaluate_match_score(coord_delta, sizes_a, sizes_b, walls_a, walls_b, cfg)
}

/// **Method A**: Weighted Coordinate (+-100mm, w=50) / Pipe Size (+-10%, w=30) / Wall (+-10%, w=30).
/// Uses mutual-best matching with fail-closed tie detection.
fn run_method_a_weighted(
    a: &CiiModel,
    b: &CiiModel,
    offset: [f64; 3],
    opts: &MappingOptions,
    state: &mut MappingState,
) {
    let cfg = &opts.scoring;
    let mut best_a_to_b: BTreeMap<i32, (i32, ScoreBreakdown)> = BTreeMap::new();
    let mut proposals_b_to_a: BTreeMap<i32, Vec<(i32, f64)>> = BTreeMap::new();
    // Exact radius search via a deterministic spatial grid. Bucket width is the
    // configured tolerance; every point within radius must be in one of the
    // 27 adjacent cells. Still evaluate the actual Euclidean distance and score.
    let width = cfg.coord_tol_mm.max(1e-6);
    let cell = |p: [f64; 3]| -> (i64, i64, i64) {
        (
            (p[0] / width).floor() as i64,
            (p[1] / width).floor() as i64,
            (p[2] / width).floor() as i64,
        )
    };
    let mut grid: BTreeMap<(i64, i64, i64), Vec<i32>> = BTreeMap::new();
    for (&nb, rec) in &b.nodes {
        if let Some(pb) = node_coords(rec) {
            grid.entry(cell(pb)).or_default().push(nb);
        }
    }
    for (&na, rec_a) in &a.nodes {
        if state.a_to_b.contains_key(&na) || state.blocked_a.contains(&na) {
            continue;
        }
        let Some(pa) = node_coords(rec_a) else {
            continue;
        };
        let shifted_a = [pa[0] + offset[0], pa[1] + offset[1], pa[2] + offset[2]];

        let mut cands: Vec<(i32, ScoreBreakdown)> = Vec::new();
        let (x, y, z) = cell(shifted_a);
        let mut nearby = BTreeSet::new();
        for i in -1_i64..=1 {
            for j in -1_i64..=1 {
                for k in -1_i64..=1 {
                    if let Some(ids) = grid.get(&(
                        x.saturating_add(i),
                        y.saturating_add(j),
                        z.saturating_add(k),
                    )) {
                        nearby.extend(ids.iter().copied());
                    }
                }
            }
        }
        for nb in nearby {
            let rec_b = &b.nodes[&nb];
            if state.b_to_a.contains_key(&nb) || state.blocked_b.contains(&nb) {
                continue;
            }
            let Some(pb) = node_coords(rec_b) else {
                continue;
            };
            let dist = vec_dist(shifted_a, pb);
            if dist > cfg.coord_tol_mm {
                continue;
            }
            let sc = evaluate_match_score(
                Some(dist),
                &rec_a.incident_diameters,
                &rec_b.incident_diameters,
                &rec_a.incident_wall_thicknesses,
                &rec_b.incident_wall_thicknesses,
                cfg,
            );
            if sc.normalized_pct >= cfg.min_accept_score_pct {
                cands.push((nb, sc));
            }
        }

        if cands.is_empty() {
            continue;
        }
        // Rank by raw weighted total descending, then smaller coord delta, then node ID
        cands.sort_by(|x, y| {
            y.1.raw_total
                .total_cmp(&x.1.raw_total)
                .then_with(|| {
                    x.1.coord_delta_mm
                        .unwrap_or(f64::INFINITY)
                        .total_cmp(&y.1.coord_delta_mm.unwrap_or(f64::INFINITY))
                })
                .then_with(|| x.0.cmp(&y.0))
        });

        // Fail-closed ambiguity guard if top 2 candidates are indistinguishable within margin
        if cands.len() >= 2
            && (cands[0].1.raw_total - cands[1].1.raw_total).abs() < cfg.ambiguity_margin_pts
        {
            // Try NODENAME tie-breaker before failing closed
            let by_name: Vec<_> = match rec_a
                .node_name
                .as_deref()
                .filter(|s| opts.enable_nodename_matching && !s.is_empty())
            {
                Some(name_a) => cands
                    .iter()
                    .filter(|(nb, _)| {
                        b.nodes.get(nb).and_then(|r| r.node_name.as_deref()) == Some(name_a)
                    })
                    .cloned()
                    .collect(),
                None => Vec::new(),
            };
            if by_name.len() == 1 {
                let (nb, sc) = by_name.into_iter().next().unwrap();
                proposals_b_to_a
                    .entry(nb)
                    .or_default()
                    .push((na, sc.raw_total));
                best_a_to_b.insert(na, (nb, sc));
            } else {
                state.ambiguities.push(MappingConflict {
                    side: "A".into(),
                    node_id: na,
                    reason: format!(
                        "Method A tie within {:.1} pts (top={:.1} vs runner-up={:.1})",
                        cfg.ambiguity_margin_pts, cands[0].1.raw_total, cands[1].1.raw_total
                    ),
                    candidate_nodes: cands.iter().take(4).map(|x| x.0).collect(),
                });
                state.blocked_a.insert(na);
            }
            continue;
        }

        let (nb, sc) = cands.into_iter().next().unwrap();
        proposals_b_to_a
            .entry(nb)
            .or_default()
            .push((na, sc.raw_total));
        best_a_to_b.insert(na, (nb, sc));
    }

    // Resolve reverse collisions: keep clear winner by margin, else fail closed
    for (nb, mut proposers) in proposals_b_to_a {
        if proposers.len() == 1 {
            let (na, _) = proposers[0];
            if let Some((target_b, sc)) = best_a_to_b.remove(&na) {
                let detail = format!(
                    "Method A weighted={:.1}/{:.0} ({:.1}%) [{}]",
                    sc.raw_total,
                    sc.max_possible,
                    sc.normalized_pct,
                    sc.reasons.join(", ")
                );
                state.try_bind(
                    na,
                    target_b,
                    MatchMethod::MethodACoordWeighted,
                    sc,
                    None,
                    detail,
                );
            }
        } else {
            proposers.sort_by(|x, y| y.1.total_cmp(&x.1).then_with(|| x.0.cmp(&y.0)));
            if (proposers[0].1 - proposers[1].1).abs() >= cfg.ambiguity_margin_pts {
                let (winner_a, _) = proposers[0];
                if let Some((target_b, sc)) = best_a_to_b.remove(&winner_a) {
                    let detail = format!(
                        "Method A winner={:.1}/{:.0} ({:.1}%) [{}]",
                        sc.raw_total,
                        sc.max_possible,
                        sc.normalized_pct,
                        sc.reasons.join(", ")
                    );
                    state.try_bind(
                        winner_a,
                        target_b,
                        MatchMethod::MethodACoordWeighted,
                        sc,
                        None,
                        detail,
                    );
                }
            } else {
                state.ambiguities.push(MappingConflict {
                    side: "B".into(),
                    node_id: nb,
                    reason: format!(
                        "Method A reverse collision on node_b={nb} within {:.1} pts",
                        cfg.ambiguity_margin_pts
                    ),
                    candidate_nodes: proposers.iter().map(|x| x.0).collect(),
                });
                state.blocked_b.insert(nb);
                for (na, _) in proposers {
                    state.blocked_a.insert(na);
                }
            }
        }
    }
}

/// **Method B**: Weighted **Gang of Pipe** (`>= min_gang_nodes` consecutive topological chain)
/// matching by endpoint/span alignment (`+-100mm`, w=50), Pipe Size (`+-10%`, w=30), and
/// Wall Thickness (`+-10%`, w=30). Handles:
/// - Internal node relocation `> 25 mm` (e.g., `205 -> 20205` inside `GANG-200-205-210`)
/// - Size & wall changes + internal length redistribution (e.g., `GANG-250-255-260-270`)
fn run_method_b_gangs(
    a: &CiiModel,
    b: &CiiModel,
    offset: [f64; 3],
    opts: &MappingOptions,
    state: &mut MappingState,
) {
    #[derive(Clone)]
    struct Candidate {
        ia: usize,
        ib: usize,
        reversed: bool,
        ep: f64,
        span: f64,
        score: ScoreBreakdown,
        target: Vec<i32>,
    }
    let cfg = &opts.scoring;
    let ga = extract_pipe_gangs(a, cfg.min_gang_nodes);
    let gb = extract_pipe_gangs(b, cfg.min_gang_nodes);
    let mut proposed: Vec<Candidate> = Vec::new();
    for (ia, x) in ga.iter().enumerate() {
        let mut cands = Vec::new();
        if x.ordered_nodes.iter().any(|n| state.blocked_a.contains(n)) {
            continue;
        }
        for (ib, y) in gb.iter().enumerate() {
            for reversed in [false, true] {
                let target: Vec<i32> = if reversed {
                    y.ordered_nodes.iter().rev().copied().collect()
                } else {
                    y.ordered_nodes.clone()
                };
                if target.iter().any(|n| state.blocked_b.contains(n)) {
                    continue;
                }
                let (Some(xs), Some(xe), Some(ys), Some(ye)) = (
                    x.start_coords,
                    x.end_coords,
                    if reversed {
                        y.end_coords
                    } else {
                        y.start_coords
                    },
                    if reversed {
                        y.start_coords
                    } else {
                        y.end_coords
                    },
                ) else {
                    continue;
                };
                let ep = vec_dist(
                    [xs[0] + offset[0], xs[1] + offset[1], xs[2] + offset[2]],
                    ys,
                )
                .max(vec_dist(
                    [xe[0] + offset[0], xe[1] + offset[1], xe[2] + offset[2]],
                    ye,
                ));
                let yspan = if reversed {
                    y.span_vector.map(|v| -v)
                } else {
                    y.span_vector
                };
                let span = vec_dist(x.span_vector, yspan);
                let geom = ep.max(span);
                if geom > cfg.coord_tol_mm {
                    continue;
                }
                let pairs: Vec<(i32, i32)> = if x.ordered_nodes.len() == target.len() {
                    x.ordered_nodes
                        .iter()
                        .copied()
                        .zip(target.iter().copied())
                        .collect()
                } else {
                    vec![
                        (x.start_node, target[0]),
                        (x.end_node, *target.last().unwrap()),
                    ]
                };
                if pairs.iter().any(|(na, nb)| {
                    state.a_to_b.get(na).is_some_and(|v| v != nb)
                        || state.b_to_a.get(nb).is_some_and(|v| v != na)
                }) {
                    continue;
                }
                // Unequal-cardinality spans are diagnostic only unless both endpoints
                // already have independently accepted identity.
                if x.ordered_nodes.len() != target.len()
                    && (!state.a_to_b.contains_key(&x.start_node)
                        || !state.a_to_b.contains_key(&x.end_node))
                {
                    continue;
                }
                let score = evaluate_match_score(
                    Some(geom),
                    &x.diameters,
                    &y.diameters,
                    &x.wall_thicknesses,
                    &y.wall_thicknesses,
                    cfg,
                );
                if score.normalized_pct >= cfg.min_accept_score_pct {
                    cands.push(Candidate {
                        ia,
                        ib,
                        reversed,
                        ep,
                        span,
                        score,
                        target,
                    });
                }
            }
        }
        cands.sort_by(|a, b| {
            b.score
                .raw_total
                .total_cmp(&a.score.raw_total)
                .then_with(|| a.ep.total_cmp(&b.ep))
                .then_with(|| a.ib.cmp(&b.ib))
                .then_with(|| a.reversed.cmp(&b.reversed))
        });
        if cands.len() >= 2
            && (cands[0].score.raw_total - cands[1].score.raw_total).abs()
                < cfg.ambiguity_margin_pts.max(1e-9)
        {
            let ids = cands
                .iter()
                .take_while(|c| {
                    (cands[0].score.raw_total - c.score.raw_total).abs()
                        < cfg.ambiguity_margin_pts.max(1e-9)
                })
                .flat_map(|c| c.target.iter().copied())
                .collect::<BTreeSet<_>>();
            state.ambiguities.push(MappingConflict {
                side: "GANG_A".into(),
                node_id: x.start_node,
                reason: format!(
                    "Equal/near-equal gang candidates for {} (runner-up margin {:.3} points)",
                    x.gang_id,
                    (cands[0].score.raw_total - cands[1].score.raw_total).abs()
                ),
                candidate_nodes: ids.iter().copied().collect(),
            });
            for n in &x.ordered_nodes {
                if !state.a_to_b.contains_key(n) {
                    state.blocked_a.insert(*n);
                }
            }
            for n in ids {
                if !state.b_to_a.contains_key(&n) {
                    state.blocked_b.insert(n);
                }
            }
        } else if let Some(best) = cands.into_iter().next() {
            proposed.push(best);
        }
    }
    let mut reverse: BTreeMap<usize, Vec<Candidate>> = BTreeMap::new();
    for c in proposed {
        reverse.entry(c.ib).or_default().push(c);
    }
    for (ib, mut candidates) in reverse {
        candidates.sort_by(|a, b| {
            b.score
                .raw_total
                .total_cmp(&a.score.raw_total)
                .then_with(|| a.ep.total_cmp(&b.ep))
                .then_with(|| a.ia.cmp(&b.ia))
        });
        if candidates.len() > 1 {
            // A target run with multiple source homologs is withheld, even when
            // one ranks higher. Later explicit review may resolve the collision.
            let ids = candidates
                .iter()
                .flat_map(|c| ga[c.ia].ordered_nodes.iter().copied())
                .collect::<BTreeSet<_>>();
            state.ambiguities.push(MappingConflict {
                side: "GANG_B".into(),
                node_id: gb[ib].start_node,
                reason: "Multiple source gangs propose the same target run".into(),
                candidate_nodes: ids.iter().copied().collect(),
            });
            for n in ids {
                if !state.a_to_b.contains_key(&n) {
                    state.blocked_a.insert(n);
                }
            }
            for n in &gb[ib].ordered_nodes {
                if !state.b_to_a.contains_key(n) {
                    state.blocked_b.insert(*n);
                }
            }
            continue;
        }
        let c = candidates.remove(0);
        let x = &ga[c.ia];
        let y = &gb[c.ib];
        if x.ordered_nodes.iter().any(|n| state.blocked_a.contains(n))
            || c.target.iter().any(|n| state.blocked_b.contains(n))
        {
            continue;
        }
        let pairs: Vec<(i32, i32)> = if x.ordered_nodes.len() == c.target.len() {
            x.ordered_nodes
                .iter()
                .copied()
                .zip(c.target.iter().copied())
                .collect()
        } else {
            vec![
                (x.start_node, c.target[0]),
                (x.end_node, *c.target.last().unwrap()),
            ]
        };
        if pairs.iter().any(|(na, nb)| {
            state.a_to_b.get(na).is_some_and(|v| v != nb)
                || state.b_to_a.get(nb).is_some_and(|v| v != na)
        }) {
            continue;
        }
        state.gang_mappings.push(GangMappingEntry {
            gang_id_a: x.gang_id.clone(),
            gang_id_b: y.gang_id.clone(),
            source_nodes: x.ordered_nodes.clone(),
            target_nodes: c.target.clone(),
            reversed: c.reversed,
            endpoint_error_mm: c.ep,
            span_vector_error_mm: c.span,
            score: c.score.clone(),
        });
        // Changed cardinality never causes the internal stations to be zipped.
        if x.ordered_nodes.len() != c.target.len() {
            continue;
        }
        for (i, (na, nb)) in pairs.into_iter().enumerate() {
            if state.a_to_b.contains_key(&na) {
                continue;
            }
            let mut sc = score_node_pair(a, b, na, nb, offset, cfg);
            let endpoint = i == 0 || i + 1 == x.ordered_nodes.len();
            if !endpoint && sc.confidence == ConfidenceBand::Low {
                sc.confidence = ConfidenceBand::Medium;
                sc.reasons
                    .push("UNIQUE_BOUNDED_GANG_INTERNAL_REVIEW".into());
            }
            state.try_bind(
                na,
                nb,
                if endpoint {
                    MatchMethod::MethodBGangEndpoint
                } else {
                    MatchMethod::MethodBGangInternal
                },
                sc,
                Some(x.gang_id.clone()),
                format!(
                    "Unique mutual gang {} ↔ {} station {}",
                    x.gang_id, y.gang_id, i
                ),
            );
        }
    }
}

fn run_topological_walk(
    a: &CiiModel,
    b: &CiiModel,
    adj_a: &BTreeMap<i32, Vec<PhysicalEdge>>,
    adj_b: &BTreeMap<i32, Vec<PhysicalEdge>>,
    offset: [f64; 3],
    opts: &MappingOptions,
    state: &mut MappingState,
) {
    loop {
        let mut proposals_a_to_b: BTreeMap<i32, Vec<(i32, f64, i32, i32)>> = BTreeMap::new();
        let mut proposals_b_to_a: BTreeMap<i32, BTreeSet<i32>> = BTreeMap::new();

        let anchor_pairs: Vec<(i32, i32)> =
            state.a_to_b.iter().map(|(&na, &nb)| (na, nb)).collect();

        for (ua, ub) in anchor_pairs {
            let (Some(ea_list), Some(eb_list)) = (adj_a.get(&ua), adj_b.get(&ub)) else {
                continue;
            };
            let unmatched_a: Vec<&PhysicalEdge> = ea_list
                .iter()
                .filter(|e| !state.a_to_b.contains_key(&e.neighbor))
                .collect();
            let unmatched_b: Vec<&PhysicalEdge> = eb_list
                .iter()
                .filter(|e| !state.b_to_a.contains_key(&e.neighbor))
                .collect();

            for ea in &unmatched_a {
                let cands: Vec<(i32, f64)> = unmatched_b
                    .iter()
                    .filter_map(|eb| {
                        let err = vec_dist(ea.delta, eb.delta);
                        if err <= opts.vector_tol_mm {
                            Some((eb.neighbor, err))
                        } else {
                            None
                        }
                    })
                    .collect();

                if cands.len() == 1 {
                    let (vb, err) = cands[0];
                    proposals_a_to_b
                        .entry(ea.neighbor)
                        .or_default()
                        .push((vb, err, ua, ub));
                    proposals_b_to_a.entry(vb).or_default().insert(ea.neighbor);
                }
            }
        }

        let mut bound_any = false;
        for (va, list) in proposals_a_to_b {
            if state.a_to_b.contains_key(&va) {
                continue;
            }
            let distinct_vb: BTreeSet<i32> = list.iter().map(|x| x.0).collect();
            if distinct_vb.len() != 1 {
                continue;
            }
            let vb = *distinct_vb.iter().next().unwrap();
            if state.b_to_a.contains_key(&vb) {
                continue;
            }
            if proposals_b_to_a.get(&vb).map(|s| s.len()).unwrap_or(0) != 1 {
                continue;
            }

            let best = list.iter().min_by(|x, y| x.1.total_cmp(&y.1)).unwrap();
            let mut sc = score_node_pair(a, b, va, vb, offset, &opts.scoring);
            if sc.coord_delta_mm.is_none() && !sc.size_changed && !sc.wall_changed {
                sc.confidence = ConfidenceBand::Medium;
                sc.reasons
                    .push("GEOMETRY_UNVERIFIED_TOPOLOGICAL_CANDIDATE".into());
            }
            let detail = format!(
                "TopologicalWalk from {} <-> {} (vec_err={:.3}mm) [{}]",
                best.2,
                best.3,
                best.1,
                sc.reasons.join(", ")
            );
            if state.try_bind(va, vb, MatchMethod::TopologicalWalk, sc, None, detail) {
                bound_any = true;
            }
        }

        if !bound_any {
            break;
        }
    }
}

fn run_cnode_and_bend_partner_matching(
    a: &CiiModel,
    b: &CiiModel,
    offset: [f64; 3],
    opts: &MappingOptions,
    state: &mut MappingState,
) {
    let anchor_pairs: Vec<(i32, i32)> = state.a_to_b.iter().map(|(&na, &nb)| (na, nb)).collect();

    for (ua, ub) in &anchor_pairs {
        let (Some(na), Some(nb)) = (a.nodes.get(ua), b.nodes.get(ub)) else {
            continue;
        };

        let slots_a: Vec<_> = na
            .attached_aux
            .iter()
            .filter(|r| r.kind == AuxKind::Restrant && r.role == NodeAttachmentRole::PrimaryNode)
            .filter_map(|r| r.resolved_block.as_ref())
            .flat_map(decode_restraint_block)
            .filter(|s| s.node == *ua && s.connecting_node > 0)
            .collect();

        let slots_b: Vec<_> = nb
            .attached_aux
            .iter()
            .filter(|r| r.kind == AuxKind::Restrant && r.role == NodeAttachmentRole::PrimaryNode)
            .filter_map(|r| r.resolved_block.as_ref())
            .flat_map(decode_restraint_block)
            .filter(|s| s.node == *ub && s.connecting_node > 0)
            .collect();

        for sa in &slots_a {
            if state.a_to_b.contains_key(&sa.connecting_node) {
                continue;
            }
            let matching_c: BTreeSet<i32> = slots_b
                .iter()
                .filter(|sb| {
                    !state.b_to_a.contains_key(&sb.connecting_node)
                        && (sa.type_code - sb.type_code).abs() < 1e-3
                        && (sa.xcos - sb.xcos).abs() < 1e-3
                        && (sa.ycos - sb.ycos).abs() < 1e-3
                        && (sa.zcos - sb.zcos).abs() < 1e-3
                })
                .map(|sb| sb.connecting_node)
                .collect();

            if matching_c.len() == 1 {
                let cb = *matching_c.iter().next().unwrap();
                let mut sc = score_node_pair(a, b, sa.connecting_node, cb, offset, &opts.scoring);
                if sc.coord_delta_mm.is_none() {
                    sc.confidence = ConfidenceBand::Medium;
                    sc.reasons
                        .push("GEOMETRY_UNVERIFIED_TOPOLOGICAL_CANDIDATE".into());
                    sc.reasons.push("CNODE_PARTNER_MATCH".into());
                }
                state.try_bind(
                    sa.connecting_node,
                    cb,
                    MatchMethod::CNodePartner,
                    sc,
                    None,
                    format!("CNODE partner on mapped node {} <-> {}", ua, ub),
                );
            }
        }
    }

    // Bend intermediate node partner matching
    for ea in &a.elements {
        let (Some(&ptr_a), Some(&mb_from), Some(&mb_to)) = (
            ea.pointers.get(&AuxKind::Bend),
            state.a_to_b.get(&ea.from_node),
            state.a_to_b.get(&ea.to_node),
        ) else {
            continue;
        };
        let Some(bend_a) = a
            .aux_blocks
            .get(&AuxKind::Bend)
            .and_then(|v| v.get(ptr_a.saturating_sub(1)))
            .and_then(DecodedBend::from_block)
        else {
            continue;
        };

        let matching_eb: Vec<_> = b
            .elements
            .iter()
            .filter(|eb| {
                eb.pointers.contains_key(&AuxKind::Bend)
                    && ((eb.from_node == mb_from && eb.to_node == mb_to)
                        || (eb.from_node == mb_to && eb.to_node == mb_from))
            })
            .collect();
        if matching_eb.len() != 1 {
            continue;
        }
        let eb = matching_eb[0];
        let Some(&ptr_b) = eb.pointers.get(&AuxKind::Bend) else {
            continue;
        };
        let Some(bend_b) = b
            .aux_blocks
            .get(&AuxKind::Bend)
            .and_then(|v| v.get(ptr_b.saturating_sub(1)))
            .and_then(DecodedBend::from_block)
        else {
            continue;
        };

        for (na_mid, nb_mid, ang_a, ang_b) in [
            (bend_a.node1, bend_b.node1, bend_a.angle1, bend_b.angle1),
            (bend_a.node2, bend_b.node2, bend_a.angle2, bend_b.angle2),
            (bend_a.node3, bend_b.node3, bend_a.angle3, bend_b.angle3),
        ] {
            if na_mid > 0 && nb_mid > 0 && (ang_a - ang_b).abs() <= 1e-2 {
                let mut sc = score_node_pair(a, b, na_mid, nb_mid, offset, &opts.scoring);
                if sc.coord_delta_mm.is_none() {
                    sc.confidence = ConfidenceBand::Medium;
                    sc.reasons
                        .push("GEOMETRY_UNVERIFIED_TOPOLOGICAL_CANDIDATE".into());
                    sc.reasons.push(format!("BEND_ANGLE={ang_a}"));
                }
                state.try_bind(
                    na_mid,
                    nb_mid,
                    MatchMethod::CNodePartner,
                    sc,
                    None,
                    format!("Intermediate BEND node (angle={ang_a})"),
                );
            }
        }
    }
}

/// Calibrates global 3D coordinate offset `[dx, dy, dz]` (`pos_b - pos_a`) via:
/// 1. Explicit `coord_offset_b_minus_a` option
/// 2. Explicit Base Anchor pairs (`explicit_map`)
/// 3. Automatic zero-anchor voting across unique `NODENAME` pairs (weight 3) and
///    unique local physical edge-vector fingerprints `(degree, sorted rounded (dx, dy, dz))`
///    (weight 2), quantized to 5 mm bins with component-wise median consensus.
fn automatic_frame(
    a: &CiiModel,
    b: &CiiModel,
    adj_a: &BTreeMap<i32, Vec<PhysicalEdge>>,
    adj_b: &BTreeMap<i32, Vec<PhysicalEdge>>,
) -> ([f64; 3], bool, usize, usize) {
    // Zero-anchor automatic voting calibration
    let mut votes: BTreeMap<(i64, i64, i64), usize> = BTreeMap::new();
    let mut raw_bins: BTreeMap<(i64, i64, i64), Vec<[f64; 3]>> = BTreeMap::new();

    let mut cast_vote = |pa: [f64; 3], pb: [f64; 3], weight: usize| {
        let d = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
        let key = (
            (d[0] / 5.0).round() as i64,
            (d[1] / 5.0).round() as i64,
            (d[2] / 5.0).round() as i64,
        );
        *votes.entry(key).or_insert(0) += weight;
        raw_bins.entry(key).or_default().push(d);
    };

    // Vote source 1: unique NODENAME pairs (weight 3)
    let mut names_a: BTreeMap<&str, Vec<i32>> = BTreeMap::new();
    let mut names_b: BTreeMap<&str, Vec<i32>> = BTreeMap::new();
    for (&n, r) in &a.nodes {
        if let Some(nm) = r
            .node_name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            names_a.entry(nm).or_default().push(n);
        }
    }
    for (&n, r) in &b.nodes {
        if let Some(nm) = r
            .node_name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            names_b.entry(nm).or_default().push(n);
        }
    }
    for (nm, la) in names_a {
        if la.len() == 1 {
            if let Some(lb) = names_b.get(nm) {
                if lb.len() == 1 {
                    if let (Some(pa), Some(pb)) = (
                        a.nodes.get(&la[0]).and_then(node_coords),
                        b.nodes.get(&lb[0]).and_then(node_coords),
                    ) {
                        cast_vote(pa, pb, 3);
                    }
                }
            }
        }
    }

    // Vote source 2: unique local edge-vector fingerprint (weight 2)
    let make_sig = |edges: &[PhysicalEdge]| -> Vec<(i64, i64, i64)> {
        let mut s: Vec<(i64, i64, i64)> = edges
            .iter()
            .map(|e| {
                (
                    (e.delta[0] * 10.0).round() as i64,
                    (e.delta[1] * 10.0).round() as i64,
                    (e.delta[2] * 10.0).round() as i64,
                )
            })
            .collect();
        s.sort_unstable();
        s
    };

    let mut sigs_a: BTreeMap<Vec<(i64, i64, i64)>, Vec<i32>> = BTreeMap::new();
    let mut sigs_b: BTreeMap<Vec<(i64, i64, i64)>, Vec<i32>> = BTreeMap::new();
    for (&n, edges) in adj_a {
        if !edges.is_empty() && a.nodes.get(&n).and_then(node_coords).is_some() {
            sigs_a.entry(make_sig(edges)).or_default().push(n);
        }
    }
    for (&n, edges) in adj_b {
        if !edges.is_empty() && b.nodes.get(&n).and_then(node_coords).is_some() {
            sigs_b.entry(make_sig(edges)).or_default().push(n);
        }
    }
    for (sig, la) in sigs_a {
        if la.len() == 1 {
            if let Some(lb) = sigs_b.get(&sig) {
                if lb.len() == 1 {
                    if let (Some(pa), Some(pb)) = (
                        a.nodes.get(&la[0]).and_then(node_coords),
                        b.nodes.get(&lb[0]).and_then(node_coords),
                    ) {
                        cast_vote(pa, pb, 2);
                    }
                }
            }
        }
    }

    let Some((&best_key, &winning)) = votes.iter().max_by_key(|&(_, &v)| v) else {
        return ([0.0, 0.0, 0.0], false, 0, 0);
    };
    let runner_up = votes
        .iter()
        .filter(|(k, _)| **k != best_key)
        .map(|(_, v)| *v)
        .max()
        .unwrap_or(0);
    let Some(ds) = raw_bins.get(&best_key) else {
        return ([0.0, 0.0, 0.0], false, 0, 0);
    };
    let median_axis = |axis: usize| -> f64 {
        let mut vals: Vec<f64> = ds.iter().map(|v| v[axis]).collect();
        vals.sort_by(|x, y| x.total_cmp(y));
        vals[vals.len() / 2]
    };
    (
        [median_axis(0), median_axis(1), median_axis(2)],
        ds.len() >= 2 && winning >= 4 && winning > runner_up,
        winning,
        runner_up,
    )
}

/// Extracts unmapped internal sub-gang chains bounded by already-mapped anchor nodes
/// (handles relocated internal nodes such as `205 -> 20205` shifted `200 mm` in `TARGET1`
/// or `255 -> 10255` shifted `200 mm` in `TARGET2` even when relocation exceeds `coord_tol_mm`).
fn extract_mapped_bounded_subgangs(
    adj: &BTreeMap<i32, Vec<PhysicalEdge>>,
    mapped_nodes: &BTreeSet<i32>,
) -> Vec<Vec<i32>> {
    let mut chains = Vec::new();
    let mut visited_edges: BTreeSet<usize> = BTreeSet::new();

    for &start in mapped_nodes {
        let Some(edges) = adj.get(&start) else {
            continue;
        };
        for first in edges {
            if mapped_nodes.contains(&first.neighbor) || visited_edges.contains(&first.elem_index) {
                continue;
            }
            let mut chain = vec![start];
            let mut curr_edge = first.clone();
            loop {
                visited_edges.insert(curr_edge.elem_index);
                let nxt = curr_edge.neighbor;
                chain.push(nxt);
                if mapped_nodes.contains(&nxt) {
                    break;
                }
                let Some(nxt_edges) = adj.get(&nxt) else {
                    break;
                };
                if nxt_edges.len() != 2 {
                    break;
                }
                let Some(follow) = nxt_edges.iter().find(|e| {
                    e.elem_index != curr_edge.elem_index && !visited_edges.contains(&e.elem_index)
                }) else {
                    break;
                };
                curr_edge = follow.clone();
            }
            if chain.len() >= 3 && mapped_nodes.contains(chain.last().unwrap()) {
                chains.push(chain);
            }
        }
    }
    chains
}

/// **Method B Sub-Gang Matcher**: pairs unmapped internal runs between already-mapped boundary
/// nodes (both forward and reversed) when internal node count matches 1-to-1.
fn run_method_b_subgangs(
    a: &CiiModel,
    b: &CiiModel,
    adj_a: &BTreeMap<i32, Vec<PhysicalEdge>>,
    adj_b: &BTreeMap<i32, Vec<PhysicalEdge>>,
    offset: [f64; 3],
    opts: &MappingOptions,
    state: &mut MappingState,
) {
    let mapped_a: BTreeSet<i32> = state.a_to_b.keys().copied().collect();
    let mapped_b: BTreeSet<i32> = state.b_to_a.keys().copied().collect();
    let chains_a = extract_mapped_bounded_subgangs(adj_a, &mapped_a);
    let chains_b = extract_mapped_bounded_subgangs(adj_b, &mapped_b);

    for ca in chains_a {
        let sa = ca[0];
        let ea = *ca.last().unwrap();
        let (Some(&want_sb), Some(&want_eb)) = (state.a_to_b.get(&sa), state.a_to_b.get(&ea))
        else {
            continue;
        };

        let mut matches: Vec<(Vec<i32>, bool)> = Vec::new();
        for cb in &chains_b {
            if cb.len() != ca.len() {
                continue;
            }
            let sb = cb[0];
            let eb = *cb.last().unwrap();
            if sb == want_sb && eb == want_eb {
                matches.push((cb.clone(), false));
            } else if sb == want_eb && eb == want_sb {
                matches.push((cb.iter().copied().rev().collect(), true));
            }
        }

        if matches.len() != 1 {
            if matches.len() > 1 {
                let ids = matches
                    .iter()
                    .flat_map(|(c, _)| c.iter().copied())
                    .collect::<BTreeSet<_>>();
                state.ambiguities.push(MappingConflict {
                    side: "SUBGANG".into(),
                    node_id: sa,
                    reason: "Multiple bounded target paths with same endpoints and cardinality"
                        .into(),
                    candidate_nodes: ids.iter().copied().collect(),
                });
                for n in &ca[1..ca.len() - 1] {
                    state.blocked_a.insert(*n);
                }
                for n in ids {
                    if !state.b_to_a.contains_key(&n) {
                        state.blocked_b.insert(n);
                    }
                }
            }
            continue;
        }
        let (target_chain, reversed) = matches.into_iter().next().unwrap();
        if ca.iter().any(|n| state.blocked_a.contains(n))
            || target_chain.iter().any(|n| state.blocked_b.contains(n))
        {
            continue;
        }
        let (Some(sa_xyz), Some(ea_xyz), Some(sb_xyz), Some(eb_xyz)) = (
            a.nodes.get(&sa).and_then(node_coords),
            a.nodes.get(&ea).and_then(node_coords),
            b.nodes.get(&want_sb).and_then(node_coords),
            b.nodes.get(&want_eb).and_then(node_coords),
        ) else {
            continue;
        };
        let ep_error = vec_dist(
            [
                sa_xyz[0] + offset[0],
                sa_xyz[1] + offset[1],
                sa_xyz[2] + offset[2],
            ],
            sb_xyz,
        )
        .max(vec_dist(
            [
                ea_xyz[0] + offset[0],
                ea_xyz[1] + offset[1],
                ea_xyz[2] + offset[2],
            ],
            eb_xyz,
        ));
        let span_error = vec_dist(
            [
                ea_xyz[0] - sa_xyz[0],
                ea_xyz[1] - sa_xyz[1],
                ea_xyz[2] - sa_xyz[2],
            ],
            [
                eb_xyz[0] - sb_xyz[0],
                eb_xyz[1] - sb_xyz[1],
                eb_xyz[2] - sb_xyz[2],
            ],
        );
        if ep_error.max(span_error) > opts.scoring.coord_tol_mm {
            continue;
        }
        let gang_id = compact_gang_id("SUBGANG", &ca);

        let gang_score = evaluate_match_score(
            Some(ep_error.max(span_error)),
            &a.nodes
                .get(&sa)
                .map(|r| r.incident_diameters.clone())
                .unwrap_or_default(),
            &b.nodes
                .get(&want_sb)
                .map(|r| r.incident_diameters.clone())
                .unwrap_or_default(),
            &a.nodes
                .get(&sa)
                .map(|r| r.incident_wall_thicknesses.clone())
                .unwrap_or_default(),
            &b.nodes
                .get(&want_sb)
                .map(|r| r.incident_wall_thicknesses.clone())
                .unwrap_or_default(),
            &opts.scoring,
        );
        state.gang_mappings.push(GangMappingEntry {
            gang_id_a: gang_id.clone(),
            gang_id_b: compact_gang_id("SUBGANG", &target_chain),
            source_nodes: ca.clone(),
            target_nodes: target_chain.clone(),
            reversed,
            endpoint_error_mm: ep_error,
            span_vector_error_mm: span_error,
            score: gang_score,
        });

        for idx in 1..(ca.len() - 1) {
            let na = ca[idx];
            let nb = target_chain[idx];
            if state.a_to_b.contains_key(&na) || state.b_to_a.contains_key(&nb) {
                continue;
            }
            let mut sc = score_node_pair(a, b, na, nb, offset, &opts.scoring);
            if sc.confidence == ConfidenceBand::Low {
                sc.confidence = ConfidenceBand::Medium;
                sc.reasons.push("UNIQUE_BOUNDED_SUBGANG_REVIEW".into());
            }
            let detail = format!(
                "Method B sub-gang internal #{idx} ({gang_id}) [{}]",
                sc.reasons.join(", ")
            );
            state.try_bind(
                na,
                nb,
                MatchMethod::MethodBGangInternal,
                sc,
                Some(gang_id.clone()),
                detail,
            );
        }
    }
}

/// Runs the deterministic, fail-closed Node & Gang-of-Pipe Correspondence Solver.
pub fn build_node_mapping(a: &CiiModel, b: &CiiModel, opts: &MappingOptions) -> NodeMappingResult {
    let mut state = MappingState::new();
    let adj_a = build_physical_adj(a);
    let adj_b = build_physical_adj(b);
    let (auto_offset, auto_reliable, winning_votes, runner_up_votes) =
        automatic_frame(a, b, &adj_a, &adj_b);
    let mut offset = auto_offset;
    let mut valid_anchors = Vec::new();
    let mut reverse_counts: BTreeMap<i32, Vec<i32>> = BTreeMap::new();
    for (&na, &nb) in &opts.explicit_map {
        reverse_counts.entry(nb).or_default().push(na);
    }
    if let Err(reason) = opts.validate() {
        state.ambiguities.push(MappingConflict {
            side: "OPTIONS".into(),
            node_id: 0,
            reason,
            candidate_nodes: vec![],
        });
    }
    for (&na, &nb) in &opts.explicit_map {
        let (Some(ra), Some(rb)) = (a.nodes.get(&na), b.nodes.get(&nb)) else {
            state.ambiguities.push(MappingConflict{side:"OVERRIDE".into(),node_id:if a.nodes.contains_key(&na){nb}else{na},reason:format!("Explicit anchor {na}→{nb} references a missing literal node; numbering offsets are not anchors."),candidate_nodes:vec![na,nb]});
            continue;
        };
        if reverse_counts[&nb].len() > 1 {
            state.ambiguities.push(MappingConflict {
                side: "OVERRIDE".into(),
                node_id: nb,
                reason: "Many-to-one explicit anchors; rejected before alignment".into(),
                candidate_nodes: reverse_counts[&nb].clone(),
            });
            continue;
        }
        let delta = match (node_coords(ra), node_coords(rb)) {
            (Some(pa), Some(pb)) => Some([pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]]),
            _ => None,
        };
        if auto_reliable && delta.is_some_and(|d| vec_dist(d, auto_offset) > 5.0) {
            state.ambiguities.push(MappingConflict{side:"OVERRIDE".into(),node_id:na,reason:format!("Anchor {na}→{nb} disagrees with independently voted frame by {:.3} mm (>5 mm); not used",vec_dist(delta.unwrap(),auto_offset)),candidate_nodes:vec![nb]});
            continue;
        }
        if delta.is_none() {
            state.ambiguities.push(MappingConflict {
                side: "OVERRIDE".into(),
                node_id: na,
                reason: "Anchor lacks coordinate evidence; diagnostic only, not a calibrated frame"
                    .into(),
                candidate_nodes: vec![nb],
            });
        }
        valid_anchors.push((na, nb, delta));
    }
    let measured: Vec<[f64; 3]> = valid_anchors.iter().filter_map(|x| x.2).collect();
    let consistent = measured.iter().all(|d| {
        measured
            .first()
            .is_none_or(|first| vec_dist(*d, *first) <= 5.0)
    });
    if !consistent {
        state.ambiguities.push(MappingConflict {
            side: "FRAME".into(),
            node_id: 0,
            reason: "Measured anchors disagree by more than 5 mm; no anchor calibration accepted"
                .into(),
            candidate_nodes: vec![],
        });
    }
    if let Some(explicit) = opts.coord_offset_b_minus_a {
        if explicit.iter().any(|x| !x.is_finite())
            || auto_reliable && vec_dist(explicit, auto_offset) > 5.0
            || measured.iter().any(|d| vec_dist(*d, explicit) > 5.0)
        {
            state.ambiguities.push(MappingConflict {
                side: "FRAME".into(),
                node_id: 0,
                reason: "User translation conflicts with coordinate evidence; not used".into(),
                candidate_nodes: vec![],
            });
        } else if state.ambiguities.is_empty() {
            offset = explicit;
        }
    } else if !measured.is_empty() && consistent && state.ambiguities.is_empty() {
        let mut sum = [0.0; 3];
        for d in &measured {
            for i in 0..3 {
                sum[i] += d[i];
            }
        }
        offset = sum.map(|v| v / measured.len() as f64);
    }
    let frame_review = !auto_reliable && measured.len() < 2;
    if frame_review {
        state.ambiguities.push(MappingConflict{side:"FRAME".into(),node_id:0,reason:format!("Frame lacks independently unique voting consensus (winning={winning_votes}, runner-up={runner_up_votes}); correspondence diagnostic only"),candidate_nodes:vec![]});
    }
    // Reject conflicted overrides wholesale, rather than letting them distort all
    // nearby IDs. Independent inference can still be displayed for review.
    if state.ambiguities.iter().all(|c| c.side == "FRAME") && consistent {
        for (na, nb, delta) in valid_anchors {
            if delta.is_none() {
                continue;
            }
            let mut sc = score_node_pair(a, b, na, nb, offset, &opts.scoring);
            sc.reasons.insert(0, "EXPLICIT_REVIEWED_NODE_PAIR".into());
            state.try_bind(
                na,
                nb,
                MatchMethod::ExplicitAnchor,
                sc,
                None,
                "Explicit literal anchor with coordinate evidence".into(),
            );
        }
    }

    // -------------------------------------------------------------------------
    // Method A / Method B Dispatch
    // -------------------------------------------------------------------------
    if opts.validate().is_ok() {
        match opts.mode {
            MappingMode::MethodA => {
                run_method_a_weighted(a, b, offset, opts, &mut state);
            }
            MappingMode::MethodB => {
                run_method_b_gangs(a, b, offset, opts, &mut state);
                if opts.enable_topological_walk {
                    run_topological_walk(a, b, &adj_a, &adj_b, offset, opts, &mut state);
                }
            }
            MappingMode::HybridAB => {
                // 1. Method A locks exact / high-scoring spatial nodes (<= coord_tol_mm)
                run_method_a_weighted(a, b, offset, opts, &mut state);
                // 2. Method B resolves maximal Gangs of Pipe + mapped-bounded Sub-Gangs
                //    (handles 200mm-relocated 205 -> 20205, 255 -> 10255, and resized 250-270)
                run_method_b_gangs(a, b, offset, opts, &mut state);
                run_method_b_subgangs(a, b, &adj_a, &adj_b, offset, opts, &mut state);
                // 3. Topological walk covers remaining unseeded chains connected to anchors
                if opts.enable_topological_walk {
                    run_topological_walk(a, b, &adj_a, &adj_b, offset, opts, &mut state);
                }
            }
        }

        // -------------------------------------------------------------------------
        // Unique NODENAME fallback (for unseeded nodes carrying unique tags)
        // -------------------------------------------------------------------------
        if opts.enable_nodename_matching {
            let mut names_a: BTreeMap<String, Vec<i32>> = BTreeMap::new();
            let mut names_b: BTreeMap<String, Vec<i32>> = BTreeMap::new();
            for (&na, rec) in &a.nodes {
                if let Some(name) = rec
                    .node_name
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                {
                    names_a.entry(name.to_string()).or_default().push(na);
                }
            }
            for (&nb, rec) in &b.nodes {
                if let Some(name) = rec
                    .node_name
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                {
                    names_b.entry(name.to_string()).or_default().push(nb);
                }
            }
            for (name, ids_a) in names_a {
                if ids_a.len() == 1 {
                    if let Some(ids_b) = names_b.get(&name) {
                        if ids_b.len() == 1 {
                            let na = ids_a[0];
                            let nb = ids_b[0];
                            let sc = score_node_pair(a, b, na, nb, offset, &opts.scoring);
                            state.try_bind(
                                na,
                                nb,
                                MatchMethod::NodeNameUnique,
                                sc,
                                None,
                                format!("Unique NODENAME '{name}' match"),
                            );
                        }
                    }
                }
            }
        }

        // Post-NODENAME topological walk + sub-gang closure (closes shifted pipe racks)
        if opts.enable_topological_walk {
            run_topological_walk(a, b, &adj_a, &adj_b, offset, opts, &mut state);
        }
        if matches!(opts.mode, MappingMode::HybridAB | MappingMode::MethodB) {
            run_method_b_subgangs(a, b, &adj_a, &adj_b, offset, opts, &mut state);
        }

        // -------------------------------------------------------------------------
        // CNODE & Bend Intermediate Partner Matching + Re-walk
        // -------------------------------------------------------------------------
        if opts.enable_cnode_partner_matching {
            let before = state.mappings.len();
            run_cnode_and_bend_partner_matching(a, b, offset, opts, &mut state);
            if opts.enable_topological_walk && state.mappings.len() > before {
                run_topological_walk(a, b, &adj_a, &adj_b, offset, opts, &mut state);
            }
        }

        // -------------------------------------------------------------------------
        // Optional Exact ID Fallback (disabled by default to enforce non-authoritative offsets)
        // -------------------------------------------------------------------------
        if opts.allow_exact_id_fallback {
            let common_ids: Vec<i32> = a
                .nodes
                .keys()
                .copied()
                .filter(|id| {
                    b.nodes.contains_key(id)
                        && !state.a_to_b.contains_key(id)
                        && !state.b_to_a.contains_key(id)
                        && !state.blocked_a.contains(id)
                        && !state.blocked_b.contains(id)
                })
                .collect();

            for id in common_ids {
                let mut sc = score_node_pair(a, b, id, id, offset, &opts.scoring);
                sc.confidence = ConfidenceBand::Low;
                sc.reasons
                    .push("IDENTICAL_ID_NOT_PHYSICAL_AUTHORITY".into());
                state.try_bind(
                    id,
                    id,
                    MatchMethod::ExactNodeIdFallback,
                    sc,
                    None,
                    "Exact node ID fallback".into(),
                );
            }
        }
    } // valid configuration only
    if frame_review {
        for m in &mut state.mappings {
            if m.confidence == ConfidenceBand::High {
                m.confidence = ConfidenceBand::Medium;
                m.score.confidence = ConfidenceBand::Medium;
                m.score.reasons.push("FRAME_CONSENSUS_UNVERIFIED".into());
            }
        }
    }
    state.mappings.sort_by_key(|m| (m.node_a, m.node_b));
    let unmapped_a: Vec<i32> = a
        .nodes
        .keys()
        .copied()
        .filter(|id| !state.a_to_b.contains_key(id))
        .collect();
    let unmapped_b: Vec<i32> = b
        .nodes
        .keys()
        .copied()
        .filter(|id| !state.b_to_a.contains_key(id))
        .collect();

    let mut by_method: BTreeMap<String, usize> = BTreeMap::new();
    let mut renumbered_count = 0usize;
    let mut high_confidence_count = 0usize;
    let mut medium_confidence_count = 0usize;
    let mut low_confidence_count = 0usize;

    for m in &state.mappings {
        *by_method.entry(m.method.as_str().to_string()).or_insert(0) += 1;
        if m.renumbered {
            renumbered_count += 1;
        }
        match m.confidence {
            ConfidenceBand::High => high_confidence_count += 1,
            ConfidenceBand::Medium => medium_confidence_count += 1,
            ConfidenceBand::Low | ConfidenceBand::Ambiguous => low_confidence_count += 1,
        }
    }

    let summary = MappingSummary {
        mode: opts.mode,
        calibrated_offset_mm: offset,
        total_nodes_a: a.nodes.len(),
        total_nodes_b: b.nodes.len(),
        mapped_count: state.mappings.len(),
        renumbered_count,
        high_confidence_count,
        medium_confidence_count,
        low_confidence_count,
        gang_mapped_count: state.gang_mappings.len(),
        unmapped_a_count: unmapped_a.len(),
        unmapped_b_count: unmapped_b.len(),
        ambiguity_count: state.ambiguities.len(),
        by_method,
    };

    NodeMappingResult {
        mappings: state.mappings,
        gang_mappings: state.gang_mappings,
        a_to_b: state.a_to_b,
        b_to_a: state.b_to_a,
        unmapped_a,
        unmapped_b,
        ambiguities: state.ambiguities,
        summary,
    }
}
