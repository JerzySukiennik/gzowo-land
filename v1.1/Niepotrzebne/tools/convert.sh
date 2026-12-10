#!/bin/zsh
# Gzowo Land: converts raw Poly Haven glTF to optimized GLB (webp 1k textures, meshopt)
RAW="$1"; OUT="$2"; BIN="$(dirname $0)/node_modules/.bin/gltf-transform"
for d in "$RAW"/*/; do
  id=$(basename "$d"); f="$d/$(cat "$d/.done" 2>/dev/null)"
  [ -f "$f" ] || continue
  [ -f "$OUT/$id.glb" ] && continue
  nice -n 10 "$BIN" optimize "$f" "$OUT/$id.glb" --compress meshopt --texture-compress webp --texture-size 1024 --palette false --simplify false >/dev/null 2>&1 && echo "ok $id" || echo "FAIL $id"
done
echo ALL DONE
