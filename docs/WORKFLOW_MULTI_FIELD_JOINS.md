# Parse, join, compare, output — reusable report recipes

## UI and data custody

1. **Parse & Preview** independently reads A and B (CSV, TSV, semicolon, explicit or auto delimiter) using the strict quote-aware parser. Shows raw ordinal header, first ten rows, trimmed cell tooltip, row/column counts and parse diagnostics. One invalid input leaves the other preview available; a malformed CSV is not silently reinterpreted. The first 64 eligible fields can be explicitly selected, including duplicate/blank headers. Raw bytes and all original columns/rows remain in the UXML report.
2. **Join Rules**: one to six conjunctive predicates. Each uses independent ordered A/B keys (one to four text fields, composite separator, optional regex capture, trim and case option); or scalar/3D SRSS with explicit independent units and exact inclusive numeric tolerance. Example A.Line + A.Support → B.Tag AND A.E/N/EL → B.X/Y/Z. Grouping does not confer identity. Add/remove last join rule with existing inputs retained.
3. **Compare Fields**: up to 20 independently selected text field pairs, exact/trimmed and named output labels. The selected column ID refers to a specific ordinal; the full exact original header layout is saved, not source data. A different layout on replay yields missing bindings and REVIEW, never silently matches the wrong duplicate column. Old alias-based profiles and legacy single-rule recipes retain their original behavior.
4. **Output**: both UXMLs, complete CSV, per-predicate evidence audit, row count and status summary. Candidate details include exact distance evidence and individual source/target raw key values. All source and target rows represented; ambiguous/reused/invalid rows remain REVIEW. Candidate status means text correspondence evidence, not mapping approval or engineering authority. Neither canonical geometry nor native writer calls are made.

## Complete join contract

Every predicate has an index. For each source, choose the smallest **complete** bucket set, then evaluate all rules directly for every pair. Never intersect front-end truncated result lists. Complete hit/reverse counts determine uniqueness; only display evidence is capped at 20. Exact decimal numeric tolerance uses the existing rational metric. The one-million predicate evaluation budget converts the entire incomplete candidate inventory to REVIEW, not a misleading success or lost rows. Malformed/missing join keys are unknown rather than mismatch: remaining known predicates scope possible counterparts, holding affected candidates and targets without suppressing unrelated evidence. This additional pass shares the same density budget. An unmatched candidate is not proof of physical absence. User can refine overly broad predicates and rerun. Legacy single-rule template semantics stay unchanged; UI now emits the new AND recipe even for one rule.

## Verification gates

- First rule matches 30 rows; second SRSS rule identifies target 26, beyond a 20-hit display cap. Duplicate header selected by explicit ordinal.
- Complete row inventory and reverse-target reuse, malformed numeric and ragged rows, unrelated deterministic evidence.
- Exact 1 mm boundary and 1.0000000000000000001 mm exclusion; incompatible units and mixed recipe schema denied.
- 750×750 dense case yields a 1,500-row REVIEW CSV, no unique claim.
- Changed header layout does not bind stale ordinal; old single-rule JSON remains compatible.
- Hosted browser trajectory: independent error preview, duplicate ordinal, two rules, actual CSV/audit/UXML workflow, recipe reopen exact CSV, layout-changed warning. Browser result pending exact-head CI.
- No native writes, no merge/deploy; independent review after exact-head CI and discrepancy artifacts.
