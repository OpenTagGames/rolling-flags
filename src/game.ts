/* The rules. One Game is one round on one map. The server runs it, a browser runs it alone for a game against bots, and
   an online player's browser runs it a little ahead of the server (see session.ts). */
import { World, type Body } from './box2d.ts';
import { TICKS, RADIUS, BLAST, TOUCH, TIME, CAPTURES_TO_WIN } from './numbers.ts';
import { KEY, push, boost, blast, pull, onTeamTile } from './physics.ts';
import { isClear, type GameMap, type Piece } from './map.ts';

export const POWERS = ['quick', 'blast', 'tag'] as const;
const QUICK = 0, ROLLING = 1, TAG = 2;

export interface Ball extends Body {
  id: number;
  team: number;
  name: string;
  keys: number;
  alive: boolean;
  backAt: number; // the tick of the respawn
  flag: number; // the flag piece it carries, -1: none
  shield: number; // nobody can tag it before this tick
  powers: number[]; // the tick each power-up ends, in the order of POWERS
  portal: number; // the tick from which it may enter a portal
  pops: number; // in overtime
}
export interface Event { kind: 'pop' | 'boost' | 'bomb' | 'portal' | 'power' | 'grab' | 'capture' | 'overtime' | 'over'; x: number; y: number; ball: number; team: number }
export type Phase = 'play' | 'overtime' | 'over';
/* everything that changes, as plain numbers, small enough to send many times a second */
export interface State { tick: number; endsAt: number; phase: Phase; score: number[]; seed: number; rests: number[]; gates: number[]; offers: number[]; balls: (number | string)[][] }

const PLAYER_LIMIT = 32;
const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

export class Game {
  map: GameMap;
  tick = 0;
  phase: Phase = 'play';
  endsAt: number = TIME.game;
  score = [0, 0, 0]; // by team, the first place is not used
  balls = new Map<number, Ball>();
  readyAt: number[]; // for each piece, the tick at which it is there again
  gates: number[]; // for each piece, the state of a gate
  offers: number[]; // for each piece, the kind of a power-up that lies there
  events: Event[] = []; // what happened in the last tick, for sounds and messages
  guess = false; // an online player's own copy: it moves balls, but leaves pops, flags and points to the server
  private world: World;
  private seed: number;

  constructor(map: GameMap, seed = 1) {
    this.map = map;
    this.seed = seed;
    this.world = new World(map.walls);
    this.readyAt = map.pieces.map(() => 0);
    this.gates = map.pieces.map((p) => p.gate);
    this.offers = map.pieces.map((p) => (p.kind === 'power' ? this.randomPower() : 0));
  }
  free() {
    this.world.free();
  }

  /* chance: always the same for the same seed, so a test can play a game twice */
  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 2 ** 32;
  }

  private randomPower = () => Math.floor(this.random() * POWERS.length);

  // Players

  add(name: string, team = this.smallerTeam()): Ball {
    let id = 0;
    while (this.balls.has(id)) id++;
    if (id >= PLAYER_LIMIT) throw new Error('The game is full.');
    const ball: Ball = { id, team, name, keys: 0, alive: false, backAt: 0, flag: -1, shield: 0, powers: [0, 0, 0], portal: 0, pops: 0, x: 0, y: 0, vx: 0, vy: 0, angle: 0, spin: 0 };
    this.balls.set(id, ball);
    this.respawn(ball);
    return ball;
  }
  remove(id: number) {
    const ball = this.balls.get(id);
    if (ball?.alive) this.world.remove(id);
    this.balls.delete(id);
  }
  smallerTeam() {
    const count = (team: number) => [...this.balls.values()].filter((b) => b.team === team).length;
    return count(1) <= count(2) ? 1 : 2;
  }

  private respawn(ball: Ball) {
    const spawns = this.map.spawns[ball.team], total = spawns.reduce((sum, s) => sum + s.weight, 0);
    let pick = this.random() * total, x = spawns[0].x, y = spawns[0].y;
    const spawn = spawns.find((s) => (pick -= s.weight) < 0) ?? spawns[0];
    for (let tries = 0; tries < 200; tries++) {
      const angle = this.random() * 2 * Math.PI, far = Math.sqrt(this.random()) * (spawn.radius + tries / 50);
      x = spawn.x + Math.cos(angle) * far;
      y = spawn.y + Math.sin(angle) * far;
      const taken = [...this.balls.values()].some((o) => o !== ball && o.alive && near(o, { x, y }) < 2 * RADIUS);
      if (!taken && isClear(this.map, x, y)) break;
    }
    Object.assign(ball, { x, y, vx: 0, vy: 0, angle: 0, spin: 0, alive: true, flag: -1, shield: 0, powers: [0, 0, 0], portal: 0 });
    this.world.add(ball.id, ball);
  }

  // One tick

  step() {
    this.tick++;
    this.events = [];
    if (this.phase === 'over') return;
    const wells = this.map.pieces.filter((p) => p.kind === 'well');
    for (const ball of this.balls.values()) {
      if (!ball.alive) {
        if (!this.guess && this.tick >= ball.backAt) this.respawn(ball);
        continue;
      }
      if (ball.keys & KEY.action && this.has(ball, ROLLING)) this.rollingBlast(ball);
      push(ball, ball.keys, this.has(ball, QUICK), onTeamTile(this.map, ball.x, ball.y, ball.team, ball.flag >= 0));
      for (const well of wells) pull(ball, well.x, well.y);
    }
    const alive = () => [...this.balls.values()].filter((b) => b.alive);
    for (const ball of alive()) this.world.write(ball.id, ball);
    this.world.step(1 / TICKS);
    for (const ball of alive()) this.world.read(ball.id, ball);

    const pressed = new Map<number, Set<number>>(); // gate: the teams that press a button for it
    for (const ball of alive()) this.touchPieces(ball, pressed);
    this.setGates(pressed);
    if (this.guess) return;
    for (const a of alive()) for (const b of alive()) if (a.alive && a.id < b.id && a.team !== b.team && this.world.touched(a.id, b.id)) this.meet(a, b);
    this.checkEnd();
  }

  private has = (ball: Ball, power: number) => ball.powers[power] > this.tick;
  private say(kind: Event['kind'], at: { x: number; y: number }, ball = -1, team = 0) {
    this.events.push({ kind, x: at.x, y: at.y, ball, team });
  }

  // Pieces of the map

  private touchPieces(ball: Ball, pressed: Map<number, Set<number>>) {
    const { map } = this, tx = Math.floor(ball.x), ty = Math.floor(ball.y);
    for (let y = ty - 1; y <= ty + 1; y++) for (let x = tx - 1; x <= tx + 1; x++) {
      const i = x >= 0 && x < map.width ? (map.pieceAt[y * map.width + x] ?? -1) : -1;
      if (i >= 0 && ball.alive) this.touchPiece(ball, map.pieces[i], i, pressed);
    }
  }

  private touchPiece(ball: Ball, p: Piece, i: number, pressed: Map<number, Set<number>>) {
    const far = near(ball, p), ready = this.readyAt[i] <= this.tick, allowed = p.team === 0 || p.team === ball.team;
    switch (p.kind) {
      case 'boost':
        if (!ready || !allowed || far > TOUCH.boost || !boost(ball)) return;
        this.readyAt[i] = this.tick + TIME.boost;
        return this.say('boost', p, ball.id);
      case 'bomb':
        if (ready && far <= TOUCH.bomb) this.bomb(i);
        return;
      case 'portal': {
        const exit = this.map.pieces[p.to];
        if (!exit || !ready || !allowed || far > TOUCH.portal) return;
        /* a ball that just came out must first leave the exit */
        if (this.tick < ball.portal) { ball.portal = this.tick + TIME.portalRest; return; }
        Object.assign(ball, { x: exit.x, y: exit.y, portal: this.tick + TIME.portalRest });
        this.readyAt[i] = this.readyAt[p.to] = this.tick + p.rest;
        this.blastAll(exit.x, exit.y, BLAST.portal, ball);
        return this.say('portal', exit, ball.id);
      }
      case 'button':
        if (far > TOUCH.button) return;
        for (const target of p.works) {
          if (this.map.pieces[target].kind === 'bomb') { if (this.readyAt[target] <= this.tick) this.bomb(target); }
          else pressed.set(target, (pressed.get(target) ?? new Set()).add(ball.team));
        }
        return;
      case 'spike':
      case 'well':
        if (far <= TOUCH[p.kind]) this.pop(ball);
        return;
      case 'power':
        if (this.guess || !ready || far > TOUCH.power) return;
        ball.powers[this.offers[i]] = this.tick + TIME.powerLasts;
        this.offers[i] = this.randomPower();
        this.readyAt[i] = this.tick + TIME.power;
        return this.say('power', p, ball.id);
      case 'flag':
        if (!this.guess && far <= TOUCH.flag) this.touchFlag(ball, p, i);
        return;
      case 'end':
        if (!this.guess && ball.flag >= 0 && p.team === ball.team && Math.abs(ball.x - p.x) < 0.5 && Math.abs(ball.y - p.y) < 0.5) this.capture(ball);
        return;
    }
  }

  private setGates(pressed: Map<number, Set<number>>) {
    this.map.pieces.forEach((p, i) => {
      if (p.kind !== 'gate') return;
      /* a pressed gate belongs to the team that presses. When both press, it is as it was. */
      const teams = pressed.get(i);
      const gate = (this.gates[i] = teams?.size === 1 ? [...teams][0] : p.gate);
      if (!gate) return;
      for (const ball of this.balls.values()) {
        const dx = Math.max(Math.abs(ball.x - p.x) - 0.485, 0), dy = Math.max(Math.abs(ball.y - p.y) - 0.485, 0);
        if (ball.alive && gate !== ball.team && Math.hypot(dx, dy) < RADIUS) this.pop(ball);
      }
    });
  }

  private blastAll(x: number, y: number, force: { strength: number; reach: number }, but?: Ball) {
    for (const ball of this.balls.values()) if (ball.alive && ball !== but) blast(ball, x, y, force);
  }
  private bomb(i: number) {
    const p = this.map.pieces[i];
    this.readyAt[i] = this.tick + TIME.bomb;
    this.blastAll(p.x, p.y, BLAST.bomb);
    this.say('bomb', p);
  }
  private rollingBlast(ball: Ball) {
    ball.powers[ROLLING] = 0;
    this.blastAll(ball.x, ball.y, BLAST.rolling, ball);
    this.say('bomb', ball, ball.id);
  }

  // Flags

  isHome = (flag: number) => ![...this.balls.values()].some((b) => b.alive && b.flag === flag);

  private touchFlag(ball: Ball, p: Piece, i: number) {
    if (!this.isHome(i)) return;
    if (p.team === ball.team) {
      if (ball.flag >= 0) this.capture(ball);
    } else if (ball.flag < 0) this.grab(ball, i);
  }
  private grab(ball: Ball, flag: number) {
    ball.flag = flag;
    ball.shield = this.tick + TIME.shield;
    this.say('grab', ball, ball.id, ball.team);
  }
  private capture(ball: Ball) {
    ball.flag = -1;
    this.score[ball.team]++;
    this.say('capture', ball, ball.id, ball.team);
  }

  // Tagging

  /* Two balls of different teams touch. Who carries a flag pops, and so does everyone who touches a ball with the tag
     power-up. The blast power-up saves its holder once. */
  private meet(a: Ball, b: Ball) {
    const hits = (v: Ball, by: Ball) => (v.flag >= 0 || this.has(by, TAG)) && v.shield <= this.tick;
    const popA = hits(a, b), popB = hits(b, a);
    if (popA) this.tag(a, b, popB);
    if (popB) this.tag(b, a, popA);
  }
  private tag(ball: Ball, by: Ball, both: boolean) {
    if (this.has(ball, ROLLING)) return this.rollingBlast(ball);
    const flag = ball.flag;
    this.pop(ball);
    /* a neutral flag goes to the ball that tagged */
    if (flag >= 0 && this.map.pieces[flag].team === 0 && !both && by.alive && by.flag < 0) this.grab(by, flag);
  }

  private pop(ball: Ball) {
    if (this.guess || !ball.alive) return;
    if (this.phase === 'overtime') ball.pops++;
    Object.assign(ball, { alive: false, flag: -1, powers: [0, 0, 0], backAt: this.tick + TIME.respawn + ball.pops * TIME.overtimeRespawn });
    this.world.remove(ball.id);
    this.blastAll(ball.x, ball.y, BLAST.pop);
    this.say('pop', ball, ball.id, ball.team);
  }

  // The clock

  private checkEnd() {
    const [, one, two] = this.score;
    if (this.phase === 'play' && this.tick >= this.endsAt && one === two) {
      this.phase = 'overtime';
      this.say('overtime', { x: 0, y: 0 });
    } else if (Math.max(one, two) >= CAPTURES_TO_WIN || (one !== two && (this.phase === 'overtime' || this.tick >= this.endsAt))) {
      this.phase = 'over';
      this.endsAt = this.tick + TIME.over;
      this.say('over', { x: 0, y: 0 }, -1, one > two ? 1 : 2);
    }
    /* in overtime a ball with a flag is quick, so that somebody scores */
    if (this.phase === 'overtime') for (const b of this.balls.values()) if (b.flag >= 0) b.powers[QUICK] = Math.max(b.powers[QUICK], this.tick + 2);
  }

  // The whole state, for the net

  save(): State {
    const round = (n: number) => Math.round(n * 1e4) / 1e4;
    return {
      tick: this.tick, endsAt: this.endsAt, phase: this.phase, score: this.score, seed: this.seed, offers: this.offers,
      rests: this.readyAt.flatMap((at, i) => (at > this.tick ? [i, at] : [])),
      gates: this.gates.flatMap((gate, i) => (gate !== this.map.pieces[i].gate ? [i, gate] : [])),
      balls: [...this.balls.values()].map((b) => [
        b.id, b.team, b.name, b.keys, b.alive ? 1 : 0, b.backAt, b.flag, b.shield, ...b.powers, b.portal, b.pops,
        round(b.x), round(b.y), round(b.vx), round(b.vy), round(b.angle), round(b.spin),
      ]),
    };
  }
  load(s: State) {
    Object.assign(this, { tick: s.tick, endsAt: s.endsAt, phase: s.phase, score: s.score, seed: s.seed, offers: s.offers });
    this.readyAt.fill(0);
    this.gates = this.map.pieces.map((p) => p.gate);
    for (let k = 0; k < s.rests.length; k += 2) this.readyAt[s.rests[k]] = s.rests[k + 1];
    for (let k = 0; k < s.gates.length; k += 2) this.gates[s.gates[k]] = s.gates[k + 1];
    const here = new Set(s.balls.map((row) => row[0]));
    for (const id of [...this.balls.keys()]) if (!here.has(id)) this.remove(id);
    for (const row of s.balls) {
      const [id, team, name, keys, alive, backAt, flag, shield, p0, p1, p2, portal, pops, x, y, vx, vy, angle, spin] = row as [number, number, string, ...number[]];
      const was = this.balls.get(id)?.alive ?? false;
      const ball: Ball = { id, team, name, keys, alive: alive === 1, backAt, flag, shield, powers: [p0, p1, p2], portal, pops, x, y, vx, vy, angle, spin };
      this.balls.set(id, Object.assign(this.balls.get(id) ?? ball, ball));
      if (ball.alive && !was) this.world.add(id, ball);
      if (!ball.alive && was) this.world.remove(id);
    }
  }
}
