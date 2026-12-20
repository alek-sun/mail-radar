# Owl drawing before the species test mode

Saved on 2026-12-20, before «Форма → По виду (тест)» was added.

- `owl.px.js` — the pxl sprites (same as `art/owl.px.js` at that time).
- `owl-scene.html` — the whole `<span class="owl-scene">…</span>` markup from `index.html`.
- `gen.py`, `scene.py`, `shade2.py` — the generators that built it (they read pxl ascii exports from `/tmp/owlpx` and write `/tmp/owlgen/scene_svg.txt`).

## How to roll back

The quick way needs no files: pick «С ушками» or «Круглая» in «⋯ → Сова → Форма». The test mode only adds hidden `.form-species-*` groups.

To remove the test mode completely:

1. Replace the `<span class="owl-scene" aria-hidden="true">…</span>` element in `index.html` with the contents of `owl-scene.html`.
2. Delete the CSS block that starts with `/* Test mode «По виду»` in `index.html` and the «По виду» button in the «Форма» row.
3. Copy `owl.px.js` back to `art/owl.px.js`.
