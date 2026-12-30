# Method C visual node connector (draft)

In Compare → Method C, switch on **Connect nodes**. Drag a visible source-node marker onto a target-node marker (or vice versa). A live amber connector follows the pointer and snaps to an unambiguous opposite-side node; release stages the exact IDs. **Confirm selected pair** is the existing explicit review action. Confirmed pairs are teal; pending pairs are dashed amber. Both remain only screen-space correspondence evidence, not geometric members or physical identity qualification.

- Pan/Orbit/scroll/fit and exact-ID selection remain available; empty-space pan is unchanged. Escape, pointer cancellation, off-target drop and an ambiguous projected hit do not commit anything. Ambiguity requires zoom or an explicit exact-ID selection.
- One-to-one mapping, source/target SHA custody, session save/reload, registration anchors, reconciliation and read-only Transfer paths are unchanged.
- Links recompute from the two independently rendered canvas views after pan, orbit, zoom, projection or resize; only pairs with both endpoints inside their viewports are shown. Rendering uses three shared SVG paths rather than one DOM node per mapping.
- No solver, CII field, original/working bytes, engineering coordinates, topology, or writer changes.

Evidence: 3 focused node-hit tests; 129 total local regression tests pass. Existing actual Source3/Target3-1 Chromium suite extends the pointer journey with Escape, pending and confirmation, mapping session save, projection redraw and removal. Local Chromium is unavailable on the execution computer, so hosted CI is the browser acceptance gate.
