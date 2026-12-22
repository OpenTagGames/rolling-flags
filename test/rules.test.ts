import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { hall, put, run } from './help.ts';
import { KEY } from '../src/physics.ts';
import { TIME } from '../src/numbers.ts';
import { readMap, buildMap } from '../src/map.ts';
import { Game } from '../src/game.ts';
import { Bots } from '../src/bots.ts';

const FLAGS = { '5,10': 'R', '34,10': 'B' };

test('tag: who carries a flag pops at a touch, the flag is home again, the ball is back after 3 seconds', () => {
  const game = hall(FLAGS), carrier = put(game, 1, 20, 10), other = put(game, 2, 23, 10, -6);
  carrier.flag = 1;
  assert.equal(game.isHome(1), false);
  let popped = 0;
  run(game, 60, () => { if (!carrier.alive && !popped) popped = game.tick; });
  assert.ok(popped && other.alive && game.isHome(1));
  run(game, popped + TIME.respawn - game.tick - 1);
  assert.equal(carrier.alive, false);
  run(game, 1);
  assert.equal(carrier.alive, true);
});

test('tag: nothing happens without a flag, and two carriers both pop', () => {
  const game = hall(FLAGS), a = put(game, 1, 20, 10, 6), b = put(game, 2, 22, 10);
  run(game, 60);
  assert.ok(a.alive && b.alive);
  Object.assign(a, { x: 20, y: 10, vx: 6, flag: 1 });
  Object.assign(b, { x: 22, y: 10, vx: 0, vy: 0, flag: 0 });
  run(game, 60);
  assert.ok(!a.alive && !b.alive);
});

test('capture: a flag scores at your own flag, and three win', () => {
  const game = hall(FLAGS), ball = put(game, 1, 6.5, 10.5, -5);
  for (let i = 1; i <= 3; i++) {
    Object.assign(ball, { x: 6.5, y: 10.5, vx: -5, flag: 1 });
    run(game, 20);
    assert.equal(game.score[1], i);
  }
  assert.equal(game.phase, 'over');
});

test('capture: not while your own flag is away', () => {
  const game = hall(FLAGS), ball = put(game, 1, 6.5, 10.5, -5), thief = put(game, 2, 30, 3);
  Object.assign(ball, { flag: 1 });
  Object.assign(thief, { flag: 0 });
  run(game, 30);
  assert.equal(game.score[1], 0);
});

test('neutral flag: it scores in your end zone, and goes to the ball that tags', () => {
  const game = hall({ '20,10': 'Y', '3,10': '[', '36,10': ']' }), ball = put(game, 1, 18, 10.5, 6), other = put(game, 2, 30, 10.5);
  run(game, 30);
  assert.equal(ball.flag, game.map.pieces.findIndex((p) => p.kind === 'flag'));
  Object.assign(other, { x: ball.x + 1.5, y: ball.y, vx: -6 });
  run(game, 20);
  assert.ok(!ball.alive && other.flag >= 0);
  Object.assign(other, { x: 35, y: 10.5, vx: 6, vy: 0 });
  run(game, 20);
  assert.equal(game.score[2], 1);
});

test('overtime: a draw goes on until the next capture, and each pop costs 3 seconds more', () => {
  const game = hall({ ...FLAGS, '20,15': '*' }), ball = put(game, 1, 20.5, 15.5);
  game.endsAt = 1;
  ball.x = 25;
  run(game, 1);
  assert.equal(game.phase, 'overtime');
  Object.assign(ball, { x: 20.5, y: 15.5 });
  run(game, 1);
  assert.equal(ball.backAt - game.tick, TIME.respawn + TIME.overtimeRespawn);
  run(game, TIME.respawn + TIME.overtimeRespawn);
  Object.assign(ball, { x: 6.5, y: 10.5, vx: -5, vy: 0, flag: 1 });
  run(game, 20);
  assert.equal(game.phase, 'over');
});

test('spikes, gates and buttons', () => {
  const spike = hall({ '20,10': '*' }), one = put(spike, 1, 18, 10.5, 6);
  run(spike, 40);
  assert.equal(one.alive, false);

  const json = { switches: { '10,3': { toggle: [{ pos: { x: 20, y: 10 } }] } }, fields: { '20,10': { defaultState: 'off' } } };
  const game = hall({ '10,3': 'x', '20,10': 'g' }, json), presser = put(game, 1, 10.5, 3.5), mate = put(game, 1, 20.5, 10.5), enemy = put(game, 2, 20.5, 11.4);
  game.step();
  assert.ok(presser.alive && mate.alive && !enemy.alive, 'the gate belongs to the team that presses');
  Object.assign(presser, { x: 14, y: 3.5 });
  game.step();
  assert.equal(game.gates[game.map.pieces.findIndex((p) => p.kind === 'gate')], 0);
});

test('portal: out at the other end with the same speed, and no way back before the ball has left it', () => {
  const json = { portals: { '10,10': { destination: { x: 30, y: 5 } }, '30,5': { destination: { x: 10, y: 10 } } } };
  const game = hall({ '10,10': 'p', '30,5': 'p' }, json), ball = put(game, 1, 9, 10.5, 1);
  run(game, 60);
  assert.ok(ball.x > 29 && ball.y < 7 && ball.vx > 0.5);
  run(game, 60);
  assert.ok(ball.x > 29);
});

test('power-ups: a blast saves its holder once and throws the other away', () => {
  const game = hall(FLAGS), ball = put(game, 1, 20, 10), other = put(game, 2, 21.5, 10, -4);
  Object.assign(ball, { flag: 1, powers: [0, 1e6, 0] });
  run(game, 30);
  assert.ok(ball.alive && other.vx > 5 && ball.powers[1] === 0);
  const again = hall(), holder = put(again, 1, 20, 10), near = put(again, 2, 22, 10);
  holder.powers[1] = 1e6;
  holder.keys = KEY.action;
  again.step();
  assert.ok(near.vx > 7);
});

test('power-ups: with tag, a touch pops anybody', () => {
  const game = hall(), ball = put(game, 1, 20, 10, 5), other = put(game, 2, 21.5, 10);
  ball.powers[2] = 1e6;
  run(game, 20);
  assert.ok(ball.alive && !other.alive);
});

const maps: { file: string; name: string }[] = JSON.parse(await readFile(new URL('../docs/maps/list.json', import.meta.url), 'utf8'));
const load = async (file: string) => buildMap(await readMap(await readFile(new URL(`../docs/maps/${file}.png`, import.meta.url)), await readFile(new URL(`../docs/maps/${file}.json`, import.meta.url), 'utf8')));

test('a saved state goes on exactly like the game it was taken from', async () => {
  const map = await load(maps[0].file), game = new Game(map, 7), copy = new Game(map, 1), bots = new Bots();
  for (let i = 0; i < 6; i++) game.add(`Bot ${i}`);
  for (let i = 0; i < 300; i++) { for (const b of game.balls.values()) b.keys = bots.think(game, b); game.step(); }
  copy.load(JSON.parse(JSON.stringify(game.save())));
  copy.guess = true;
  for (let i = 0; i < 12; i++) { game.step(); copy.step(); }
  for (const b of game.balls.values()) if (b.alive && copy.balls.get(b.id)!.alive) {
    const c = copy.balls.get(b.id)!;
    assert.ok(Math.hypot(b.x - c.x, b.y - c.y) < 0.1, `ball ${b.id} is ${Math.hypot(b.x - c.x, b.y - c.y)} off`);
  }
});

for (const { file, name } of maps) test(`bots play ${name} for two minutes and take flags`, async () => {
  const game = new Game(await load(file), 3), bots = new Bots();
  for (let i = 0; i < 8; i++) game.add(`Bot ${i}`);
  const count: Record<string, number> = {};
  while (game.phase !== 'over' && game.tick < 2 * 3600) {
    for (const b of game.balls.values()) b.keys = bots.think(game, b);
    game.step();
    for (const e of game.events) count[e.kind] = (count[e.kind] ?? 0) + 1;
  }
  console.log('BOTS', name, JSON.stringify(count), game.score.slice(1).join(':'), `${Math.round(game.tick / 60)} s`);
  assert.ok(count.grab > 0);
  game.free();
});
