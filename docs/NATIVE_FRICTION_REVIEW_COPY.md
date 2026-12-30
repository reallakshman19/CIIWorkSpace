# Native CII friction transfer review-copy qualification
Baseline main `f8e5f242ebcbc9aa386a5020a9164a9b67a35418`.

## Scope and design
Separate independent module, no changes to topology reconstruction, registration,
names writer, source app, default, or CII parser. Method C provenance (or a complete
current A/reconciled receipt) is replayed by the existing worker authority on every
copy generation. The preview itself remains read-only. Its exact digest, input hashes,
selected one-to-one physical pairs, and separate explicit same-global-axis and
pair confirmations are required. Only existing unique native V14 metric Y-up type
14 (+Y) slots with identical raw stiffness/gap and no CNODE are admitted. Changes
are restricted to friction. No source-absent deletion, new slot, pointer reassignment,
guide, anchor, rigid, fitting, hanger, other law or orientation conversion.
Only ASCII text with uniform LF or CRLF in each original is admitted; target bytes are preserved.

UI: Transfer → choose reviewed pairs → Native restraint fields → Generate reviewed
preview → select eligible friction rows separately → confirm common +Y and physical
mapping → Generate native CII review copy → download new CII and receipt. Any changed
selection or mapping invalidates output. This does not mutate either original revision;
it is never an engineering acceptance or production model approval.

Core asserts exact native owner and slot witnesses, fixed-width 13-character token,
postimage geometry, counts, element, coordinate seed, frame and units equivalence;
all restraint records and unrelated slots are unchanged. Reversing the same edit list
restores the original target byte-for-byte. Output has independent SHA-256 and an
exact change ledger (including old/new token and byte offset).
Regression tests use actual S1/T fixtures, with example pairs 4560→1000 and 5190→1115
as test premises, not a claim that the user confirmed actual physical mapping. Both
directions exercise the two differing friction fields. Tests reject stale/forged preview,
unconfirmed, duplicate, unchanged and unsupported anchor selections. Hosted browser
test exercises actual UI review and file download for 4560→1000.

## Pending
Independent review, actual owner physical station review, licensed CAESAR II model
validation and approval prior to merge/deploy. Broader restraint types including
anchors, guides, CNODE, new pointers, gap/stiffness edits and unit/frame conversion
are deliberately outside this qualified subset. Warning rows remain visible in the
existing proposal ledger. No claim of engineering agreement or zero CAESAR errors.

Third proposed anchor 4300→945 and 350 mm numeric review replay (test assumptions,
not owner-confirmed): 53/57 candidates, 106 proposal rows, two friction fields.
A5190→B1115 target pointer 74 slot 1; A4560→B1000 target pointer 121 slot 1.
Both 0→0.30. Target preimage SHA abfa3ffc9281fe75d4170b2d885d554cb1f120dadedae7c7ab609548b63cc060;
two-token candidate SHA 34807ed5077d81c807f9a73fb9e8cb811bf977c2583514590869eb8c58d9c07c.
The terminal anchor is not in the selected scope.

## Stage 2 authority remediation (PR #11)
The worker issues a unique preview identity on each transfer preview and records
it in a private current-issuance store per mapping method. The receipt digest
binds it, the exact mapping, revisions, direction, reviewed selection and rows.
Refreshing the preview or invalidating/replacing the map revokes the earlier
approval, even for byte-identical input. The copy request must match the current
issued digest and the worker's rebuilt read-only ledger. Invalidation/reissuance
during the final asynchronous receipt digest also prevents delivery. UI monotonic
review and copy revisions prevent clear/reselect of identical controls from
reviving an in-flight or previous download. A standalone helper no longer
exports an executable postimage builder; the byte construction lives privately
behind the worker authority closure. An isolated factory/receipt is not the
actual worker's authority.

Raw restraint actions remain visible even if native copy is held. The native-copy
eligibility data distinguishes profile/carrier admission and signed-axis evidence.
For a registered component pair, compare the rotation of signed +Y against +Y,
with a fixed conservative **0.01 degree numeric consistency bound** (not a
physical or engineering tolerance). Reject an opposed/oblique or invalid rotation,
incompatible registration, or Method C pair outside its registered XYZ bounds.
A/C reconciliation carries both source-bound registration witnesses and cannot
discard a contradictory applicable transform. A manual pair without registration
still requires separate explicit physical identity and independent common-global
+Y confirmation; a numerically consistent transform does not qualify either.
There is no generic acknowledgement override of a contradictory registration:
resolve the mapping/registration and issue a fresh reviewed preview instead.

Both originals must be admitted native V14 Y-up with matching units and ASCII,
each with uniform LF or CRLF (the files can differ in their uniform convention);
mixed endings or bare CR in **either** file and non-ASCII/BOM are held. The
target's exact terminators are preserved. V11/V11 and mixed V11/V14 remain
read-only proposal ledgers; no actionable native friction copy rows appear.
No change to anchor/guide, pointer, geometry, stiffness, gap, raw names or other
restraint fields. Licensing/owner/CAESAR qualification remain separate.
