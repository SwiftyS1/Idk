#!/usr/bin/env bash
# Rebuild the dragon from nothing.  bash run_all.sh [stage ...]
# Stages (default: all but retopo): setup sculpt retopo parts build render export validate sheet demo
# retopo makes a slightly different body mesh every time, so the one in use is kept in data/. After running it,
# measure CREASE and DROP in parts.py again.
# DRAGON_WORK = folder for the venv and intermediates (default: <asset>/.work)
set -euo pipefail
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; ASSET="$(dirname "$SRC")"
export DRAGON_WORK="${DRAGON_WORK:-$ASSET/.work}" PYTHONPATH="$SRC${PYTHONPATH:+:$PYTHONPATH}"
mkdir -p "$DRAGON_WORK" "$ASSET"/{data,out,renders}; DRAGON_WORK="$(cd "$DRAGON_WORK" && pwd)"
VENV="${DRAGON_VENV:-$DRAGON_WORK/v}"; PY="$VENV/bin/python"; BLEND="${DRAGON_BLEND:-$ASSET/out/dragon.blend}"
FACES="${DRAGON_FACES:-24000}"
[ $# -gt 0 ] || set -- setup sculpt parts build render export validate sheet demo
cd "$DRAGON_WORK"   # sculpt, retopo and parts_run exchange files through the current folder
say(){ printf '\n== %s\n' "$*"; }
script(){ # script <file> [args]: fail clearly when a stage has not been written
  local f="$SRC/$1"; shift; [ -f "$f" ] || { echo "missing $f" >&2; exit 3; }; "$PY" "$f" "$@"; }
for s in "$@"; do say "$s"; case "$s" in
  setup) [ -x "$PY" ] || { if command -v uv >/dev/null; then uv venv -p 3.11 "$VENV"; else python3.11 -m venv "$VENV"; fi; }
         P=(bpy==4.5.18 numpy scipy scikit-image pillow imageio imageio-ffmpeg)
         if command -v uv >/dev/null; then uv pip install -q -p "$PY" "${P[@]}"; else "$PY" -m pip install -q "${P[@]}"; fi ;;
  sculpt) script sculpt.py body.npz ;;
  retopo) script retopo.py "$FACES"; script touchup.py quad.npz body.npz body_quads.npz   # nostrils + unfolding
         cp body_quads.npz "$ASSET/data/body_quads.npz" ;;
  parts) script parts_run.py ;;
  build) script build.py "$BLEND" ;;
  render) script render.py "$BLEND" "$ASSET/renders" ;;
  export) script export.py "$BLEND" "$ASSET/out" ;;
  validate) script validate.py "$BLEND" "$ASSET/out"; script check_legs.py "$BLEND" ;;
  demo) script render.py "$BLEND" --demo --out "$DRAGON_WORK/reel"; cp "$DRAGON_WORK/reel/demo.mp4" "$ASSET/out/demo.mp4" ;;
  sheet) script sheet.py "$ASSET/renders" "$ASSET/out/character_sheet.png" ;;
  *) echo "unknown stage: $s" >&2; exit 2 ;;
esac; done
