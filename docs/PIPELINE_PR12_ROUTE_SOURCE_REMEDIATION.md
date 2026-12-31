# PR #12 IR-01-R2 Table 1 CAD route source transaction

31 December 2026. Reviewed previous candidate
`11c022b5832cee6b014f285b9271ae953bd09c6f` (tree `b73713616313d4eb6b9aeac5e4e41ef1828b2f57`);
main unchanged `0f51368cdfb019ab94ffbf0909c8936dfc624e6b`.
Prior grade CAD arc and JSON source gates remain unchanged.

## P0 source integrity

A closed/20 m, contradictory open/100 m, duplicated length, two singleton
entity headers, and separated closed-header source all previously authorized
the same erroneous 10 m open pipe. The source parser now binds the entire
CAD route transaction: typed entity, handle, space, status, declared width,
area and length; exact metadata and coordinate line indices/text; measured
horizontal length; explicit sheet boundaries and per-sheet issues. Header-only
padding before vertices is retained, not interpreted as a separate discarded
block. Unsupported closed geometry is rejected regardless of padding.
Unknown/mixed rows, duplicate fields, nonpositive length, singleton entities,
misplaced unseparated headers, orphan metadata and zero/nonfinite segments
are rejected rather than creating a phantom chain.

Blank-separated source preambles are separate sheets; anonymous point blocks
retain the pre-existing multi-sheet convention. Multiple sheets/entities with
at least two vertices each retain the established preview transform but hold
all native exports until explicit match-line authority is available.
No automatic conversion of disconnected entities to an authorized native
route. Single open polylines with consistent source authority remain usable.
Varying CAD Z (planar horizontal route) is review-only.

Declared length is compared before coordinate transformation to the sum of
horizontal per-segment distances. Guard = half the reported decimal unit +
1e-9 m numerical guard, capped at 0.001 m (existing station resolution).
This is a conservative reporting-resolution decision, not an engineering
tolerance. Contradictions retain coordinates and a source warning/HOLD
in both legacy and profile mode. Original sheet 1 measured 511.101439 m
vs declared 511.100 m; the original review preview is retained with an
explicit warning, no invented tolerance. Sheet 2 remains within its
reporting precision. The review-evidence JSON now includes structured
CAD source sheet metadata and raw coordinate rows. Raw Table 1 input is
retained through the shared conversion ledger.

## Regression

- The independent 54-case matrix (32 valid grade arcs, 15 invalid grade
  declarations and seven route cases) and actual worker-handler route
  replay remain unmodified. All pass locally. Previous sealed 7+14+5+11+26
  replays, 38 fixture SHA-256 hashes, two original sample TSVs and
  60,000 scale coordinate assertions pass.
- Mandatory focused regression replays the five route failures, positive open
  control, malformed prefix, trailing/duplicate fields, nonplanar source,
  distinct singleton and valid-but-unregistered multisheet source, as well
  as exact length precision and source-field provenance. Browser test
  enters raw inputs and checks actual XML/UXML/handoff controls, plus a
  correct open 10 m route download and prior positive grade arc.
- No other tab, solver, converter, fixture, default or deployment change.
  Independent exact-head re-review and owner merge/deployment permission
  required. Windows and licensed CAESAR II not verified.
