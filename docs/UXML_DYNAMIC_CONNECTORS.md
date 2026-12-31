# Dynamic UXML connectors (Method C workspace extension)

Separate draft based on exact PR #18 R18 head a217293dcbb675ff18a83c41bccac5b0614b423c. PRs #16–18 are not altered. No engineering authority or writer policy changes.

Reference: XML Compare Utilities, xml-compare/XmlCompareGraphConnectorLane.js
at 01a6ce57a36b97d1c7be60628d7eebf5b931c268. Reuse the native CIIWorkSpace
Method C-style geometry SVG and reviewed pair state, not the reference page
or iframe. Reference connector approval counts remain evidence-oriented.

## Workflow
1. UXML Compare > Object types: map independently discovered source and target
   collections (for example, Node -> Nodes). Select a reviewed 1:1 rule.
2. Objects / geometry > Dynamic connectors: choose String/composite/regex,
   Numeric scalar, or Numeric 3D (SRSS).
3. String: choose up to four ordered fields independently on each side, explicit
   join separator, optional regex capture group (0 = whole match), optional
   trim/case normalization. Example A.Key1="SL", A.Key2="101.1", join "-",
   source pattern `^(SL-\d+)(?:\.\d+)?$`, group 1 -> "SL-101"; B.Key3="SL-101".
   No implicit suffix deletion. Unmatched regex never supplies a key.
4. Numeric: choose one field or ordered E/N/EL vs X/Y/Z; declare units (mm,
   m, in, ft, or unitless scalar). Positive tolerance is inclusive; default 100
   mm. SRSS sqrt((100-100)^2+(100-50)^2+(101-100)^2) = 50.009999... mm.
   Exact original decimal tokens, exact rational unit conversion and exact
   squared distance determine membership; displayed distance is approximate.
5. Find field candidates. Purple dotted links = unique review candidates;
   amber dotted = ambiguous/conflicting candidates. Click existing canvas links
   to focus/select the ledger, Delete excludes. Nonspatial records use ledger
   and manual object selectors. Select all unique or select high confidence
   (unique string or exact distance <= half tolerance). Explicitly confirm
   selected pairs. Confirmed teal links belong to the existing mapping state;
   ambiguous candidates are never included by bulk actions. Manual choice of
   an ambiguous pair still requires the existing explicit pair confirmation.
6. Select genuine reviewed physical anchor pairs in the existing registration
   table; existing 3–32 noncollinear canonical MM anchor fit remains unchanged.
7. Fields and Transfer remain separate; dynamic matches alone authorize no
   edits. The existing transfer preview, per-property authority and new-copy
   rules remain unchanged. Receipt includes file SHA, rule, original values,
   canonicalized keys, exact squared distance and review evidence. Original
   source/target files are not modified.

Numeric spatial buckets and string hash keys avoid all-pairs search. Every
target hit contributes to reverse ambiguity even when its source has multiple
hits. Existing manual pairs take precedence. Limits: up to 20 displayed hits
per source (full hit count retained), 2,000 projected dynamic links and
1,000,000 comparison budget; refine scope rather than silently truncate
qualification. Regex executes only in a dedicated cancellable worker with
15 s timeout. Source replacement or recipe edits invalidate candidate state;
worker completion is checked against current revision and rule before changing
the approved-pair state. No approval is inferred from a regex or numeric match.
