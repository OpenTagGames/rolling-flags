# Rolling flags

**[Play it in your browser](https://OpenTagGames.github.io/rolling-flags/)**, against bots, with one press.

![Eight balls on a map, red against blue](media/film.webp)

A small, complete capture the flag game with rolling balls. Take the other team's flag and bring it to your own. Who carries a flag pops when an opponent touches it. It is written in TypeScript, with Box2D v3 as WebAssembly, and short enough to read in an evening. There is [the same game in Rust](https://github.com/OpenTagGames/rolling-flags-rs), with the same page.

- 72 rotation maps of the classic flag game with their makers' names, and six of our own: [MAPS.md](MAPS.md)
- Ten texture packs and a plain look
- Boosts, bombs, spikes, gates and buttons, portals, gravity wells, team tiles, three power-ups, neutral flags, overtime
- Alone against simple bots, or with friends over a small server
- Keyboard and touch
- Opens any map in the PNG and JSON format of the community, or one sent in the address: "Play now" in the [map finder](https://opentaggames.github.io/map-finder/) does that

## Play with friends

You need [Node](https://nodejs.org) 22.18 or newer. Download this folder, open a terminal in it and run:

    npm install
    npm start

It prints the addresses to open, on your computer and on others in your network. For friends elsewhere, run it on a computer they can reach. Everybody who presses "Play with everyone on this server" is in the same game, and bots fill the empty places.

    npm start -- --port 9000 --bots 4 --map my-map.png
    npm start -- --map 93653

The second line plays one map from the community's map site, by its number.

## Keys

| Key | What it does |
|---|---|
| Arrow keys or WASD, or drag with a thumb | roll |
| Space, or the round button | set off a blast, when you hold that power-up |
| N, R | next map, random map |
| T | next look |
| M, B | sound, bots |
| Escape | menu |

There are three power-ups. Quick (green ring) speeds you up. Blast (red middle) throws everybody around you away, and goes off by itself to save you once. Tag (dashed ring) pops every opponent you touch.

## For developers

| File | What is in it |
|---|---|
| `src/game.ts` | the rules: flags, tagging, pieces, score, clock |
| `src/physics.ts`, `src/numbers.ts` | keys, boosts, blasts, wells, and every number |
| `native/flag.c`, `src/box2d.ts` | the bridge to Box2D |
| `src/map.ts`, `src/outline.ts`, `src/png.ts` | reading maps |
| `src/bots.ts` | the bots |
| `src/session.ts` | a game in the browser, alone or online |
| `src/room.ts`, `src/server.ts` | the server |
| `docs/` | the page, as GitHub Pages serves it. `docs/engine.js` is built from `src/`, all else there is written by hand |

    npm test          physics and rules, and every map played by bots
    npm run check     types
    npm run build     src/ into docs/engine.js
    npm run bench     what a room costs on your computer

[PHYSICS.md](PHYSICS.md) tells how the physics was matched and lists the numbers. You only need a C compiler when you change `native/flag.c`, see `native/build.sh`.

What it does not do: there are no accounts, no chat, no rooms and nothing against cheating. It is a game to play, read and build on.

## What a room costs

It depends on the computer and on what is in the room: people, bots, or both. `npm run bench` measures yours in about six minutes, in four rows from the bare rules to eight people online. On Linux, allow it more open files first: `ulimit -n 20000`.

## How much faster is the Rust version?

About 1.8 times as many rooms fit on one core with the bare rules, and about 1.9 times with one person and seven bots. A room needs 40 to 65 percent of the memory.

| In the room | Rooms on one core, TypeScript | Rooms on one core, Rust | Memory a room, TypeScript | Memory a room, Rust |
|---|---|---|---|---|
| Rules and physics only | 800 | 1,500 | 0.42 MB | 0.21 MB |
| 8 bots | too uneven | too uneven | 0.42 MB | 0.27 MB |
| 8 people online | no fair number | no fair number | 0.81 MB | 0.33 MB |
| 1 person and 7 bots | 220 | 420 | too uneven | too uneven |

![The same numbers as bars](media/speed.svg)

**These are rough numbers.** They are the middle of five runs on one computer, an Apple M5 Pro that was busy with other work, rounded to two digits. Your computer and what is in the room change all of them.

- "Rooms on one core" is how many ran together with a quarter of the core left free.
- "Too uneven": the runs differed by more than a third, so we print no number. That also goes for the time of a single step. In every row, though, the slowest Rust run had shorter steps than the fastest TypeScript run.
- "No fair number": the eight people were played by the same computer, which shared its time with the rooms. Measured like that, both versions held about as many rooms, 126 in TypeScript and 121 in Rust. Do not expect the full gain with a room full of people.

We did not measure where the gain comes from. Rust is compiled ahead of time for your processor, and so is its Box2D, which runs as WebAssembly in the TypeScript version. Rust also has no pauses to clean up memory.

Measure it yourself: `npm run bench` in the TypeScript version, `cargo run --release --bin bench` in the Rust version. `bench/results.json` has all five runs, also of what is left out here, and `python3 bench/chart.py` draws the bars.

## Licence

MIT for the code and our six maps, see [LICENSE](LICENSE). The rotation maps belong to their makers and are not under that licence. The texture packs are from [Flag texture packs](https://github.com/OpenTagGames/flag-texture-packs), CC BY 4.0. Box2D is by Erin Catto, MIT. [THIRD-PARTY.md](THIRD-PARTY.md) lists everything. This is an unofficial fan project, not made or approved by the makers of any game.
