# XML Builder end-to-end audit and remediation
Baseline: CIIWorkSpace main 69562cf7180bc7aac5cd810120bbff3addf66b32. Separate draft from Pipeline PR #12; no changes to other repositories, solver defaults, release or fixture originals.

## Reproduced baseline findings
Live deployment (1363×936), built-in sample: 1 branch, 3 source stations, 2 native members and one REST. Canvas started at document y=2237; total document height 3049. Source and calculation tables were stacked above the graph; the result card and 5B tables scrolled horizontally. The 5B raw source diagram reported three zero-length component instances and no port edges because a sequential TO-member record is not an explicit paired physical component. Baseline Fit route worked, but the view had no direct node-to-source-row inspector.

| ID | Severity | Finding and correction |
|---|---|---|
| XB-F01 | P0 | User coordinate sequence 10→30→20 was silently sorted to 10→20→30 yet native export available. Physical row order now authoritative; exact native member identity/order independently checked. |
| XB-F02 | P0 | Hex OD 0x72 passed Number gate, raw PSI and native could be interpreted inconsistently. Strict finite signed decimal/exponent grammar, invalid rows rejected. |
| XB-F03 | P1 | Unknown component was accepted as exportable; incomplete restraint coefficients held InputXML but not UXML. Unknown/incomplete component/slot records now retain source and explicitly hold affected exports. |
| XB-F04 | P1 | Explicit zero pressure and zero rigid weight treated as unset; 10 N/kg approximate source multiplier; generated length left stale after reviewed deletion. Exact zero separate from unset; standard gravity 9.80665 N/kg; recompute sequential lengths; protect following fitting/reference. |
| XB-F05 | P1 | Source tee check required three table rows rather than three incident members; route changes and distinct coincident identities could appear ready. Degree/turn/overlap review independent of node numbers; missing elbow/tee, ambiguous coincident IDs, duplicate edges and unsupported helper/SIF authority hold native promotion. No inferred connection or geometry mutation. |
| XB-F06 | P2 | Long vertically stacked layout, horizontally clipped source/port tables, no persistent dedicated canvas/inspector. Four subtabs, adjustable 330/310px panels, focus, shared metric component/support canvas, bounded node/short-plan tables, direct node/member inspection and source-row link. Original 5B retained lazily as independent port evidence (paired PSI records for eligible source). |
| XB-F07 | P2 | Generate/review status not clear, draft only downloadable. Revision-bound build, cancel, stale exports disabled, explicit preview/apply/undo, versioned draft JSON restore, reviewed output availability. |
| XB-F08 | P2 | Only shipped sample was tiny 3-station model. Rich demo and separate held fitting demo exercise all five tables, realistic dimensions, support semantics and multiple branches. |

## New samples and independent oracles
- Rich synthetic: two branches, **18 stations, 16 finite members, 5 rigid/flange/valve members, 10 restraint slots on 9 named stations, 5 DTXR**. Anchor, REST/friction, compound REST+GUIDE, line stop, independent support. Every source xyz and CAESAR xyz pair checked, 16 native member identities, native restraint count and 5 rigid records. UXML has 16 segments, nine support objects with ten distinct raw restraint terms (the compound support is one object with additionalRestraints). Seven converter warnings are retained; original PSI byte-exact recovery. Native writer subtype remains Unspecified; no engineering qualification.
- Fitting review: three branches, **24 source stations, 21 sequential members, 11 restraint slots**, tee/3-way incidence, reducing diameter, explicit elbow radius, ambiguous coincident IDs. Raw XML available; native InputXML and PSI/UXML HOLD. A user may inspect, not auto-connect or fabricate native fitting pointers; explicit source port authority required.
- Basic 3-station example still available, same physical coordinates and source restraint. Native weight now 117.6798 N for original 12kg rather than 120 N.
- Test: 10,000-station geometry-only control built 9,999 members in ~1.95 s / 276 MiB RSS, missing OD explicitly held rather than guessed. This is not a qualified CAESAR model.

## UI and authority
Input tables → Topology canvas → Review & export → 5B port evidence. Canvas basis is CAESAR XYZ = source X,Z,−Y; inspector preserves both coordinate frames. Separate side panels, configurable widths, focus, direct selection, keyboard, metric fit and gestures; source row selection is read/write draft only. Shared drawing adapter is presentation-only and does not generate native CII pointers. XML Builder UXML carries explicit engineering HOLD while exact embedded PSI source remains recoverable; default shared converter behavior for unrelated callers is unchanged. Draft and source receipts preserve the table snapshot. No solver or CAESAR qualification. Windows DPI and licensed CAESAR remain owner review.

## Source provenance
Baseline upstream vendor files from pinned XML_Compare_Utilities retained with narrowly scoped adaptations. Prior adopted Git blob → current working blob hashes:

- ports/xml-builder/vendor/converters/xml-cii2019-core/custom-input-table-parser.js: 93d7f015acd06164c9b331b0f8cef13d4f69af70 → 761cae091e7460ae5e8a150af06b87d431523904

- ports/xml-builder/vendor/converters/xml-cii2019-core/custom-input-xml-builder.js: a78b7569c36bedb842ad39507e707813824bbdc6 → f6a168d66a1c6b651e32bd71831a0079ff005d2f

- ports/xml-builder/vendor/tabs/model-converters/xml-cii-node-to-inputxml-core.js: bb208c4d0ba8ab490c7938706c3464c5111934eb → 02c926c523674cb99f6050f10b35018807d44689

## Verification commands
npm test; node tests/xml-builder-workspace-browser.mjs; inherited suites and scale/performance in hosted verify workflow. Acceptance includes actual browser rich sample, download bytes, source row, responsive canvas, compound support, reviewed hold, draft restoration and short-drop preview/apply/exact undo. Hosted results are evidence only when the exact reviewed commit passes. No merge or deployment without approval.
