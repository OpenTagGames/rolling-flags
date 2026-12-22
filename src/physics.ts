/* What moves a ball besides rolling and bouncing, which Box2D does: keys, boosts, blasts and gravity wells. */
import { TICKS, MOVE, BOOST, WELL } from './numbers.ts';
import type { Body } from './box2d.ts';
import type { GameMap } from './map.ts';

export const KEY = { up: 1, down: 2, left: 4, right: 8, action: 16 };

/* A tile of your team makes you faster, but not while you carry a flag. */
export function onTeamTile(map: GameMap, x: number, y: number, team: number, carries: boolean) {
  const piece = map.pieces[map.pieceAt[Math.floor(y) * map.width + Math.floor(x)]];
  return !carries && piece?.kind === 'tile' && (piece.team === 0 || piece.team === team);
}

/* The held keys push on each axis by itself, so a ball is faster on a diagonal. Above the top speed a key does nothing,
   but it does not brake either: a boost carries on. */
export function push(b: Body, keys: number, quick: boolean, tile: boolean) {
  const top = tile ? MOVE.tileTop : MOVE.top;
  const by = (tile ? (quick ? MOVE.quickTilePush : MOVE.tilePush) : quick ? MOVE.quickPush : MOVE.push) / TICKS;
  if (keys & KEY.right && b.vx < top) b.vx += by;
  if (keys & KEY.left && b.vx > -top) b.vx -= by;
  if (keys & KEY.down && b.vy < top) b.vy += by;
  if (keys & KEY.up && b.vy > -top) b.vy -= by;
}

/* A boost keeps the direction and sets the speed. Gives false for a ball that stands still. */
export function boost(b: Body) {
  const faster = Math.max(Math.abs(b.vx), Math.abs(b.vy));
  if (faster < 0.01) return false;
  b.vx *= BOOST / faster;
  b.vy *= BOOST / faster;
  return true;
}

export function blast(b: Body, x: number, y: number, { strength, reach }: { strength: number; reach: number }) {
  const dx = b.x - x, dy = b.y - y, far = Math.hypot(dx, dy);
  if (far >= reach || far < 1e-4) return;
  const by = strength * (1 - far / reach);
  b.vx += (dx / far) * by;
  b.vy += (dy / far) * by;
}

export function pull(b: Body, x: number, y: number) {
  const dx = x - b.x, dy = y - b.y, far = Math.hypot(dx, dy);
  if (far >= WELL.reach || far < 1e-4) return;
  const by = WELL.strength / far ** 2 / TICKS;
  b.vx += (dx / far) * by;
  b.vy += (dy / far) * by;
}
