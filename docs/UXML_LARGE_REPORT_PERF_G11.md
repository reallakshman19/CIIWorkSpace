# G11 — Large XML report responsiveness
Baseline: main 455076c84d412aed26006ac8eaca8a6004051082, tree 8a36ba19d9a8656c9b90fc3a30e5ed18f49df90b.

- Compact raw indexing: exact namespace/name interning via two Maps; propagate exact root path prefix; do not rescan the stack for every raw occurrence. All indexes, scope/row boundaries and byte ranges preserved.
- Report execution: freshly reconstruct and validate source-backed graph once per report invocation, reuse only that immutable graph with an unexported per-call token and exact input text/digest check. Direct/external artifact inputs still reconstruct; no global cache or new authority.
- UI transfer: report-only worker download view sends immutable Blob handles rather than cloning export text and decoding XLSX in the UI thread. Original engine result, stage and output hashes preserved. Non-report intermediate outputs are not used by the UI and stay in the worker. Current-worker and request-id checks reject stale messages, including cancellation and recipe changes.
- No format/schema, engineering interpretation, graph/receipt/output semantics or native writer changes.

## Repeatability
`node --max-old-space-size=6144 tests/uxml-large-report-perf.mjs <absolute-checkout-path> 6995 <results.json>` produces a deterministic synthetic 6,995-observation, 342,760-raw-element compact graph. Run against clean baseline and candidate on the same machine sequentially; compare graph/index/run/stage/output hashes (excluding elapsed timing). Large family summary XLSX can be held by the existing exact-text cell-length limit; the held output is not changed.

Qualification queue:
- [x] Profile baseline; identify duplicate rebuild, per-tag path scanning and large UI payloads.
- [x] Add strict path/namespace, artifact mismatch, scoped reuse and worker transport byte checks.
- [ ] Actual 1835/1884/1885 browser paired runs, exact graph reopen, report and stage hashes, timer gaps; evidence private.
- [ ] Full regression, hosted browser and scale qualification.
- [ ] Independent review; owner approval before merge/deploy.

Performance measurements are machine-specific; no absolute SLA implied.
