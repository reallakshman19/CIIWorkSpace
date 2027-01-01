# Engineering Override & Approval — explicit reviewed CII copy
Owner request 31 Dec 2026 +04. Branch based on PR15 main; UXML drafts #16–18 remain separate. No merge/deploy in this implementation.

## User workflow
1. Prepare both CII revisions, map nodes and whole members, choose direction and fields (wall_thickness, nodeAttachments or nodeRestraints).
2. Proposal ledger shows compact engineering values and warning count. Details expands raw, origin, decoded restraint, incoming CNODE and owner evidence. No evidence is dropped.
3. Section 7 Engineering Override & Approval offers explicit wall accept-source/custom/retain, and eligible existing simple type-14 or type-8 additive/replacement/deletion operations. **Select all** selects every eligible source/add/replace candidate across pages, never deletion or custom-only rows. **Select high confidence** selects the bounded direct mapping subset (same explicit section/OD/material, no protected fittings, lengths agree, no downstream inherited dependency), not engineering-qualified properties. Existing native transfer panel separately offers a high-confidence standard writer subset. No automatic transfer; review required.
4. For restraint edits acknowledge same signed global axes. Preview selected changes invokes the worker with no output CII bytes; it validates the complete intended postimage and inverse and issues a unique plan ID tied to the current preview, exact selected action/value and axes. The UI displays exact counts and the selected before/proposed/action fields; approve explicitly, generate review CII, download CII and receipt. Changing any selection, mapping, direction or input revokes UI outputs. Worker denies missing/stale plan, forged row, conflicting duplicate selection and different preview postimage.
5. Original A/B bytes remain unchanged. Reviewed CII is not an engineering release. Standard name/member operating and existing-law writer remains separate to avoid silent mixed authority.

## Native authority and evidence
- Same admitted V11 or V14 dialect, ASCII uniform EOL, exact same UNITS and axis convention. Wall requires verified mm, exact decimal positive wall less than half OD and greater than corrosion allowance. Source native value or exact carry-forward origin verified. Fitting/rigid/offset warnings remain; reducer inlet/outlet coupled section edits held. Catalogue and CAESAR stress/design checks are unverified.
- Unselected inherited wall must stay at original value; materialize only a required first downstream boundary, then exact inverse. No silent downstream section changes. All unrelated native members, metadata, node coordinates/frames and owner records checked on reparse.
- Restraints only explicit, incident, uniquely owned native simple type 14 (+Y) and type 8 supported horizontal zero-friction guide slots. Raw auxiliary tags empty; exact numeric terms. Existing same-type/axis equal terms retained. Unsupported axes, ambiguous ownership, incoming or outgoing CNODE, compound overlapping laws, rigid/finite transition, unqualified units and contradictory registration remain review-only. Existing owners preferentially filled only in demonstrably inactive slots; otherwise new 24-row block on an empty incident IEL. Delete only explicit slot; compact only touched completely emptied blocks, update CONTROL and renumber exact affected IEL pointer ordinals while preserving logical ownership, other slots and CNODE bytes. Validate reparse graph and exact byte inverse.
- High confidence is a mapping-evidence tier, not a structural validation verdict.
- New transaction is a separate reviewed native copy, with exact current worker-issued plan; previously qualified transfer admission predicates unchanged. No general arbitrary pointer rebinding. Mixed V11/V14 not copied; conversion first.
- Benchmarks: real S1/T 41 unique node mappings, 38 whole members, B→A; exact wall 25.4→18.3, +Y 855→3790, orthogonal guide 870→3870, equal 1060→4960. Native V11 and V14 Q fixture explicit replacement and deletion. Tests check exact undo and independent byte parser. Windows and licensed CAESAR II validation not verified.

### Residual independent review EO-IR-05–07
* Exact original 13-character decimal endpoint/coordinate identity is required
  on every selected mapping; permissive diagnostic geometry does not confer
  native write authority. D/E decimal spellings are valid when exactly integral.
  Source and target are independently indexed, and the private writer rechecks.
* A node-zero slot with an explicit CNODE creates unresolved association evidence
  in the reverse inventory, not an active physical restraint. Affected edits
  remain review-only; unrelated edits retain every opaque original byte.
* Wall output prefers the existing canonical decimal token when representable,
  otherwise exact source/custom scientific evidence. Downstream inherited
  restoration uses the original resolved token. All physical section inequalities
  and original-byte/inverse checks remain in force.
* The mandatory original and expanded independent replay includes all 169
  frozen predicates; it does not establish licensed CAESAR II qualification.

### Residual independent review EO-IR-08
* Native transaction authority validates the original COORDS inventory count
  and complete original row framing (two ASCII spaces, four exactly 13-column
  decimal fields, optional trailing ASCII spaces). All coordinates must match
  exact original decimal lexical evidence and the diagnostic parsed values;
  decimal D/E forms are valid, suffix/junk and nonzero underflow are not.
* A malformed seed disqualifies the entire affected connected coordinate
  frame, not merely the seed node. A malformed global seed inventory count
  leaves the model's frame inventory unqualified. The diagnostic view remains
  available where the native diagnostic reader can reconstruct the geometry.
  Independent valid frames remain eligible for reviewed copies.
* Preview, transaction and private writer re-admit original native evidence;
  held/eligible mixed selections deny atomically. Native postimage custody
  preserves unselected original COORDS bytes. Synthetic V11/V14 worker and
  browser regression covers both side/direction, strict record boundaries,
  scientific equivalents and separate-frame valid copies.
