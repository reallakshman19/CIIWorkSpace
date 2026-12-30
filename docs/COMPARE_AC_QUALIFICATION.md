# Compare A/C qualification — 0.3.5 candidate

Baseline: native V14 draft PR #3, commit 5172d250e744b41644940b8d639def8b362b10ff. Draft stack only; no release or transfer writer.

## Why
Actual Source3/Target3-1 has two connected components per file (221/225 original nodes, 219/223 elements). Blind spatial comparison gives zero pairs. 127 unique shared node-name hints do not establish identity: only 56 lie near a common 1000 m X shift, others have materially different offsets. Single-anchor registration is component-scoped; the old overlay and manual residual could incorrectly apply its transform to unrelated components.

## UI and logic
Method A: comma separates anchors, semicolon separates independent component groups. Select the one-anchor common-XYZ assumption for translation groups, or supply ≥3 noncollinear reviewed anchors for each rigid group. Inputs are explicit source/target SHA-bound physical identities. Each scope gets a distinct transform, coverage and unresolved ledger. Duplicate/reused components hold all conflicting scopes, stale identities hold the run, a shared pair budget caps work. No automatic identity or transfer. Aligned canvas only shows registered component pairs (original geometry if none valid). Method C: keep multiple independent anchor groups, select active overlay scope, preserve manual pair ledger across scopes; only active-scope pairs get a residual. Conflicting component groups warn and do not register; changing scope invalidates prior exports.

## Other correctness changes
- Reverse target coverage: projected union along the target element, overlap and partial coverage explicitly distinguished. Scalar review can still inspect partial correspondence; whole-member auxiliary comparison is not inferred from partial/ambiguous target coverage.
- Exact attachment signatures are removed from consideration first. Multiple remaining same-family records on both sides remain ambiguous rather than being assigned in source order. Unmapped companion nodes and V14 flange node layout remain raw/unassessed.
- V11/V14 SIF common fields 15/16 have swapped torsional/axial ordering; the pinned converter documents the semantic map. Nonzero version-only fields are retained as unassessed, not treated as equivalent.
- All unmatched member records have explicit unassessed rows; CSV includes reverse coverage and raw before/after for ambiguous records. Transfer stays locked.

## Results
- Actual source 3/target 3-1: two diagnostic candidate anchors 20030/7030 and 5010/7430 (not owner-certified or asserted via names). 43/43 and 83/178 source node matches, 126 total; 95 A + 99 B unresolved; 7 reported property/attachment changes and 327 unassessed rows with the stricter ledger. Source/target original hashes are pinned in benchmark manifest; no source edit.
- Actual BM Target1/Target2 and S1/S2/S3/T inherited independent source replays retained; exact source hashes, registration falsifiers, ambiguous attachment and reverse coverage tests.
- Synthetic two-component direct JS kernel 10k/50k elements per side: 10,002/50,002 node pairs and complete 10k/50k reverse coverage; 39,998/199,998 pair checks. Local 4.147/8.967 s, RSS 239/513 MiB. See docs/evidence/component-compare-scale.jsonl. Not full-browser timing or arbitrary plant-size qualification.
- New browser qualification: original larger pair load/promote, A grouped registrations, C scope selection, stale export invalidation, transfer remains locked. Hosted CI validates the actual journey.

No licensed CAESAR comparison, actual physical identity approval, full engineering equivalence, or property transfer/write qualification claimed. Separate Method B remains TBA. Review unresolved component offsets via original CII/owner evidence before any transfer design.
