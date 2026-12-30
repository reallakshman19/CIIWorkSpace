//! Fixed-width `[15, 13, 13, 13, 13, 13]` and glued-sign float parsing
//! aligned with CAESAR II Fortran `E13.6` output and `Writer2` oracles.

pub const ROW_FIELD_WIDTHS: [usize; 6] = [15, 13, 13, 13, 13, 13];
pub const SENTINEL_MISSING: f64 = -1.0101;
pub const DEFAULT_LINEAR_STIFFNESS: f64 = 1.75127e12;

/// `#$ NODENAME` fixed-width ASCII spans (`cii-writer2-benchmark-nodename-oracle.js`).
pub const NODENAME_FROM_START: usize = 2;
pub const NODENAME_FROM_END: usize = 28;
pub const NODENAME_TO_START: usize = 28;
pub const NODENAME_TO_END: usize = 53;

#[inline]
pub fn is_missing_sentinel(val: f64) -> bool {
    (val - SENTINEL_MISSING).abs() < 1e-6
}

/// Slices a CAESAR II fixed-width line using `[15, 13, 13, 13, 13, 13]`.
pub fn slice_fixed_cells(line: &str) -> Vec<&str> {
    let bytes = line.as_bytes();
    let mut cells = Vec::with_capacity(6);
    let mut start = 0;

    for &width in &ROW_FIELD_WIDTHS {
        if start >= bytes.len() {
            break;
        }
        let end = (start + width).min(bytes.len());
        if line.is_char_boundary(start) && line.is_char_boundary(end) {
            cells.push(line[start..end].trim());
        }
        start = end;
    }
    cells
}

/// Parses a fixed-width `#$ NODENAME` row into `(from_name, to_name)` using the exact
/// `[2..28]` and `[28..53]` byte spans verified by `cii-writer2-benchmark-nodename-oracle.js`.
pub fn parse_nodename_row(row: &str) -> (Option<String>, Option<String>) {
    let bytes = row.as_bytes();
    let slice_trimmed = |start: usize, end: usize| -> Option<String> {
        if start >= bytes.len() {
            return None;
        }
        let clamped_end = end.min(bytes.len());
        if !row.is_char_boundary(start) || !row.is_char_boundary(clamped_end) {
            return None;
        }
        let s = row[start..clamped_end].trim();
        if s.is_empty() {
            None
        } else {
            Some(s.to_string())
        }
    };

    if bytes.len() >= NODENAME_FROM_END {
        (
            slice_trimmed(NODENAME_FROM_START, NODENAME_FROM_END),
            slice_trimmed(NODENAME_TO_START, NODENAME_TO_END),
        )
    } else {
        // Fallback for non-standard short rows
        let trimmed = row.trim();
        if trimmed.is_empty() {
            (None, None)
        } else {
            (Some(trimmed.to_string()), None)
        }
    }
}

/// Splits glued scientific or decimal numbers (including Fortran `D`/`d` exponents) such as:
/// - `2.001500E+04-5.249939E-01` (`SYS-001A-14-10-26.CII` `#$ ELEMENTS`)
/// - `3.257150E+03-1.980000E+04` (`BM_CII` `#$ COORDS`)
pub fn parse_glued_floats(line: &str) -> Vec<f64> {
    let bytes = line.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;

    while i < bytes.len() {
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if i >= bytes.len() {
            break;
        }

        let start = i;
        if bytes[i] == b'+' || bytes[i] == b'-' {
            i += 1;
        }

        let mut saw_digit = false;
        let mut saw_dot = false;
        while i < bytes.len() {
            match bytes[i] {
                b'0'..=b'9' => {
                    saw_digit = true;
                    i += 1;
                }
                b'.' if !saw_dot => {
                    saw_dot = true;
                    i += 1;
                }
                _ => break,
            }
        }

        let mut has_fortran_d = false;
        if saw_digit && i < bytes.len() && matches!(bytes[i], b'E' | b'e' | b'D' | b'd') {
            let exp_pos = i;
            if bytes[i] == b'D' || bytes[i] == b'd' {
                has_fortran_d = true;
            }
            i += 1;
            if i < bytes.len() && (bytes[i] == b'+' || bytes[i] == b'-') {
                i += 1;
            }
            let exp_digit_start = i;
            while i < bytes.len() && bytes[i].is_ascii_digit() {
                i += 1;
            }
            if i == exp_digit_start {
                i = exp_pos;
                has_fortran_d = false;
            }
        }

        if saw_digit {
            let token = &line[start..i];
            let parsed = if has_fortran_d {
                token.replace(['D', 'd'], "E").parse::<f64>()
            } else {
                token.parse::<f64>()
            };
            if let Ok(v) = parsed {
                if v.is_finite() {
                    out.push(v);
                }
            }
        } else {
            while i < bytes.len() && !bytes[i].is_ascii_whitespace() {
                i += 1;
            }
            if i == start {
                i += 1;
            }
        }
    }

    out
}

/// Strictly parses an integer pointer row (15-slot `IEL` pointer lines inside `#$ ELEMENTS`).
pub fn parse_ints_strict(line: &str) -> Option<Vec<usize>> {
    let tokens: Vec<&str> = line.split_whitespace().collect();
    if tokens.is_empty() {
        return None;
    }
    let mut out = Vec::with_capacity(tokens.len());
    for token in tokens {
        if token.contains('.')
            || token.contains('E')
            || token.contains('e')
            || token.contains('D')
            || token.contains('d')
        {
            return None;
        }
        let val: i64 = token.parse().ok()?;
        out.push(usize::try_from(val).ok()?);
    }
    Some(out)
}

/// Numeric fixed cells, without discarding a malformed field or shifting later fields.
pub fn parse_fixed_numbers(line: &str, expected: usize) -> Option<Vec<f64>> {
    if expected == 0 || expected > ROW_FIELD_WIDTHS.len() || !line.is_ascii() {
        return None;
    }
    let width: usize = ROW_FIELD_WIDTHS[..expected].iter().sum();
    if line.len() < width || !line[width..].trim().is_empty() {
        return None;
    }
    let cells = slice_fixed_cells(&line[..width]);
    if cells.len() != expected {
        return None;
    }
    cells
        .into_iter()
        .map(|v| {
            let x: f64 = v.replace(['D', 'd'], "E").parse().ok()?;
            x.is_finite().then_some(x)
        })
        .collect()
}
/// Exact fixed-width nonnegative I13/first I15 lexical integer cells.
pub fn parse_fixed_ints(line: &str, expected: usize) -> Option<Vec<usize>> {
    if expected == 0 || expected > ROW_FIELD_WIDTHS.len() || !line.is_ascii() {
        return None;
    }
    let width: usize = ROW_FIELD_WIDTHS[..expected].iter().sum();
    if line.len() < width || !line[width..].trim().is_empty() {
        return None;
    }
    let cells = slice_fixed_cells(&line[..width]);
    if cells.len() != expected {
        return None;
    }
    cells
        .into_iter()
        .map(|s| {
            let s = s.strip_prefix('+').unwrap_or(s);
            if s.is_empty() || !s.bytes().all(|b| b.is_ascii_digit()) {
                return None;
            }
            s.parse().ok()
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn glued_floats_handles_sys_and_bm_excerpts() {
        let row = "2.001000E+04 2.001500E+04-5.249939E-01 0.000000E+00 0.000000E+00 2.730000E+02";
        let vals = parse_glued_floats(row);
        assert_eq!(vals.len(), 6);
        assert!((vals[2] - (-0.5249939)).abs() < 1e-9);

        let coord = "10 2.322758E+04 3.257150E+03-1.980000E+04";
        let cvals = parse_glued_floats(coord);
        assert_eq!(cvals.len(), 4);
        assert!((cvals[3] - (-19800.0)).abs() < 1e-6);
    }

    #[test]
    fn nodename_fixed_53_char_row_splits_from_and_to() {
        let from_part = format!("{:<26}", "NOZ-A");
        let to_part = format!("{:<25}", "VALVE-35-NEW");
        let row = format!("  {from_part}{to_part}");
        assert_eq!(row.len(), 53);
        let (f, t) = parse_nodename_row(&row);
        assert_eq!(f.as_deref(), Some("NOZ-A"));
        assert_eq!(t.as_deref(), Some("VALVE-35-NEW"));
    }
}
