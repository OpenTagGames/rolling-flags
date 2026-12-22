# What this project is made with

| Part | Licence | Where it is |
|---|---|---|
| [Box2D](https://github.com/erincatto/box2d) v3.2.0 by Erin Catto | MIT, [text](docs/box2d-licence.txt) | inside `docs/box2d.wasm`, unchanged |
| [Flag texture packs](https://github.com/OpenTagGames/flag-texture-packs) | CC BY 4.0, [text](docs/packs/LICENSE.txt) for the pictures, MIT for `docs/page/walls.js` | ten packs in `docs/packs/`, unchanged, without the splats |
| The rotation maps | they belong to their makers, see [MAPS.md](MAPS.md) | `docs/maps/r*.png` and `.json` |
| [musl](https://musl.libc.org) and [wasi-libc](https://github.com/WebAssembly/wasi-libc), through Zig | MIT | a few math and memory functions inside `docs/box2d.wasm` |
| [ws](https://github.com/websockets/ws) | MIT | installed by npm, used by the server |
| [TypeScript](https://github.com/microsoft/TypeScript) | Apache 2.0 | installed by npm, only to check the code |
| [esbuild](https://github.com/evanw/esbuild) | MIT | installed by npm, only to build the page |

The sounds are tones made by `docs/page/sound.js`. There are no fonts.
