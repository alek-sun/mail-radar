# Owl art generators

How the owl scene in `index.html` is built:

1. `shade2.py` (run in a folder with the sprite sources) shades the pxl sprites and writes `owl.px.js` (copy it to `art/owl.px.js`).
2. Export the ascii grids: `npx github:uilianks/pxl ascii art/owl.px.js <sprite> > /tmp/owlpx/<sprite>.ascii` for `base`, `base_round`, `wing_l`, `wing_r`, `grip`, `reach`, `wing_mid`.
3. `gen.py` builds the owl, the lens and the species heads (`species_heads`, `body_marks`) into `/tmp/owlgen/parts.json`.
4. `scene.py` composes the whole scene into `/tmp/owlgen/scene_svg.txt`; put it inside `<span class="owl-scene" aria-hidden="true">…</span>` in `index.html`.

The paths are the temporary ones used while drawing; change them if you run the scripts elsewhere.
