# CII Find & Replace port — scope and custody
Native modules in Workbench v0.3.0. Sources: [XML_Compare_Utilities pinned main](https://github.com/reallakshman19/XML_Compare_Utilities/tree/01a6ce57a36b97d1c7be60628d7eebf5b931c268/tabs/cii-workspace/cii-fnr-vnext) and [original markup](https://github.com/reallakshman19/XML_Compare_Utilities/blob/01a6ce57a36b97d1c7be60628d7eebf5b931c268/docs/cii-fnr-vnext.html).

- Original UI app.js blob abcf61728df4a39f52b62c6b16c25e34f18df5e3; original host HTML blob 38d8f4cfcd3e7ef6cc29434d51231a2c21857642. Port uses a new native scoped DOM module and a local Web Worker, no source iframe, remote CDN, or runtime reference to the source host.
- Twelve vendored source modules are unchanged Git blobs, recorded in vendor/source-provenance.json. The source engine normal/plan.js, ui/nodal-transfer.js, ui/writer.js and their physical parser, closure, cleanup, policy and provenance dependencies execute directly. The old nodal-panel.js is retained as source evidence, not mounted; index.mjs is the replacement UI. The writer's inherited LINE_NODE admission dependency remains vendored, but not exposed by the port.
- Public API `mount(root,{onUseCii?,download?,status?})` returns `{dispose()}`. Explicit approved TARGET1 CII export uses binary Uint8Array; optional UXML sends exclusively the verified bytes and filename to the host converter callback. Neither A/B nor an existing source file is overwritten.
- Core wrappers verify original SHA, recomputed proposal equality, agreement between upstream fixed-field parser and Workbench independent native-profile (dialect, CONTROL element/name counts, exact oriented endpoints and IEL11), and postimage topology/branch/name collision guards. Unrecognized pointer layouts, nonmetric/unqualified native structures, malformed records and unsupported ambiguous ownership are held. The source writer checks physical byte intervals. Nodal allocations import original pointer/count/record insertion logic; original target is immutable.
- Worker async actions watchdog 30 seconds; explicit Cancel or edit aborts worker and revokes stale approvals/hash. UI dynamic data rendered as escaped HTML or textContent. Inputs have size/count bounds, not an arbitrary native CII writer. No engineering solver or topology change.

## Control parity with source UI
| Source control / behavior | Native port result |
|---|---|
| Normal and Nodal tabs; independent imported TARGET0 + optional SOURCE CII | Implemented; no iframe; switching preserves independent reviewed states for same original hash |
| Normal synthetic demo CII + CSV | Implemented using corrected native synthetic V14 fixture. Original demo-loader.js blob 660e4255a6b7626159cf698eb6259119ff97fa08 creates one element but NUMELT=2 and insufficient native CONTROL/UNITS. Original fixture refused rather than copying malformed data. Native D01 synthetic fixture extended with empty NODENAME section and zero-aux V14 header; names inserted by original validated nodal algorithm. |
| Normal editable Find/Replace, literal/regex flags g/i/u, field and exact Element/Block/Branch scope | Implemented; source branch labels shown where available; recommendations rather than automatic branch crossing |
| Normal CSV import, Excel copy/paste and Enter navigation, add/remove/clear | Implemented |
| Normal imported CSV cleanup settings (trim, spaces, .1, REF, truncate only replacement, custom regex), preview / accept / CSV / JSON | Implemented through exact upstream cleanup engine; unverifiable SOURCE identities held |
| Normal review table original/proposed/byte range, source branch/from/to, individual decision/group, Approve All / nonconflict | Implemented; validation still independently checks entire physical node alias set; newer duplicate-name-across-nodes guard |
| Nodal CSV Node+Replace (+Find informational), exact numeric node selection, ready/held, original names, occurrences, new records, reasons, approve individually/ready | Implemented using original engine; extended editable table + Excel copy/paste. |
| Nodal creation of missing NODENAME records, CONTROL count and zero pointer | Implemented through original writer, after independently confirming source layout; unqualified missing-section insertion order held |
| Normal / Nodal diagnostics, explicit approval, Validate TARGET1 → Apply New Copy → Export CII and JSON audit | Implemented, each application/export revalidates byte snapshot and target SHA |
| UXML export | Host callback only, available exclusively after explicit Apply; actual UXML format/converter qualification belongs to host converter port |
| Config standalone tab and other source tabs | Not ported by request. Exact source defaults used: ISOLATE_UNRELATED, UNCHANGED, LOGICAL_NODE. No property/geometry/LINE_NODE/Config UI. |

## Verification
Run `node --test tests/names-port.test.mjs` from Workbench root.
- Real Workbench private BM V11 and V14 replays: both name-only fixed byte edits and zero-pointer node creation with exact target hash preservation. Q V11/V14 replays also tested. All owner files remain unchanged.
- Adversarial source aliases, competing rules, unsafe regex, hash mismatch, tampered proposals, partial logical-node approvals, duplicate names across physical nodes, reserved/absent node, field width and CSV/TSV cases, cleanup SOURCE requirement tested.
- Independent Git SHA-1 check confirms all twelve original engine dependency blobs.
- Worker entrypoint executed through actual Node Worker with browser self/postMessage adapter; real structured-clone boundary.
- Native mount event adapter smoke includes both tabs, actual core callbacks, imported files, approval, apply/export CII bytes, approved UXML handoff, escaped hostile markup, edit revocation, hung worker cancellation. This is a controlled event adapter, not real browser/Windows/CAESAR acceptance.
- Real Chromium DOM browser run unavailable: system Chromium wrapper points at missing executable and Playwright executable absent in this environment. Do not claim GUI acceptance; Windows live UI and actual CAESAR native import remain review gates.
