# PR #12 residual independent CAD admission remediation

Scope: CIIWorkSpace Pipeline 3D only. Previous independently reviewed head
`be4c94931ed00a4f9bf453d2b50d02e50dfbd696`; main remains
`0f51368cdfb019ab94ffbf0909c8936dfc624e6b`. PR #13 is unchanged.

## Residual P0 (IR-01)

The source-grade CAD polyline parser previously parsed and discarded bulge and
center values. It also accepted a coordinate suffix with an arbitrary prefix.
All curve evidence is now segment-bound: original raw line, row index and
typed value for bulge, radius, start/end angles, optional center, and endpoint
XYZ. Coordinates must satisfy the entire row grammar. Duplicate, out-of-order
(before the first point), trailing, closed and multi-entity grade polylines are
not silently interpreted as an open straight route.

- No arc evidence, or a sole explicit zero bulge: planar chord.
- A nonzero bulge requires explicit positive radius and both finite angles.
  The signed sweep is determined by bulge: theta = 4 atan(|bulge|).
  Radius/chord must satisfy c = 2 R sin(theta/2); signed angular sweep
  must match theta. Major arcs and negative bulges are not reduced to minor
  arcs. If supplied, center must agree with both endpoint radii, planar Z and
  directed polar angles. Without center the angles are sweep evidence only.
- Incomplete or contradictory source is rejected with a source diagnostic;
  no InputXML, UXML or converter handoff. Numerical agreement uses
  1e-8 relative/absolute guard, not an owner-approved engineering tolerance.
  Declared polyline length, if present, must agree within 1 mm (existing
  three-decimal-metre station output resolution). Duplicate metadata rejected.
  Nonplanar, zero-length and unrepresentable chainage also rejected.
- Consistent curves yield chainage R theta. Existing Pipeline grade
  station/elevation linear interpolation remains unchanged (not an assertion
  that a CAD arc is a native pipe bend). The 10 m route / 15.708 m grade witness
  now retains route-end Z=4,820 mm in review, and export stays HOLD for
  overrun. Consistent matching 15.708 m grade/route positive control can
  produce source InputXML; all usual engineering release gates remain.

## Qualification scope

The independent residual-cad.mjs, worker-boundary.mjs and earlier sealed
reproductions are retained unmodified and replayed. Targeted test additionally
covers center contradictions, duplicate and misplaced fields, signed major
sweep, zero bulge, complete curve and malformed Table 1 coordinate prefix.
Hosted browser suite enters raw inputs through the UI, tests every seven
residual falsifier, additional center contradiction and complete-overrun hold,
and exercises valid curve export. Original fixtures and both mock TSVs are
unchanged; PR #13 source changes are not touched.

Windows desktop and licensed CAESAR II validation remain not verified. No
merge, deployment, solver/default change or engineering release. Final
independent exact-head review required.
