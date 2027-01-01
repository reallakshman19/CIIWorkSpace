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
