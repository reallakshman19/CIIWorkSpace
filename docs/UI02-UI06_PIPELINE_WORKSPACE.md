# Pipeline workspace v0.3.2 (draft)
Baseline: deployed 16b414f1b380ff11183fcd639d2e4e8394df22d9. No source-engine, engineering policy, fixtures, solver defaults, release or Pages deployment changes.

| Task | Implementation | Acceptance evidence |
|---|---|---|
| UI02 | Five persistent tab panels, input table navigation, shared raw revision and cancellation | Browser test: retained source through internal and main-tab switches; keyboard tabs; revision invalidates exports |
| UI03 | Native CAD three-column grade/marker canvas, key plan, local sheet, split mode; source-row selection, snap, exact edits, preview ghost, apply, undo/redo, zoom/pan/grid, measurement; 3D explorer and inspector | Browser reviewed LIST edit preview/apply/undo/redo. Source algorithms unchanged. Legacy 3-table grade is view-only; use Input Tables to edit legacy data; LIST is the native CAD-authoring source. |
| UI04 | Initial Pipeline shell no generator; CAD/model/view modules load on demand; Converter lightweight UI primitives, route-specific heavy engines; WASM init only on operations requiring it | Source import closure proxy; real Chromium request and timing checks |
| UI05 | Generation in module worker, exact structured clone, token-based cancellation and stale receipt guard; cached 3D scene/projection; hidden model observer paused; input/CAD/output grids paged at 100 | worker unit tests; browser TSV exact direct-core comparison. Full content retained in canonical sources/TSV. Geometry is not dropped for display limits. |
| UI06 | All inherited tests plus worker replay, baseline-vs-candidate seven-run p50/p95 hosted Chromium benchmark, browser CAD workflow, no remote requests, source custody | CI pending upon draft creation; no engineering qualification claim. |

Known limitations: full original advanced floating CAD keyboard/pixel drag editor is not claimed. Exact changes are explicit source-row commands; no silent geometry edits. Legacy 3-table grade is a view-only CAD source; native profile editing uses LIST 2A/3A/B/C. InputXML/UXML remain gated by original engineering source readiness. CII writer, source converters and TopoFix are unchanged semantically. No licensed CAESAR or Windows acceptance; browser timings must be measured, not inferred from bundle size. No production deployment. Timing benchmark reports informational targets, not unstable pass/fail deadlines.
