# Native V14 TopoFix — review candidate 0.3.4

Baseline: deployed CIIWorkSpace 0.3.3, commit 85158a1c46f514a45af0e10d24124fbd3e5c5c0b.
This is a bounded native syntax/geometry and reviewed repair implementation, not a CAESAR II qualification or universal repair guarantee.

## Design and native layout
The original byte string enters the existing Rust WASM admission/diagnosis directly. One graph/port/overlap solver supports both dialects. No V11 conversion in the repair path. The separately frozen legacy comparison adapter remains diagnostic only; optional explicit conversion under the existing converter is unchanged.

| Record | V11 | V14 |
|---|---:|---:|
| ELEMENTS | 15 rows | 15 rows |
| ALLOWBLS | 26 rows | 28 rows |
| SIF&TEES | 10 rows (two 5-row slots) | 14 rows (two 7-row slots) |
| REDUCERS | 1 row | 2 rows |
| EQUIPMNT | control slot 19 (zero-based) | control slot 18 (zero-based), 6 rows |

Sources: original CII fixtures Q, BM, BUD, SYS, S1/S2/S3/T and frozen vendor/dialect/cii_v11_v14* format mapping. Native blocks are hashed and preserved rather than reconstructed through an older representation. Explicit new V14 fitting records include zero extension placeholders; this is not B31J validation. V14 IZUP 0/1 accepted, retaining input axis and seeds. No axis-number-based fitting inference.

## Source files / operation boundaries
- Rust admission.rs/diagnose.rs: dialect-specific raw widths, slots and complete original record hashes, owner/node references, geometry diagnostics.
- native-dialect.mjs: shared layout adapter; component-superposition, reducer-resolution, topology-resolver use this adapter.
- native-fitting-pointer-writer.mjs: exact new/updated IEL pointer, CONTROL count, slot and native record logic; unchanged existing owner hashes checked; independent postimage diagnostic required.
- core/topology-preview and protected-rigid-preview: same-dialect native admission/geometry and existing pointer/coordinate guards. Provisional length allocation remains engineering review only.
- worker and UI: direct V14 validation, optional V11 converter only if explicitly asked. Same reviewed transaction, apply, undo and export. Closure remains a separate preview-only add-on.
- No changes to 3D_Converters or solver settings.

## Qualification evidence
Run python fixture restore, npm test, and tests/native-v14-topofix-browser.mjs from existing checkout. Historical F/J/K/M native V14 benchmark inputs are derived **only in tests** using the frozen lossless dialect converter as a reference fixture generator; the runtime repair never uses it. Real Q/BM/BUD/SYS/S1/T are directly read native V14 files.

- Q: 562 nodes, 559 elements, 707 owners; exact 128 finding IDs agree V11/V14. Both have unresolved warnings.
- F: direct batch 2 compatible, 1 skipped; source-bound preview, exact undo.
- J→K and K→L: native V14 repaired member endpoint/deltas/IEL equal independently converted historical reference; mass sums 1019.7 and 749.99 respectively, pointers 216 and 217; mass allocation is provisional.
- M: direct V14 reducer pointers 16/17, tee pointers 7/43 (existing/new); synthetic nonzero extension bytes retained in existing reducer and touched tee records; native postimage re-admitted; exact undo.
- P01–P04: synthetic zero/dedup/midzero/material-boundary deletion exact expected bytes; D01 closure preview only, no implicit write.
- S1: direct bounded checks pass, not engineering certified.
- T: raw V14 flange node-field authority is not verified; original block/IEL preserved, explicit warning; geometry review only.
- BUD/SYS: original coordinate/cycle residual exceeds tolerance, warning and read-only diagnostic; no silent seed movement or forced repair.
- BM: native admission succeeds, remaining findings remain warnings.
- Browser qualification script exercises review/preview/apply/undo, no converter requests and V14 export. Local Chromium download unavailable; hosted CI determines actual browser outcome.

Local regression: 102/102 tests; strengthened four-pointer/extension replay separately passed 1/1.

Synthetic straight-run scale: run `node tests/native-v14-scale.mjs`. Both 10,000 and 50,000 elements admitted and scanned completely, zero findings, 20,000 / 100,000 pair checks. Local WASM times 3.530 / 4.863 s, RSS 189 / 341 MiB (not full browser timing). Raw receipt: `docs/evidence/native-v14-scale.jsonl`.

## Remaining items
- Native flange node semantics and original BUD/SYS coordinate consistency need independent source authority before geometry mutations.
- Engineering validity, CAESAR II V14 owner import and Windows trial remain unverified.
- Transfer still locked; Method A/C qualification next. No deployment or merge is authorized by this candidate.
