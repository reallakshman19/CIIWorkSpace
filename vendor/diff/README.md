# cii-wasm-diff v0.5.1 — corrective read-only review candidate

Zero-backend Rust + WebAssembly CII neutral-file **comparison**, with Method A (coordinate/OD/WT) and Method B (ordered gangs), Hybrid mapping, explicit identity/frame conflicts, V11 validation and a diagnostic observation plan. The original v0.5.0 archive remains unchanged.

## Important boundaries

- **NO WRITER / NO TRANSFER AUTHORITY:** `transfer_authorized=false`, `HOLD_READ_ONLY_NO_WRITER`, and zero `AutoReady` entries. A manual-review observation is not permission to write. Unsupported families, raw SIF codes, missing validation/units, unknown hanger or unresolved owner/mapping are blocked. Actual Writer2 mutation is a separate qualification programme.
- Retained original native V11 fixtures are the bounded qualification basis. V14 and XML 4.5 do not have engineering qualification. Unknown signatures, mismatched unit signatures, invalid structured fields, conflicting owner or coordinate records and partial geometry are held. The supplied 219/223-element pair retains its raw REDUCERS count/ownership conflict and remains HOLD.
- Full physical section multiset agreement, not the best overlapping size, determines confidence. Auxiliary nodes without measured coordinates are review-only. Explicit anchors are literal reviewed pairs and cannot distort an independently supported frame. Both source and target exact UTF-8 text SHA-256 and JSON map inverses are included in a single immutable receipt.
- A report may contain diagnostic observations when validation is false. It is never an engineering-certified model comparison or production action. No original CII bytes are changed. Comparison works in a dedicated browser worker; cancel or change inputs to invalidate the old result.

## Launch locally (Windows)

Extract the full ZIP. Double-click `Launch_Local_Preview.cmd` (Python 3 required), or run `py -3 launch_preview.py --port 8097`. The script binds localhost before opening the browser, and picks a free loopback port if the preferred port is occupied. Keep its console open. Select source and target CII files, enter optional literal anchors as `10,20010`, and Compare. Review validation and ambiguity first; use **Export JSON** to retain the diagnostic receipt. The compiled `pkg/` directory is included in the preview package. Never open `index.html` directly as a file URL.

On Linux/macOS: `python3 launch_preview.py --port 8097`. No server, network or account credentials required beyond the local static HTTP server. Source/target files are handled only in the worker.

## Build and qualification

Exact toolchain in `rust-toolchain.toml` and dependency resolution in `Cargo.lock`. Install the corresponding wasm-bindgen CLI 0.2.131; it must match the crate version. From repo root:

```
cargo test --locked --all-targets
cargo build --locked --release --target wasm32-unknown-unknown
wasm-bindgen target/wasm32-unknown-unknown/release/cii_wasm_diff.wasm --target web --out-dir pkg
wasm-bindgen target/wasm32-unknown-unknown/release/cii_wasm_diff.wasm --target nodejs --out-dir pkg-node
node qualify_benchmarks.mjs --dir /path/to/original-private-fixtures --negative-dir /path/to/audit-evidence --out qualification.json
```

The fixture script verifies original input hashes, directed node/gang/custody assertions, exact property changes, wrong-anchor and malformed-input behavior, Writer2 reference-postimage comparison (not writing), exact JSON reparse/inverse correspondence, and absence of write authority. A failure returns nonzero. The private original fixtures are supplied separately by the owner; they are not bundled into this source package. Only synthetic focused tests are tracked. See the verification report and `WORK_QUEUE.md` for actual outcomes, limitations and next qualification items.
