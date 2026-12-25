#!/bin/sh
# Rebuilds the generated assets. Nothing in this folder runs in the browser.
#   sh assets-src/build.sh [type|textures|card|desk|stills|all]
# Node:   npm install, once, in the project root
# Python: pip install bpy==5.3.1 pyoidn fonttools brotli skia-pathops uharfbuzz cairocffi numpy scipy pillow
# desk path-traces its light on the CPU: about half an hour on two cores.
set -e
cd "$(dirname "$0")"
T=${WORK:-${TMPDIR:-/tmp}/yoink-assets}
mkdir -p "$T"
do_type() { python3 type/fonts.py; python3 type/glyphs.py; python3 type/sdf.py; }
do_textures() { python3 pcb_tex.py; python3 paper_tex.py; }
do_card() { python3 card.py "$T/card.blend"; python3 export.py "$T/card.blend" "$T/card_raw.glb"; node pack.mjs "$T/card_raw.glb" ../public/models/y1.glb; }
do_desk() {
  [ -f "$T/card.blend" ] || python3 card.py "$T/card.blend"
  python3 desk.py "$T/card.blend" "$T/desk.blend" "$T/desk.json"
  python3 bake_desk.py "$T/desk.blend" "$T" 48 1.33334
  python3 desk_export.py "$T" "$T/desk.json" ..
  node pack.mjs "$T/desk_raw.glb" ../public/models/desk.glb
}
do_stills() { node stills.mjs; } # needs npm run dev in another terminal, plus: npm i --no-save playwright sharp
case "${1:-all}" in
  type) do_type ;; textures) do_textures ;; card) do_card ;; desk) do_desk ;; stills) do_stills ;;
  all) do_type; do_textures; do_card; do_desk ;;
  *) echo "unknown step: $1"; exit 1 ;;
esac
