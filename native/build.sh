#!/bin/sh
# Builds docs/box2d.wasm from Box2D v3.2.0 (unchanged) and flag.c. You only need this when you change flag.c.
# Needs Zig 0.13 (ziglang.org), which brings a C compiler for WebAssembly. Set ZIG when it is not on your path,
# BOX2D_SRC when you already have Box2D, and WASM_OPT to make the file smaller.
set -eu
cd "$(dirname "$0")"
box=${BOX2D_SRC:-box2d}
[ -d "$box/src" ] || git clone --depth 1 --branch v3.2.0 https://github.com/erincatto/box2d.git "$box"
"${ZIG:-zig}" cc -target wasm32-wasi -mexec-model=reactor -O2 -DNDEBUG -DBOX2D_DISABLE_SIMD -DB2_MAX_WORLDS=1024 -ffp-contract=off -std=gnu17 -w -g0 -fvisibility=hidden \
  -I "$box/include" -I "$box/src" "$box"/src/*.c flag.c -Wl,--strip-all -Wl,--export-dynamic -o ../docs/box2d.wasm
[ -z "${WASM_OPT:-}" ] || "$WASM_OPT" -O3 --strip-debug --strip-producers ../docs/box2d.wasm -o ../docs/box2d.wasm
ls -l ../docs/box2d.wasm
