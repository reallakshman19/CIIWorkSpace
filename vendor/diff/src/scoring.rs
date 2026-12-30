//! Weighted multi-criteria scoring and confidence classification for
//! **Method A** (Coordinate / Pipe Size / Wall Thickness) and
//! **Method B** (Gang of Pipe / Pipe Size / Wall Thickness).

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum MappingMode {
    /// Method A only: weighted Coordinate (+-100mm, w=50) / OD (+-10%, w=30) / WT (+-10%, w=30).
    MethodA,
    /// Method B only: Gang-of-Pipe topological chains (+-100mm, w=50) / OD (+-10%, w=30) / WT (+-10%, w=30).
    MethodB,
    /// Combined (default): Method A exact/spatial + Method B Gang-of-Pipe + Topological Walk + CNODE partners.
    HybridAB,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum ConfidenceBand {
    High,
    Medium,
    Low,
    Ambiguous,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScoringConfig {
    /// Coordinate / Gang-span tolerance in mm (default `100.0`, i.e., `+-100 mm`).
    #[serde(default = "default_coord_tol")]
    pub coord_tol_mm: f64,
    /// Weight assigned to Coordinate (Method A) or Gang geometry (Method B) (default `50.0`).
    #[serde(default = "default_coord_weight")]
    pub coord_weight: f64,

    /// Pipe OD tolerance in percent (default `10.0`, i.e., `+-10%`).
    #[serde(default = "default_size_tol_pct")]
    pub size_tol_pct: f64,
    /// Weight assigned to Pipe OD agreement (default `30.0`).
    #[serde(default = "default_size_weight")]
    pub size_weight: f64,

    /// Pipe Wall Thickness tolerance in percent (default `10.0`, i.e., `+-10%`).
    #[serde(default = "default_wall_tol_pct")]
    pub wall_tol_pct: f64,
    /// Weight assigned to Wall Thickness agreement (default `30.0`).
    #[serde(default = "default_wall_weight")]
    pub wall_weight: f64,

    /// Location delta threshold (mm) above which confidence downgrades from HIGH to MEDIUM (default `25.0 mm`).
    #[serde(default = "default_high_conf_loc_mm")]
    pub high_confidence_max_coord_delta_mm: f64,
    /// Minimum normalized weighted score (`0..100`) to accept a candidate match (default `40.0`).
    #[serde(default = "default_min_accept_score")]
    pub min_accept_score_pct: f64,
    /// Minimum point margin between best and second-best candidate before failing closed as Ambiguous (default `5.0`).
    #[serde(default = "default_ambiguity_margin")]
    pub ambiguity_margin_pts: f64,
    /// Minimum number of nodes defining a Gang of Pipe in Method B (default `3`, i.e., >= 2 consecutive elements).
    #[serde(default = "default_min_gang_nodes")]
    pub min_gang_nodes: usize,
}

fn default_coord_tol() -> f64 {
    100.0
}
fn default_coord_weight() -> f64 {
    50.0
}
fn default_size_tol_pct() -> f64 {
    10.0
}
fn default_size_weight() -> f64 {
    30.0
}
fn default_wall_tol_pct() -> f64 {
    10.0
}
fn default_wall_weight() -> f64 {
    30.0
}
fn default_high_conf_loc_mm() -> f64 {
    25.0
}
fn default_min_accept_score() -> f64 {
    40.0
}
fn default_ambiguity_margin() -> f64 {
    8.0
}
fn default_min_gang_nodes() -> usize {
    3
}

impl Default for ScoringConfig {
    fn default() -> Self {
        Self {
            coord_tol_mm: default_coord_tol(),
            coord_weight: default_coord_weight(),
            size_tol_pct: default_size_tol_pct(),
            size_weight: default_size_weight(),
            wall_tol_pct: default_wall_tol_pct(),
            wall_weight: default_wall_weight(),
            high_confidence_max_coord_delta_mm: default_high_conf_loc_mm(),
            min_accept_score_pct: default_min_accept_score(),
            ambiguity_margin_pts: default_ambiguity_margin(),
            min_gang_nodes: default_min_gang_nodes(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScoreBreakdown {
    pub coord_delta_mm: Option<f64>,
    pub coord_points: f64,
    pub size_delta_pct: Option<f64>,
    pub size_points: f64,
    pub wall_delta_pct: Option<f64>,
    pub wall_points: f64,
    pub raw_total: f64,
    pub max_possible: f64,
    pub normalized_pct: f64,
    pub size_changed: bool,
    pub wall_changed: bool,
    pub location_moved_gt_threshold: bool,
    pub confidence: ConfidenceBand,
    pub reasons: Vec<String>,
}

/// Computes conservative maximum paired relative difference between complete sorted multisets
/// (e.g., incident pipe ODs or wall thicknesses at a node or gang).
pub fn best_relative_delta_pct(a: &[f64], b: &[f64]) -> Option<f64> {
    if a.is_empty() || b.is_empty() {
        return None;
    }
    if a.iter().chain(b).any(|v| !v.is_finite() || *v <= 0.0) {
        return None;
    }
    // Sorted multiset comparison is conservative: a shared trunk cannot mask
    // a changed branch or distinct multiplicity. Exact port ownership is
    // reconciled by the element comparator after topology is known.
    if a.len() != b.len() {
        return Some(100.0);
    }
    let mut aa = a.to_vec();
    let mut bb = b.to_vec();
    aa.sort_by(f64::total_cmp);
    bb.sort_by(f64::total_cmp);
    Some(
        aa.iter()
            .zip(&bb)
            .map(|(x, y)| ((x - y).abs() / x.abs().max(y.abs())) * 100.0)
            .fold(0.0_f64, f64::max),
    )
}

#[inline]
fn linear_decay_score(delta: f64, tol: f64, weight: f64) -> f64 {
    if tol <= 0.0 {
        return if delta <= 1e-6 { weight } else { 0.0 };
    }
    if delta <= 1e-6 {
        weight
    } else if delta >= tol {
        0.0
    } else {
        weight * (1.0 - (delta / tol))
    }
}

/// Evaluates weighted Method A / Method B score and assigns `HIGH`, `MEDIUM`, or `LOW`
/// confidence with explicit engineering rationale strings.
pub fn evaluate_match_score(
    coord_delta_mm: Option<f64>,
    sizes_a: &[f64],
    sizes_b: &[f64],
    walls_a: &[f64],
    walls_b: &[f64],
    cfg: &ScoringConfig,
) -> ScoreBreakdown {
    let max_possible = cfg.coord_weight + cfg.size_weight + cfg.wall_weight;
    let mut reasons = Vec::new();

    let coord_points = match coord_delta_mm {
        Some(d) => linear_decay_score(d, cfg.coord_tol_mm, cfg.coord_weight),
        None => 0.0,
    };

    let size_delta_pct = best_relative_delta_pct(sizes_a, sizes_b);
    let size_points = match size_delta_pct {
        Some(pct) => linear_decay_score(pct, cfg.size_tol_pct, cfg.size_weight),
        None => 0.0,
    };

    let wall_delta_pct = best_relative_delta_pct(walls_a, walls_b);
    let wall_points = match wall_delta_pct {
        Some(pct) => linear_decay_score(pct, cfg.wall_tol_pct, cfg.wall_weight),
        None => 0.0,
    };

    let raw_total = coord_points + size_points + wall_points;
    let normalized_pct = if max_possible > 0.0 {
        (raw_total / max_possible) * 100.0
    } else {
        0.0
    };

    let size_changed = size_delta_pct.map(|p| p > 0.1).unwrap_or(false);
    let wall_changed = wall_delta_pct.map(|p| p > 0.1).unwrap_or(false);
    let location_moved_gt_threshold = coord_delta_mm
        .map(|d| d > cfg.high_confidence_max_coord_delta_mm)
        .unwrap_or(false);

    if let Some(d) = coord_delta_mm {
        if d <= 0.01 {
            reasons.push("COOR_DELTA=0".into());
        } else if location_moved_gt_threshold {
            reasons.push(format!(
                "LOCATION_CHANGED={d:.2}mm (>{:.1}mm)",
                cfg.high_confidence_max_coord_delta_mm
            ));
        } else {
            reasons.push(format!("COOR_DELTA={d:.2}mm"));
        }
    }
    if let Some(p) = size_delta_pct {
        if size_changed {
            reasons.push(format!("SIZE_CHANGED ({p:.1}%)"));
        } else {
            reasons.push("SIZE_SAME".into());
        }
    }
    if let Some(p) = wall_delta_pct {
        if wall_changed {
            reasons.push(format!("WALLTHICKNESS_CHANGED ({p:.1}%)"));
        } else {
            reasons.push("WALLTHICKNESS_SAME".into());
        }
    }

    if coord_delta_mm.is_none() {
        reasons.push("LOCATION_UNKNOWN".into());
    }
    if size_delta_pct.is_none() {
        reasons.push("SIZE_UNKNOWN".into());
    }
    if wall_delta_pct.is_none() {
        reasons.push("WALLTHICKNESS_UNKNOWN".into());
    }
    let confidence = if size_delta_pct.is_some()
        && wall_delta_pct.is_some()
        && !size_changed
        && !wall_changed
        && !location_moved_gt_threshold
        && coord_delta_mm.is_some()
        && normalized_pct >= 85.0
    {
        ConfidenceBand::High
    } else if (size_changed || wall_changed || location_moved_gt_threshold)
        && coord_delta_mm
            .map(|d| d <= cfg.coord_tol_mm * 2.0)
            .unwrap_or(true)
    {
        ConfidenceBand::Medium
    } else if normalized_pct >= cfg.min_accept_score_pct {
        ConfidenceBand::Medium
    } else {
        ConfidenceBand::Low
    };

    ScoreBreakdown {
        coord_delta_mm,
        coord_points,
        size_delta_pct,
        size_points,
        wall_delta_pct,
        wall_points,
        raw_total,
        max_possible,
        normalized_pct,
        size_changed,
        wall_changed,
        location_moved_gt_threshold,
        confidence,
        reasons,
    }
}
