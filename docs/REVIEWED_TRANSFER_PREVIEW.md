# Reviewed Transfer preview — candidate 0.3.6

Baseline: Compare A/C draft PR #4 exact green commit `250a48fe9753810af64a433db405fb5440b174a3`. This candidate provides review evidence only: no CII writer, record patch, IEL pointer allocation, postimage, Apply button, or deployment. Transfer transaction remains locked.

## UI journey
1. Prepare, validate and explicitly promote A and B. Any diagnostic-only authority remains visible.
2. Run Method A, confirm nodes in Method C, or reconcile independent A/C receipts. Comparators do not confer physical identity.
3. Transfer tab → choose current mapping evidence (A, C or Reconcile), A→B or B→A. Individually select physical node pairs. Unmatched/ambiguous pairs may not be accepted through this route. A relocated station must first be manually confirmed in C.
4. Select whole-member correspondences, derived solely from both confirmed endpoint pairs and a unique direct carrier on **each** side. Parallel carriers, segmentation or absent carrier are shown as holds. Select the exact properties.
5. Acknowledge the selected physical mappings; Generate reviewed preview. Compare target before vs source proposed, canonical units, native raw/status, warnings and original owner records. Export formula-safe CSV or JSON with exact A/B and directional file SHA, receipt digest, mapping receipt digest and explicit selections. No model revision is committed. Editing the mapping inputs, changing direction or selected properties invalidates old proposals; both CII files are kept unchanged.

## Sources and design
- `core/transfer-preview.mjs`: original SHA verification and native admission; current comparison candidate membership and distinct source/target node and member checks; explicit confirmations; direction-aware source/target values; 100k proposal-row budget; no writer API.
- `core/engineering-fields.mjs`: pinned 3D_Converters f22921f native field and unit basis. Scalar values include OD/WT/insulation/corrosion, nine temperatures and pressures, densities, material number and line label. Native zero temperature/pressure sentinel remains unset; unit-unknown or missing endpoints remain unassessed. Inherited values are presented as resolved review data, not literal raw carry-forward marker writes.
- `core/hanger-inventory.mjs`, native pointer owners: raw incident node/member witness ledger only. An incident owner is **not** presumed to own the spatial node; CNode, hangers, SIF, flanges, reducers and directional laws are not rebound or transferred. Material numbers alone are not catalogues or code approval. Section changes and component geometry discrepancies are review warnings.
- `ui/transfer-preview-view.mjs`: paginated selectable node/member lists, property checkboxes, receipt custody across asynchronous worker, direction, raw evidence disclosure and CSV/JSON. Uses current in-app comparison only, not imported unsigned mapping receipts. Transfer remains locked to proposals.
- Source engineering and geometric identity require owner review; even an explicitly selected mapping is not transfer authority.

## Actual owner replays
Original frozen BM source vs Target1/Target2, both directions, four selected node pairs and whole member 70→250 (zero-based original EL28). Before values in target:
- Target1 diameter 114.3 → proposed source 60.3 mm; WT 4.7752 → 3.9 mm; node35 `PS-NEW1` → `PS-OLD1`.
- Target2 diameter 88.9 → 60.3 mm; WT 5.4864 → 3.9 mm; node35 `PS NEW1` → `PS-OLD1` (spacing retained).
- Original SIF/restraint witnesses present as raw evidence, not assumed same pointer. BM source node205 hanger was explicitly manually paired in C; target hanger absent, raw presence shown without proposed deletion/addition claims.
- 11 selected proposal rows per target, SHA-bound deterministic receipt, reverse before/after, exact original strings unchanged.
- 200 kPa canonical pressure from native 2 bars, zero/unset pressure2 and temperature4 remain null unassessed, 140 kg/m³ insulation density. Stale hash, unapproved/reused node/member, unsupported property, ambiguous parallel carrier and unmatched segment falsifiers.
- Original larger Source3/Target3-1: comparison has 126 review pairs, 194 unresolved nodes; only two manually selected pairs produce preview rows, no silent approval of others.
- Synthetic direct member candidate ledger, 10k/50k elements per side: 10,001/50,001 reviewed input pairs and 10k/50k unique candidates, 0.205/0.571 s locally; RSS 78/242 MiB. This is candidate ledger performance, not full CII import/solve, actual transfer or browser timing. Evidence in `docs/evidence/transfer-preview-scale.jsonl` and owner replay JSONL.

## Qualification boundary
107 inherited tests + five focused transfer tests. Hosted actual browser journey verifies selection, reverse preview, stale settings, both working/original exports unchanged, no writer. No licensed CAESAR II import/round-trip or property writer qualification. Next phase only after independent review and specific owner authorization: design source-bound fixed-field write transactions and verify native records/round-trip, starting narrowly with safe labelled fields rather than arbitrary geometry/pointer changes.
