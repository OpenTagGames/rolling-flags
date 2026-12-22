/* Reads a map: a PNG with one pixel for each tile, and a JSON file with buttons, gates, portals and starting places.
   In the files the two teams are red and blue. Here they are 1 and 2. */
import { readPng } from './png.ts';
import { outline, isWall, type Loop } from './outline.ts';

/* What travels over the net: the tiles as text and the JSON as it was. */
export interface MapFile { name: string; width: number; height: number; tiles: string; json: MapJson }

interface Spot { x: number; y: number }
interface MapJson {
  info?: { name?: string; author?: string };
  switches?: Record<string, { toggle?: { pos?: Spot }[] }>;
  fields?: Record<string, { defaultState?: string }>;
  portals?: Record<string, { destination?: Spot; cooldown?: number }>;
  spawnPoints?: Record<string, (Spot & { radius?: number; weight?: number })[]>;
}

export type Kind = 'flag' | 'boost' | 'bomb' | 'spike' | 'portal' | 'power' | 'well' | 'button' | 'gate' | 'end' | 'tile';
export type Gate = 0 | 1 | 2 | 3; // the team that may pass, 0: open for all, 3: closed for all
export interface Piece {
  kind: Kind;
  team: number; // 0: for everyone
  x: number; y: number; // the middle
  to: number; // a portal's exit, -1: none
  rest: number; // a portal's rest after a trip, in ticks
  works: number[]; // the gates and bombs of a button
  gate: Gate; // a gate as it is when nobody presses a button
}
export interface Spawn { x: number; y: number; radius: number; weight: number }
export interface GameMap extends MapFile { walls: Loop[]; pieces: Piece[]; pieceAt: Int16Array; spawns: Spawn[][] }

/* color in the picture: the character used here */
const COLORS: Record<string, string> = {
  '212,212,212': '.', '255,255,255': '.', '0,0,0': ' ', '120,120,120': '#',
  '64,128,80': '7', '64,80,128': '9', '128,64,112': '3', '128,112,64': '1',
  '255,0,0': 'R', '0,0,255': 'B', '128,128,0': 'Y', '255,128,128': 'R', '128,128,255': 'B', '101,101,0': 'Y',
  '185,0,0': '[', '25,0,148': ']', '155,0,0': 'r', '0,0,155': 'b',
  '255,255,0': 'o', '255,115,115': 'm', '115,115,255': 'n',
  '202,192,0': 'p', '204,51,0': 'u', '0,102,204': 'v',
  '0,255,0': '%', '55,55,55': '*', '255,128,0': '@', '32,32,32': 'G', '185,122,87': 'x', '0,117,0': 'g',
  '220,186,186': '(', '187,184,221': ')', '220,220,186': '=',
};
const PIECES: Record<string, [Kind, number]> = {
  R: ['flag', 1], B: ['flag', 2], Y: ['flag', 0], '[': ['end', 1], ']': ['end', 2],
  o: ['boost', 0], m: ['boost', 1], n: ['boost', 2], p: ['portal', 0], u: ['portal', 1], v: ['portal', 2],
  '%': ['power', 0], '*': ['spike', 0], '@': ['bomb', 0], G: ['well', 0], x: ['button', 0], g: ['gate', 0],
  '(': ['tile', 1], ')': ['tile', 2], '=': ['tile', 0],
};
const COLOR_LIST = Object.keys(COLORS).map((key) => ({ key, rgb: key.split(',').map(Number) }));

/* Some drawing programs change a color by a shade: a color a few steps off still counts. Any other is a wall. */
function tileOf(r: number, g: number, b: number, a: number) {
  if (a < 128) return ' ';
  let best = '#', least = 25;
  for (const { key, rgb } of COLOR_LIST) {
    const off = Math.abs(r - rgb[0]) + Math.abs(g - rgb[1]) + Math.abs(b - rgb[2]);
    if (off < least) [best, least] = [COLORS[key], off];
  }
  return best;
}

export async function readMap(png: Uint8Array, jsonText = '{}', name = 'Unnamed map'): Promise<MapFile> {
  const { width, height, rgba } = await readPng(png);
  let tiles = '';
  for (let i = 0; i < rgba.length; i += 4) tiles += tileOf(rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]);
  const json: unknown = JSON.parse(jsonText);
  if (typeof json !== 'object' || json === null || Array.isArray(json)) throw new Error('The JSON file does not hold a map.');
  return { name: String((json as MapJson).info?.name || name).slice(0, 60), width, height, tiles, json };
}

export function buildMap(file: MapFile): GameMap {
  const { width, height, tiles, json } = file;
  const tileAt = (x: number, y: number) => tiles[y * width + x];
  const pieces: Piece[] = [], pieceAt = new Int16Array(width * height).fill(-1);
  const spawns: Spawn[][] = [[], [], []];
  const indexOf = (spot?: Spot) => (spot && spot.x >= 0 && spot.x < width ? (pieceAt[spot.y * width + spot.x] ?? -1) : -1);

  for (let i = 0; i < tiles.length; i++) {
    const x = (i % width) + 0.5, y = Math.floor(i / width) + 0.5, piece = PIECES[tiles[i]];
    if (tiles[i] === 'r' || tiles[i] === 'b') spawns[tiles[i] === 'r' ? 1 : 2].push({ x, y, radius: 1, weight: 1 });
    if (!piece) continue;
    pieceAt[i] = pieces.length;
    pieces.push({ kind: piece[0], team: piece[1], x, y, to: -1, rest: 0, works: [], gate: 0 });
  }
  for (const p of pieces) {
    const key = `${p.x - 0.5},${p.y - 0.5}`;
    if (p.kind === 'gate') p.gate = ({ on: 3, red: 1, blue: 2 } as Record<string, Gate>)[json.fields?.[key]?.defaultState ?? ''] ?? 0;
    if (p.kind === 'button') p.works = (json.switches?.[key]?.toggle ?? []).map((t) => indexOf(t.pos)).filter((i) => i >= 0);
    if (p.kind === 'portal') {
      const portal = json.portals?.[key], to = indexOf(portal?.destination);
      if (pieces[to]?.kind === 'portal' && pieces[to] !== p) p.to = to;
      p.rest = Math.round(((portal?.cooldown ?? 0) / 1000) * 60);
    }
  }
  /* starting places: from the JSON, else the tiles, else around the team's flag or end zone */
  for (const team of [1, 2]) {
    const given = json.spawnPoints?.[team === 1 ? 'red' : 'blue'] ?? [];
    if (given.length) spawns[team] = given.map((s) => ({ x: s.x + 0.5, y: s.y + 0.5, radius: s.radius ?? 1, weight: s.weight ?? 1 }));
    const home = pieces.find((p) => p.team === team && (p.kind === 'flag' || p.kind === 'end')) ?? { x: width / 2, y: height / 2 };
    if (!spawns[team].length) spawns[team] = [{ x: home.x, y: home.y, radius: 4, weight: 1 }];
  }
  return { ...file, walls: outline(width, height, tileAt), pieces, pieceAt, spawns };
}

/* Is the ground around this point free: no wall, no empty space, and nothing that would pop a ball? */
export function isClear(map: GameMap, x: number, y: number, room = 1) {
  for (const dx of [-room / 2, 0, room / 2]) for (const dy of [-room / 2, 0, room / 2]) {
    const tx = Math.floor(x + dx), ty = Math.floor(y + dy), tile = map.tiles[ty * map.width + tx];
    if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height || tile === ' ' || isWall(tile) || '*gG@'.includes(tile)) return false;
  }
  return true;
}
