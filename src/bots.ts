/* Simple bots. Each one picks a place to go to, finds the way over the tiles, and presses the keys that lead there. */
import { KEY } from './physics.ts';
import { isWall } from './outline.ts';
import type { Ball, Game } from './game.ts';

const THINK_EVERY = 6; // ticks, about as fast as a person reacts
const STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.42], [1, -1, 1.42], [-1, 1, 1.42], [-1, -1, 1.42]];

interface Place { x: number; y: number }
const far = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y);

/* What a tile costs a ball of this team: 0 is closed. */
function costs(game: Game, team: number) {
  const { width, height, tiles, pieces, pieceAt } = game.map;
  const cost = new Float32Array(width * height), wells = pieces.filter((p) => p.kind === 'well');
  const closed = (i: number) => {
    const piece = pieces[pieceAt[i]], gate = game.gates[pieceAt[i]];
    return tiles[i] === ' ' || isWall(tiles[i]) || piece?.kind === 'spike' || piece?.kind === 'well' || (piece?.kind === 'gate' && gate !== 0 && gate !== team);
  };
  for (let i = 0; i < cost.length; i++) {
    if (closed(i)) continue;
    const kind = pieces[pieceAt[i]]?.kind;
    cost[i] = kind === 'bomb' || kind === 'portal' ? 6 : kind === 'gate' ? 3 : 1;
    const x = i % width, y = Math.floor(i / width);
    if (wells.some((w) => far(w, { x: x + 0.5, y: y + 0.5 }) < 3)) cost[i] += 5;
    /* keep off the edges of things that pop, a ball is nearly as wide as a tile */
    for (const [dx, dy] of STEPS) {
      const n = i + dy * width + dx;
      if (x + dx < 0 || x + dx >= width || n < 0 || n >= cost.length) continue;
      const beside = pieces[pieceAt[n]]?.kind;
      if (beside === 'spike') cost[i] += 5;
      else if (beside === 'gate' && closed(n)) cost[i] += 5;
    }
  }
  return cost;
}

/* For every tile, how far it is to the goal. Spreads out from the goal like water, cheapest tiles first, and back
   through the portals. */
function distances(game: Game, team: number, cost: Float32Array, goal: number) {
  const { width, pieces } = game.map, tile = (p: Place) => Math.floor(p.y) * width + Math.floor(p.x);
  const portals = pieces.filter((p) => p.to >= 0 && (p.team === 0 || p.team === team)).map((p) => ({ from: tile(p), to: tile(pieces[p.to]) }));
  const dist = new Float64Array(cost.length).fill(Infinity), rings: number[][] = [[goal]];
  dist[goal] = 0;
  const reach = (n: number, d: number) => {
    if (d >= dist[n] - 1e-4) return;
    dist[n] = d;
    (rings[Math.floor(d)] ??= []).push(n);
  };
  for (let ring = 0; ring < rings.length; ring++) for (const i of rings[ring] ?? []) {
    if (Math.floor(dist[i]) !== ring) continue;
    const x = i % width;
    for (const [dx, dy, length] of STEPS) {
      const n = i + dy * width + dx;
      if (x + dx < 0 || x + dx >= width || !cost[n]) continue;
      if (dx && dy && (!cost[i + dx] || !cost[i + dy * width])) continue; // no cutting of corners
      reach(n, dist[i] + length * cost[n]);
    }
    for (const p of portals) if (p.to === i) reach(p.from, dist[i] + cost[p.from]);
  }
  return Float32Array.from(dist);
}

function goalOf(game: Game, me: Ball): Place {
  const { pieces } = game.map, balls = [...game.balls.values()].filter((b) => b.alive);
  const flags = pieces.map((p, i) => ({ ...p, i })).filter((p) => p.kind === 'flag');
  const home = flags.find((f) => f.team === me.team);
  const nearest = <T extends Place>(list: T[]) => list.reduce<T | undefined>((best, p) => (!best || far(me, p) < far(me, best) ? p : best), undefined);
  const enemyCarrier = nearest(balls.filter((b) => b.team !== me.team && b.flag >= 0));
  /* half a second ahead of the one we chase */
  const ahead = enemyCarrier && { x: enemyCarrier.x + enemyCarrier.vx * 0.5, y: enemyCarrier.y + enemyCarrier.vy * 0.5 };

  if (me.flag >= 0) {
    const end = nearest(pieces.filter((p) => p.kind === 'end' && p.team === me.team));
    if (end) return end;
    if (home && (game.isHome(home.i) || far(me, home) > 5)) return home;
    /* our own flag is gone: stay near home, away from whoever comes */
    const danger = nearest(balls.filter((b) => b.team !== me.team));
    return danger && far(me, danger) < 7 ? { x: 2 * me.x - danger.x, y: 2 * me.y - danger.y } : home ?? me;
  }
  /* every second bot of a team defends */
  const mates = [...game.balls.values()].filter((b) => b.team === me.team), defends = mates.indexOf(me) % 2 === 1;
  if (ahead && (defends || far(me, enemyCarrier!) < 10)) return ahead;
  const power = nearest(pieces.filter((p, i) => p.kind === 'power' && game.readyAt[i] <= game.tick && far(me, p) < 6));
  if (power) return power;
  if (defends && home) {
    /* between the flag and whoever is nearest to it, but not on the flag: there nobody could ever take it */
    const threat = balls.filter((b) => b.team !== me.team).sort((a, b) => far(a, home) - far(b, home))[0] ?? { x: game.map.width / 2, y: game.map.height / 2 };
    const gap = far(threat, home) || 1, off = Math.max(2.5, Math.min(5, gap / 2));
    return { x: home.x + ((threat.x - home.x) / gap) * off, y: home.y + ((threat.y - home.y) / gap) * off };
  }
  const open = nearest(flags.filter((f) => f.team !== me.team && game.isHome(f.i)));
  const friend = nearest(balls.filter((b) => b.team === me.team && b.flag >= 0));
  return open ?? ahead ?? friend ?? home ?? me;
}

export class Bots {
  private keys = new Map<number, number>();
  /* Costs change only with the gates, and distances only with the goal, so both are kept for a while. */
  private known = new Map<string, Float32Array>();

  private keep(key: string, make: () => Float32Array) {
    let value = this.known.get(key);
    if (!value) {
      if (this.known.size >= 30) this.known.clear();
      this.known.set(key, (value = make()));
    }
    return value;
  }

  /* the keys of one bot for this tick */
  think(game: Game, me: Ball) {
    if ((game.tick + me.id) % THINK_EVERY === 0) this.keys.set(me.id, me.alive ? this.steer(game, me) : 0);
    return this.keys.get(me.id) ?? 0;
  }

  private steer(game: Game, me: Ball) {
    const { width, height } = game.map, now = `${me.team}:${game.gates.join('')}`, cost = this.keep(now, () => costs(game, me.team));
    const tile = (p: Place) => Math.floor(p.y) * width + Math.floor(p.x);
    const goal = goalOf(game, me), here = tile(me);
    let target = goal.x > 0 && goal.x < width && goal.y > 0 && goal.y < height ? tile(goal) : here;
    if (!cost[target]) target = [...cost.keys()].filter((i) => cost[i]).reduce((a, b) => (far(goal, mid(a)) < far(goal, mid(b)) ? a : b), here);
    function mid(i: number): Place { return { x: (i % width) + 0.5, y: Math.floor(i / width) + 0.5 }; }

    /* follow the way for as long as we can see it, and aim at the last tile we see */
    const dist = this.keep(`${now}:${target}`, () => distances(game, me.team, cost, target));
    let at = here, aim: Place = goal;
    for (let n = 0; n < 8 && at !== target; n++) {
      const next = STEPS.map(([dx, dy]) => at + dy * width + dx).reduce((a, b) => (dist[b] < dist[a] ? b : a), at);
      if (next === at || (n > 0 && !this.sees(cost, width, me, mid(next)))) break;
      aim = mid((at = next));
    }
    if (at === target && this.sees(cost, width, me, goal)) aim = goal;

    /* an opponent stands in the way: try to get past, now on one side, now on the other */
    const ahead = { x: aim.x - me.x, y: aim.y - me.y };
    const blocker = [...game.balls.values()].find((b) => b.alive && b.team !== me.team && b.flag < 0 && far(b, me) < 2.5 && far(b, goal) > 0.6 && (b.x - me.x) * ahead.x + (b.y - me.y) * ahead.y > 0);
    if (blocker) {
      const side = (me.id + Math.floor(game.tick / 80)) % 2 ? 1 : -1, past = { x: blocker.x - (blocker.y - me.y) * side, y: blocker.y + (blocker.x - me.x) * side };
      if (this.sees(cost, width, me, past)) aim = past;
    }

    /* the speed we want, and a key for each axis on which we are off it */
    const gap = far(me, aim) || 1, want = 6.5 * Math.min(1, gap / 1.5);
    const wx = ((aim.x - me.x) / gap) * want - me.vx, wy = ((aim.y - me.y) / gap) * want - me.vy;
    let keys = (wx > 0.5 ? KEY.right : wx < -0.5 ? KEY.left : 0) | (wy > 0.5 ? KEY.down : wy < -0.5 ? KEY.up : 0);
    /* about to roll into something that pops: brake */
    for (const seconds of [0.15, 0.3, 0.45]) {
      const soon = { x: me.x + me.vx * seconds, y: me.y + me.vy * seconds }, piece = game.map.pieces[game.map.pieceAt[tile(soon)]];
      if (piece?.kind === 'spike' || piece?.kind === 'well' || (piece?.kind === 'gate' && !cost[tile(soon)])) {
        keys = (me.vx > 0 ? KEY.left : KEY.right) | (me.vy > 0 ? KEY.up : KEY.down);
        break;
      }
    }
    return keys;
  }

  /* is the straight way free? */
  private sees(cost: Float32Array, width: number, from: Place, to: Place) {
    const n = Math.ceil(far(from, to) * 3), sx = ((to.y - from.y) / (far(from, to) || 1)) * 0.4, sy = ((to.x - from.x) / (far(from, to) || 1)) * -0.4;
    for (let k = 1; k <= n; k++) for (const side of [-1, 1]) {
      const x = from.x + ((to.x - from.x) * k) / n + sx * side, y = from.y + ((to.y - from.y) * k) / n + sy * side;
      const c = cost[Math.floor(y) * width + Math.floor(x)];
      if (!c || c > 5) return false;
    }
    return true;
  }
}
export const BOT_NAMES = ['Ash', 'Birch', 'Cedar', 'Elm', 'Fern', 'Hazel', 'Ivy', 'Juniper', 'Laurel', 'Maple', 'Olive', 'Willow'];
