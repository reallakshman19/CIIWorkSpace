# UXML Workflows — evidence graph migration
Owner-approved scope, 1 January 2027. One new peer tab, not a Compare sub-tab.
One physical file can have one or many logical roles, and no artificial second
input is required. Existing UXML Compare and Transfer remain independent.

| Phase | Completion contract |
|---|---|
| G01 | Versioned evidence-only graph, CSV/TSV, selected Excel sheet, XML tree; source bytes/hash; explicit role and type profile, arbitrary grouping up to documented depth, typed text/numeric units, three distinct XYZ fields plus declared frame, immutable exact re-open; deliberately separate from native engineering UXML and v1 report. |
| G02 | Shared single-graph and optional split/overlay relationship canvas; role/type selectors, typed exact/regex/numeric/spatial rules, direction/cardinality, ambiguity and review receipt; no implied physical links or native approval. |
| G03 | Generic unary extract/audit, intra/inter graph joins, bounded traversal, validation, group/pivot/projection and CSV/XLSX/UXML proof exports. |
| G04 | Navis Tag single-file ISONOTE extraction, optional support model association with review, raw notes and source witnesses, ambiguous identity held. |
| G05 | Support/Steel combined or multi-source graph, explicit multi-hop ownership/contact candidate evidence, not load-path certification. |
| G06 | PS/SL family clash audit from G05 graph, optional clash observations, exact family/occurrence identities and click-to-highlight evidence. |
| G07 | Full regression, mock and actual-source evidence, 1k/10k/50k, independent review before separately authorized release. |

## G01 contract
`uxml-evidence-graph-v1` contains a source registry with original byte payload and SHA-256, explicit source/profile declaration, object occurrence IDs scoped by source and role, source hierarchy `CONTAINS` edges, raw cells or XML element attributes/text, normalized lexical field values, numeric unit declaration, and optional report-display point with three named field witnesses. Field witness is relative to the parent object's source occurrence; the object's witness provides the source SHA and row or XML offsets. Group containers are report groupings, not engineering ownership. No inferred relationships or geometry. A row with malformed coordinates stays auditable as table evidence.
Whole artifact is serialized deterministically and re-open requires byte-exact reconstruction from source and profile. Native converter gates refuse this envelope and its graph sections. No native-write or analysis authority. The XLSX intake is limited to UTF-8 OOXML ZIP32, exact worksheet name, row 1 headers, stored/deflated internal parts, explicit Excel row/cell witnesses; formulas are never evaluated, their raw cached tokens are retained and flagged UNVERIFIED, and error cells are diagnostic-only. Unsupported archives/types report a clear error, and no external links or macros execute. Header names optionally bind exactly; duplicate headers retain column ordinal. Current design limits: 8 sources, 16 roles, 16 MiB per source, 64 MiB aggregate sources, 64 profile fields per role, 16 group levels, 64 XML levels, 200,000 objects, 128 MiB serialized graph.

## G04 Navis slice
The Navis adapter consumes exchange/viewpoints/view/comments/comment/body and
redlines/rltag/pos3d/pos3f from the original XML. Within-document tag/comment
occurrences are explicit scoped identities; raw comment and parsed note tokens
are evidence, not support-law changes. Bounds-only occurrence is table-only.
An explicitly declared frame and source length unit are required for XYZ.
Support tables can declare three disjoint regex capture bindings within a POS
cell (original source and capture offsets remain available). The single-input
Navis extract emits comment text, not a model-support match. An optional support
association uses the same role connector canvas. Differing frames require
explicit paired anchors: one translation with parallel axes declared, or
three or more noncollinear proper rigid anchors with residual tolerance.
Registration is report display only; boundary uncertainty remains REVIEW.
Only a unique eligible live-reviewed pair can emit an associated Support
ISONOTE column; unresolved/ambiguous alternatives retain proposed raw text,
with existing note separate. Route directives are not interpreted as automated
physical propagation; any later bounded route association must use explicit
reviewed source relationships, not guessed topology. No native writes.

## G05 Support/Steel slice
Combined staged JSON is a single source with four selectable logical partitions
(carrier, support member, steel group, steel member); separate files are optional.
The source bytes and exact JSON paths are retained. Source parent/child evidence
becomes containment, not physical connectivity. Legacy
SupportSteelRelationshipBundle.v1 is imported as observations and scoped member
inventories, not replayed as source-certified contact. Source world bounds/axes
require explicit frame, unit and world-geometry declaration. True steel axis
endpoints and source support/steel bounds are required for proximity candidates.
Same-source, same branch, scoped family and frame are required for member-chain
candidates. Name references are explicit candidates; conflicting/duplicate
references and owner/scope conflicts remain REVIEW. Bounded interval indexing
and one witnessed path per start/target make the result auditable without
asserting contact, capacity or physical load-path certification. The same
interactive canvas displays true axes and declared bounds, and report path
selection highlights exact source occurrences.

## G06 PS/SL family audit slice
Consumes the same G05 source graph and calls its candidate engine once. Single
combined staged or legacy bundle source works without a comparison target.
Optional clash XML is represented as a source-tagged observation with both
original pathlinks, exact member identities, explicit branch scope and raw
distance/status; only uniquely scoped exact links are marked as report
observation links. Conflicts, duplicated GUIDs and unknown scopes remain review.
An optional register role uses explicitly selected member and branch fields.
Family root, exact member alias and scoped occurrence remain distinct. Detail
report retains all member/expected register/observation occurrences; scoped
summary counts distinct exact members, duplicate rows and observation
inventories separately, rather than counting path/candidate duplicates as
members. Report path clicks reuse the shared relationship canvas. Neither
imported clash status nor inferred support/steel evidence certifies actual
contact, clearance, capacity or restraint design.

## G07 integrated qualification
Integration exercises one graph containing combined staged model, Navis XML,
legacy clash observations and optional register. All three domain report
templates execute against the same source-backed artifact, CSV/XLSX/UXML
hashes are checked, live note review requires exact text and spatial evidence,
and every domain report is denied by native CII or XML generation. Separate
industrial synthetic scales cover 1k and 10k world-shape support/steel pairs,
50k compact source-member inventories, and the prior 50k graph/role
connector tests. The 50k compact inventory is not a 50k full shape geometry
qualification. Existing v1 report outcomes are separately replayed against
the private actual workbook baseline; no private workbook data is published.
Independent review remains a separate gate. No release or engineering
authority follows from hosted green CI.
