import { afterEach } from 'node:test';
import { readFile } from 'node:fs/promises';
import { loadBox2D } from '../src/box2d.ts';
import { buildMap, type MapFile } from '../src/map.ts';
import { Game, type Ball } from '../src/game.ts';

await loadBox2D(await readFile(new URL('../docs/box2d.wasm', import.meta.url)));

/* A game on a map written as text. The characters are those of src/map.ts. */
export function gameOn(rows: string[], json: MapFile['json'] = {}) {
  const game = new Game(buildMap({ name: 'Test', width: rows[0].length, height: rows.length, tiles: rows.join(''), json }));
  games.push(game);
  return game;
}
const games: Game[] = [];
afterEach(() => games.splice(0).forEach((game) => game.free()));

/* an empty hall, 40 by 20, with these pieces in it */
export function hall(pieces: Record<string, string> = {}, json: MapFile['json'] = {}) {
  const rows = Array.from({ length: 20 }, (_, y) => Array.from({ length: 40 }, (_, x) => (x === 0 || y === 0 || x === 39 || y === 19 ? '#' : pieces[`${x},${y}`] ?? '.')).join(''));
  return gameOn(rows, json);
}

export function put(game: Game, team: number, x: number, y: number, vx = 0, vy = 0): Ball {
  return Object.assign(game.add('Test', team), { x, y, vx, vy });
}
export function run(game: Game, ticks: number, each?: () => void) {
  for (let i = 0; i < ticks; i++) { game.step(); each?.(); }
}
