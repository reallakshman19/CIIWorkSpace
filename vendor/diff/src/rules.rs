//! CAESAR II neutral-file section rules and validation ported from
//! `cii14_section_rules.py` and verified against `Writer2` benchmark oracles.

use crate::fixed_width::{parse_fixed_ints, parse_glued_floats, parse_ints_strict};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

pub const ELEMENT_LINES_PER_BLOCK: usize = 15;
pub const UNITS_CONSTANT_LINES: usize = 4;
pub const UNITS_LABEL_LINES: usize = 24;
pub const UNITS_TOTAL_LINES: usize = UNITS_CONSTANT_LINES + UNITS_LABEL_LINES;
pub const RRMAT_VALUES_PER_LINE: usize = 6;
pub const MISCEL_EXECUTION_OPTION_LINES: usize = 4;

pub const SECTION_ORDER_14: &[&str] = &[
    "VERSION", "CONTROL", "ELEMENTS", "AUX_DATA", "NODENAME", "BEND", "RIGID", "EXPJT", "RESTRANT",
    "DISPLMNT", "FORCMNT", "UNIFORM", "WIND", "OFFSETS", "ALLOWBLS", "SIF&TEES", "REDUCERS",
    "FLANGES", "EQUIPMNT", "HANGERS", "MISCEL_1", "UNITS", "COORDS",
];

pub const REQUIRED_SECTIONS_14: &[&str] = &["VERSION", "CONTROL", "ELEMENTS", "MISCEL_1", "UNITS"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum CiiProfile {
    V11,
    V14,
    V45Xml,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum AuxKind {
    Bend,
    Rigid,
    ExpJt,
    Restrant,
    Displmnt,
    Forcmnt,
    Uniform,
    Wind,
    Offsets,
    Allowbls,
    SifTees,
    NodeName,
    Reducers,
    Flanges,
    Equipmnt,
}

impl AuxKind {
    pub const IEL_ORDER: [AuxKind; 15] = [
        AuxKind::Bend,
        AuxKind::Rigid,
        AuxKind::ExpJt,
        AuxKind::Restrant,
        AuxKind::Displmnt,
        AuxKind::Forcmnt,
        AuxKind::Uniform,
        AuxKind::Wind,
        AuxKind::Offsets,
        AuxKind::Allowbls,
        AuxKind::SifTees,
        AuxKind::NodeName,
        AuxKind::Reducers,
        AuxKind::Flanges,
        AuxKind::Equipmnt,
    ];

    pub const NODE_SCOPED: [AuxKind; 8] = [
        AuxKind::Restrant,
        AuxKind::Displmnt,
        AuxKind::Forcmnt,
        AuxKind::SifTees,
        AuxKind::Flanges,
        AuxKind::Equipmnt,
        AuxKind::Bend,
        AuxKind::NodeName,
    ];

    pub fn section_name(self) -> &'static str {
        match self {
            AuxKind::Bend => "BEND",
            AuxKind::Rigid => "RIGID",
            AuxKind::ExpJt => "EXPJT",
            AuxKind::Restrant => "RESTRANT",
            AuxKind::Displmnt => "DISPLMNT",
            AuxKind::Forcmnt => "FORCMNT",
            AuxKind::Uniform => "UNIFORM",
            AuxKind::Wind => "WIND",
            AuxKind::Offsets => "OFFSETS",
            AuxKind::Allowbls => "ALLOWBLS",
            AuxKind::SifTees => "SIF&TEES",
            AuxKind::NodeName => "NODENAME",
            AuxKind::Reducers => "REDUCERS",
            AuxKind::Flanges => "FLANGES",
            AuxKind::Equipmnt => "EQUIPMNT",
        }
    }

    pub fn lines_per_block(self, profile: CiiProfile) -> Option<usize> {
        match (self, profile) {
            (AuxKind::Bend, _) => Some(3),
            (AuxKind::Rigid, _) => Some(1),
            (AuxKind::ExpJt, _) => Some(1),
            (AuxKind::Restrant, _) => Some(24),
            (AuxKind::Displmnt, _) => Some(20),
            (AuxKind::Forcmnt, _) => Some(20),
            (AuxKind::Uniform, _) => Some(6),
            (AuxKind::Wind, _) => Some(1),
            (AuxKind::Offsets, _) => Some(1),
            (AuxKind::Allowbls, CiiProfile::V14) => Some(28),
            (AuxKind::Allowbls, CiiProfile::V11 | CiiProfile::V45Xml) => Some(26),
            (AuxKind::SifTees, CiiProfile::V14) => Some(14),
            (AuxKind::SifTees, CiiProfile::V11 | CiiProfile::V45Xml) => Some(10),
            (AuxKind::Reducers, CiiProfile::V14) => Some(2),
            (AuxKind::Reducers, CiiProfile::V11 | CiiProfile::V45Xml) => Some(1),
            (AuxKind::Flanges, _) => Some(12),
            (AuxKind::Equipmnt, _) => Some(6),
            (AuxKind::NodeName, _) => None,
        }
    }
}

/// Exact `#$ CONTROL` counts aligned with `cii-writer2-benchmark-hanger-oracle.js`
/// and `cii-writer2-benchmark-nodename-oracle.js`:
/// - `[0] = numelt`, `[1] = numnoz`, `[2] = nohgrs`, `[3] = nonam`
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ControlCounts {
    pub numelt: usize,
    pub numnoz: usize,
    pub nohgrs: usize,
    pub nonam: usize,
    pub n4: usize,
    pub n5: usize,
    pub bends: usize,
    pub rigids: usize,
    pub expjts: usize,
    pub restraints: usize,
    pub displmnt: usize,
    pub forcmnt: usize,
    pub uniform: usize,
    pub wind: usize,
    pub offsets: usize,
    pub allowbls: usize,
    pub sif_tees: usize,
    pub nored: usize,
    pub numflg: usize,
    pub equipmnt: usize,
}

impl ControlCounts {
    pub fn expected_blocks(&self, kind: AuxKind) -> Option<usize> {
        match kind {
            AuxKind::Bend => Some(self.bends),
            AuxKind::Rigid => Some(self.rigids),
            AuxKind::ExpJt => Some(self.expjts),
            AuxKind::Restrant => Some(self.restraints),
            AuxKind::Displmnt => Some(self.displmnt),
            AuxKind::Forcmnt => Some(self.forcmnt),
            AuxKind::Uniform => Some(self.uniform),
            AuxKind::Wind => Some(self.wind),
            AuxKind::Offsets => Some(self.offsets),
            AuxKind::Allowbls => Some(self.allowbls),
            AuxKind::SifTees => Some(self.sif_tees),
            AuxKind::Reducers => Some(self.nored),
            AuxKind::Flanges => Some(self.numflg),
            AuxKind::Equipmnt => Some(self.equipmnt),
            AuxKind::NodeName => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ValidationIssue {
    pub code: String,
    pub severity: String,
    pub section: String,
    pub message: String,
    pub expected: Option<String>,
    pub actual: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ValidationReport {
    pub ok: bool,
    pub detected_profile: Option<CiiProfile>,
    pub version_signature: Option<(i32, i32, Option<i32>)>,
    pub issues: Vec<ValidationIssue>,
}

impl ValidationReport {
    pub fn new(
        profile: Option<CiiProfile>,
        version_signature: Option<(i32, i32, Option<i32>)>,
    ) -> Self {
        Self {
            ok: true,
            detected_profile: profile,
            version_signature,
            issues: Vec::new(),
        }
    }

    pub fn add_error(
        &mut self,
        code: &str,
        section: &str,
        message: String,
        expected: Option<String>,
        actual: Option<String>,
    ) {
        self.ok = false;
        self.issues.push(ValidationIssue {
            code: code.to_string(),
            severity: "error".to_string(),
            section: section.to_string(),
            message,
            expected,
            actual,
        });
    }
}

pub fn ceil_div(value: usize, divisor: usize) -> usize {
    assert!(divisor > 0, "divisor must be positive");
    value / divisor + usize::from(value % divisor != 0)
}

pub fn rrmat_line_count(numelt: usize) -> usize {
    ceil_div(numelt, RRMAT_VALUES_PER_LINE)
}

pub fn parse_section_header(line: &str) -> Option<String> {
    let trimmed = line.trim_start_matches('\u{feff}').trim_start();
    let rest = trimmed.strip_prefix("#$")?;
    if !rest.starts_with(char::is_whitespace) {
        return None;
    }
    let name = rest.split_whitespace().next()?;
    if !name.is_empty()
        && name
            .chars()
            .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_' || c == '&')
    {
        Some(name.to_string())
    } else {
        None
    }
}

pub fn parse_sections(cii_text: &str) -> (Vec<String>, BTreeMap<String, Vec<String>>) {
    let mut order = Vec::new();
    let mut map: BTreeMap<String, Vec<String>> = BTreeMap::new();
    let mut current: Option<String> = None;

    for raw in cii_text.lines() {
        let line = raw.trim_end_matches('\r');
        if let Some(header) = parse_section_header(line) {
            order.push(header.clone());
            map.entry(header.clone()).or_default();
            current = Some(header);
        } else if let Some(ref sec) = current {
            if let Some(rows) = map.get_mut(sec) {
                rows.push(line.to_string());
            }
        }
    }

    (order, map)
}

pub fn nonblank_rows(rows: &[String]) -> Vec<&str> {
    rows.iter()
        .map(|s| s.as_str())
        .filter(|s| !s.trim().is_empty())
        .collect()
}

pub fn parse_version_signature(version_rows: &[String]) -> Option<(i32, i32, Option<i32>)> {
    for row in version_rows {
        let nums: Vec<i32> = parse_glued_floats(row)
            .into_iter()
            .map(|v| v.round() as i32)
            .collect();
        if nums.len() >= 2 {
            return Some((nums[0], nums[1], nums.get(2).copied()));
        }
    }
    None
}

pub fn detect_profile(sections: &BTreeMap<String, Vec<String>>) -> CiiProfile {
    if let Some(vrows) = sections.get("VERSION") {
        if let Some((major, release, _)) = parse_version_signature(vrows) {
            if major == 5 {
                return if release >= 14 {
                    CiiProfile::V14
                } else {
                    CiiProfile::V11
                };
            }
            if major == 4 {
                return CiiProfile::V45Xml;
            }
        }
    }
    CiiProfile::V14
}

pub fn parse_control_counts(rows: &[String]) -> Result<ControlCounts, String> {
    if rows.len() != 4 {
        return Err(format!(
            "CONTROL requires exactly 4 rows, got {}",
            rows.len()
        ));
    }
    let mut ints = Vec::with_capacity(20);
    for (i, row) in rows.iter().enumerate() {
        let vals = if i < 3 {
            parse_fixed_ints(row, 6)
        } else {
            parse_fixed_ints(row, 2).or_else(|| parse_fixed_ints(row, 1))
        }
        .ok_or_else(|| format!("CONTROL row {} invalid lexical fixed integer count", i + 1))?;
        ints.extend(vals);
    }
    if !(19..=20).contains(&ints.len()) || ints.iter().any(|v| *v > 1_000_000) {
        return Err(
            "CONTROL record count is outside bounded 1,000,000-record diagnostic scope".into(),
        );
    }

    Ok(ControlCounts {
        numelt: ints[0],
        numnoz: ints[1],
        nohgrs: ints[2],
        nonam: ints[3],
        n4: ints[4],
        n5: ints[5],
        bends: ints[6],
        rigids: ints[7],
        expjts: ints[8],
        restraints: ints[9],
        displmnt: ints[10],
        forcmnt: ints[11],
        uniform: ints[12],
        wind: ints[13],
        offsets: ints[14],
        allowbls: ints[15],
        sif_tees: ints[16],
        nored: ints[17],
        numflg: ints[18],
        equipmnt: ints.get(19).copied().unwrap_or(0),
    })
}

pub fn validate_cii(cii_text: &str, expected_profile: Option<CiiProfile>) -> ValidationReport {
    let (order, sections) = parse_sections(cii_text);
    let profile = expected_profile.unwrap_or_else(|| detect_profile(&sections));
    let version_sig = sections
        .get("VERSION")
        .and_then(|rows| parse_version_signature(rows));
    let mut report = ValidationReport::new(Some(profile), version_sig);

    let present: BTreeSet<&str> = order.iter().map(|s| s.as_str()).collect();
    for &req in REQUIRED_SECTIONS_14 {
        if !present.contains(req) {
            report.add_error(
                "CII14-MISSING-SECTION",
                req,
                format!("Required section #$ {req} is missing."),
                None,
                None,
            );
        }
    }

    let mut counts: BTreeMap<&str, usize> = BTreeMap::new();
    for name in &order {
        *counts.entry(name.as_str()).or_insert(0) += 1;
    }
    for (name, count) in counts {
        if count > 1 {
            report.add_error(
                "CII14-DUPLICATE-SECTION",
                name,
                format!("Section #$ {name} appears {count} times."),
                Some("1".into()),
                Some(count.to_string()),
            );
        }
    }

    let mut last_idx: Option<usize> = None;
    let mut last_name: &str = "";
    for name in &order {
        match SECTION_ORDER_14.iter().position(|&s| s == name.as_str()) {
            None => report.add_error(
                "CII14-UNKNOWN-SECTION",
                name,
                format!("Section #$ {name} is not in the qualified neutral-file section order."),
                None,
                None,
            ),
            Some(idx) => {
                if let Some(prev) = last_idx {
                    if idx < prev {
                        report.add_error(
                            "CII14-SECTION-ORDER",
                            name,
                            format!(
                                "Section #$ {name} appears after #$ {last_name}, violating section order."
                            ),
                            None,
                            None,
                        );
                        continue;
                    }
                }
                last_idx = Some(idx);
                last_name = name.as_str();
            }
        }
    }

    if sections.contains_key("VERSION") {
        match version_sig {
            None => report.add_error(
                "CII14-VERSION-PARSE",
                "VERSION",
                "VERSION signature not found.".into(),
                None,
                None,
            ),
            Some((maj, rel, _)) => {
                if !matches!(
                    (profile, maj, rel),
                    (CiiProfile::V11, 5, 11) | (CiiProfile::V14, 5, 14)
                ) {
                    report.add_error(
                        "CII14-WRONG-VERSION",
                        "VERSION",
                        format!("Unsupported or mismatched neutral-file signature {maj}/{rel} for {profile:?}. Only explicit v11 and v14 text layouts are inspected."),
                        Some("5 11 or 5 14 with matching profile".into()),
                        Some(format!("{maj} {rel}")),
                    );
                }
            }
        }
    }

    let Some(control_rows) = sections.get("CONTROL") else {
        return report;
    };
    let control = match parse_control_counts(control_rows) {
        Ok(c) => c,
        Err(e) => {
            report.add_error("CII14-CONTROL-PARSE", "CONTROL", e, None, None);
            return report;
        }
    };

    let elem_rows = sections.get("ELEMENTS").map(|r| r.len()).unwrap_or(0);
    let expected_elem = control.numelt * ELEMENT_LINES_PER_BLOCK;
    if elem_rows != expected_elem {
        report.add_error(
            "CII14-ELEMENTS-ROW-COUNT",
            "ELEMENTS",
            format!(
                "#$ ELEMENTS has {elem_rows} rows; expected {expected_elem} ({} x {ELEMENT_LINES_PER_BLOCK}).",
                control.numelt
            ),
            Some(expected_elem.to_string()),
            Some(elem_rows.to_string()),
        );
    }

    for kind in AuxKind::IEL_ORDER {
        let (Some(width), Some(blocks)) =
            (kind.lines_per_block(profile), control.expected_blocks(kind))
        else {
            continue;
        };
        let sec = kind.section_name();
        let actual = sections.get(sec).map(|r| r.len()).unwrap_or(0);
        let expected = blocks * width;
        if actual != expected {
            report.add_error(
                "CII14-AUX-ROW-COUNT",
                sec,
                format!(
                    "#$ {sec} has {actual} payload rows; expected {expected} ({blocks} blocks x {width} rows)."
                ),
                Some(expected.to_string()),
                Some(actual.to_string()),
            );
        }
    }

    let units_rows = sections.get("UNITS").map(|r| r.len()).unwrap_or(0);
    if units_rows != UNITS_TOTAL_LINES {
        report.add_error(
            "CII14-UNITS-ROW-COUNT",
            "UNITS",
            format!("#$ UNITS has {units_rows} rows; expected {UNITS_TOTAL_LINES}."),
            Some(UNITS_TOTAL_LINES.to_string()),
            Some(units_rows.to_string()),
        );
    }

    let misc_rows = sections
        .get("MISCEL_1")
        .map(|r| nonblank_rows(r).len())
        .unwrap_or(0);
    let minimum_misc = rrmat_line_count(control.numelt) + MISCEL_EXECUTION_OPTION_LINES;
    if misc_rows < minimum_misc {
        report.add_error(
            "CII14-MISCEL1-MIN-ROW-COUNT",
            "MISCEL_1",
            format!(
                "#$ MISCEL_1 has {misc_rows} nonblank rows; expected at least {minimum_misc} for RRMAT plus execution options."
            ),
            Some(format!(">= {minimum_misc}")),
            Some(misc_rows.to_string()),
        );
    }

    let name_rows = sections.get("NODENAME").map(|x| x.len()).unwrap_or(0);
    if name_rows != control.nonam {
        report.add_error(
            "CII-NODENAME-COUNT",
            "NODENAME",
            format!("NONAM={} but {} payload rows", control.nonam, name_rows),
            Some(control.nonam.to_string()),
            Some(name_rows.to_string()),
        );
    }
    if sections
        .get("NODENAME")
        .is_some_and(|r| r.iter().any(|l| !l.is_ascii() || l.len() != 53))
    {
        report.add_error(
            "CII-NODENAME-WIDTH",
            "NODENAME",
            "Expected qualified ASCII 53-byte FROM/TO record.".into(),
            Some("53".into()),
            None,
        );
    }
    // Units are validated structurally, not converted by guesswork. A different
    // unit signature between source and target is a separate pair-level HOLD.
    if let Some(rows) = sections.get("UNITS") {
        if rows.len() == UNITS_TOTAL_LINES
            && (rows[..4].iter().enumerate().any(|(i, l)| {
                let n = parse_glued_floats(l).len();
                if i < 3 {
                    n != 6
                } else {
                    n != 4 && n != 6
                }
            }) || rows[4..].iter().any(|l| l.trim().is_empty()))
        {
            report.add_error(
                "CII-UNITS-INCOMPLETE",
                "UNITS",
                "Missing numeric conversion fields or unit labels; no unit inference allowed."
                    .into(),
                None,
                None,
            );
        }
    }
    // The parser performs strict lexical IEL and finite fixed field admission;
    // do not let partial parsing make validation appear green.
    match crate::parser::parse_cii_model(cii_text, Some(profile)) {
        Err(e) => report.add_error("CII-RECORD-ADMISSION", "ELEMENTS/CONTROL", e, None, None),
        Ok(model) => {
            for e in &model.elements {
                for (kind, pointer) in &e.pointers {
                    let declared = if *kind == AuxKind::NodeName {
                        control.nonam
                    } else {
                        control.expected_blocks(*kind).unwrap_or(0)
                    };
                    let actual = if *kind == AuxKind::NodeName {
                        model.node_names.len()
                    } else {
                        model.aux_blocks.get(kind).map(|v| v.len()).unwrap_or(0)
                    };
                    if *pointer > declared || *pointer > actual {
                        report.add_error("CII-IEL-DANGLING",kind.section_name(),format!("Element #{} {}→{} references {} pointer {} (declared {}, actual {})",e.index,e.from_node,e.to_node,kind.section_name(),pointer,declared,actual),None,None);
                    }
                }
            }
            for rec in model.nodes.values() {
                if rec
                    .name_owners
                    .iter()
                    .map(|o| o.name.as_str())
                    .collect::<BTreeSet<_>>()
                    .len()
                    > 1
                {
                    report.add_error(
                        "CII-NODENAME-OWNER-CONFLICT",
                        "NODENAME",
                        format!("Node {} has conflicting owner names", rec.node_id),
                        None,
                        None,
                    );
                }
            }
            let phys: BTreeSet<i32> = model
                .elements
                .iter()
                .flat_map(|e| [e.from_node, e.to_node])
                .collect();
            let coords = sections
                .get("COORDS")
                .map(|r| nonblank_rows(r))
                .unwrap_or_default();
            let mut seen = BTreeSet::new();
            let declared = coords
                .first()
                .and_then(|l| parse_ints_strict(l))
                .filter(|v| v.len() == 1)
                .map(|v| v[0]);
            let coordinate_count_ok = declared.is_some_and(|n| n == coords.len().saturating_sub(1));
            if !coordinate_count_ok || declared == Some(0) || coords.is_empty() {
                report.add_error("CII-COORD-COUNT","COORDS","No authoritative coordinate seed count or zero seeds; mapping is diagnostic only.".into(),None,None);
            }
            for line in coords.iter().skip(1) {
                let vals = parse_glued_floats(line);
                if vals.len() != 4
                    || vals[0].fract() != 0.0
                    || vals[0] <= 0.0
                    || vals[0] > i32::MAX as f64
                    || !seen.insert(vals[0] as i32)
                    || !phys.contains(&(vals[0] as i32))
                {
                    report.add_error(
                        "CII-COORD-SEED",
                        "COORDS",
                        format!("Malformed, duplicate or nonphysical seed: {}", line.trim()),
                        None,
                        None,
                    );
                }
            }
            if phys.iter().any(|n| {
                model
                    .nodes
                    .get(n)
                    .and_then(|r| r.propagated_coords)
                    .is_none()
            }) {
                report.add_error(
                    "CII-COORD-UNSEEDED",
                    "COORDS",
                    "Physical graph has one or more nodes without a measured coordinate frame."
                        .into(),
                    None,
                    None,
                );
            }
            // Retained file decimal precision produces small loop residuals; 0.01 mm
            // is a diagnostic closure bound, never a repair or transfer threshold.
            let mut worst = 0.0_f64;
            for e in &model.elements {
                let a = model
                    .nodes
                    .get(&e.from_node)
                    .and_then(|r| r.propagated_coords);
                let b = model
                    .nodes
                    .get(&e.to_node)
                    .and_then(|r| r.propagated_coords);
                if let (Some(a), Some(b)) = (a, b) {
                    let err = (0..3)
                        .map(|i| (a[i] + e.el_values[i + 2] - b[i]).powi(2))
                        .sum::<f64>()
                        .sqrt();
                    worst = worst.max(err);
                }
            }
            if worst > 0.01 {
                report.add_error("CII-COORD-CLOSURE","COORDS",format!("Conflicting coordinate/loop closure {:.6} mm (diagnostic bound 0.01 mm); no coordinates changed",worst),Some("<=0.01 mm".into()),Some(worst.to_string()));
            }
            if control.nohgrs > 0
                && (model.hangers.hanger_nodes.len() != control.nohgrs
                    || model.hangers.layout == Some(crate::semantic::HangerLayout::Unresolved)
                    || model.hangers.hanger_nodes.iter().any(|n| !phys.contains(n)))
            {
                report.add_error("CII-HANGER-INVENTORY","MISCEL_1",format!("NOHGRS={} but hanger layout/node custody is unresolved; unknown is  not absent",control.nohgrs),None,None);
            }
            if control.nohgrs == 0
                && misc_rows
                    != rrmat_line_count(control.numelt)
                        + control.numnoz * 4
                        + MISCEL_EXECUTION_OPTION_LINES
            {
                report.add_error(
                    "CII-HANGER-TAIL",
                    "MISCEL_1",
                    "NOHGRS=0 but extra/missing tail rows; cannot assert zero hanger inventory."
                        .into(),
                    None,
                    None,
                );
            }
        }
    }

    report
}
