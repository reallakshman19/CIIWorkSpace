# ISO NOTE two-sided scale and custody optimization (M07)

Stacked on exact PR23 `c5312948a51754066fa4835585f73e946167115c`. Optimize canonical artifact hashing to serialize once and avoid building a full redundant XML DOM before independently reconstructing each large report. The strict XML parser validates the canonical generated header/source prefix; byte-for-byte equality with the entire deterministic reconstruction is mandatory, so inserted nodes, malformed tails, reordered data, changed bytes, foreign XML/DTD and alternate roots do not become admissible. The native UXML parser/writer was not changed. A separate adversarial test checks the entire tail. Report format and artifact digests unchanged.

Actual local complete synthetic two-sided ISO NOTE macro pipeline (CSV A/B, both UXMLs, exact reconstruction, all matches, typed gap and coverage evidence, CSV, digest and one-to-one row conservation):

| rows per side | A/B UXML bytes | CSV bytes | elapsed ms | peak observed stage RSS MiB | CSV SHA-256 |
|---:|---:|---:|---:|---:|---|
| 1,000 | 1,924,638 / 1,875,782 | 1,512,488 | 1,706 | 209 | c173d54e7579a87a775698250b9f363a611b0e2fc9ede8d4202140798d9fa917 |
| 10,000 | 19,369,814 / 18,915,870 | 15,237,498 | 13,863 | 1,057 | cc232fd2d6018449b48af56800da30a0bb8ed67002871b6dce42496dcd37f3c5 |
| 50,000 | 97,531,278 / 95,410,270 | 76,717,498 | 74,188 | 2,300 | bba39c73acf4add8f62be855bb9d5fd13e58492feaaeb8140d8918e70b71ac8f |

Each scale has exactly N source and N target rows, N unique exact matches, N typed gap matches and N coverage matches; CSV row count N, output digest reverified and every source/target row used once. Engineering authority NOT_EVALUATED. Timing is end-to-end with output serialization, observed RSS sampled at stages (not instrumented peak). These are Node process results, not 50k full Chromium/UI render benchmarks. Browser UI keeps paged rows and worker-local artifacts; two-sided industrial browser memory/responsiveness still needs a separate run. The 50k full report/audit serialization is expensive; do not advertise instant UI.

Host these same bounded three scale commands in standard CI in addition to all existing tests/browsers. Focused workflow suite 28/28 passed. Separate support-report revision discrepancy register and independent review remain outstanding. No merge/deployment, solver or native writer change.
