/* The numbers of the physics, each measured in the running game. Speeds are in tiles a second. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { hall, gameOn, put, run } from './help.ts';
import { KEY } from '../src/physics.ts';

const close = (is: number, should: number, by: number, what = '') => assert.ok(Math.abs(is - should) <= by, `${what} is ${is.toFixed(3)}, should be ${should} within ${by}`);

test('roll: a held key reaches 2.95 after one second and 6.25 after 3.6 seconds', () => {
  const game = hall(), ball = put(game, 1, 3, 10);
  ball.keys = KEY.right;
  run(game, 60);
  close(ball.vx, 7.5 * (1 - Math.exp(-0.5)), 0.05, 'speed after 1 s');
  run(game, 156);
  close(ball.vx, 6.25, 0.07, 'top speed');
});

test('roll: each axis has its own top speed, so a diagonal is faster', () => {
  const game = hall(), ball = put(game, 1, 2, 2, 6.2, 6.2);
  ball.keys = KEY.right | KEY.down;
  run(game, 30);
  close(Math.hypot(ball.vx, ball.vy), 6.25 * Math.SQRT2, 0.1);
});

test('roll: without a key a ball loses 39 of 100 of its speed in a second', () => {
  const game = hall(), ball = put(game, 1, 3, 10, 6);
  run(game, 60);
  close(ball.vx / 6, Math.exp(-0.5), 0.005);
});

test('team tiles: twice the top speed, but not with a flag', () => {
  const tiles = Object.fromEntries(Array.from({ length: 38 }, (_, i) => [`${i + 1},10`, '(']));
  for (const [team, flag, most] of [[1, -1, 12.5], [2, -1, 6.25], [1, 0, 6.25]]) {
    const game = hall({ ...tiles, '20,3': 'B' }), ball = put(game, team, 2, 10.5);
    ball.flag = flag;
    ball.keys = KEY.right;
    let top = 0;
    run(game, 230, () => (top = Math.max(top, ball.vx)));
    assert.ok(top <= most + 0.1 && (most === 6.25 ? top > 6 : top > 9), `team ${team}, flag ${flag}: ${top}`);
  }
});

test('boost: the faster axis leaves at 18.75, whatever the speed before, and the pad rests for 10 seconds', () => {
  for (const [vx, vy] of [[2, 0], [6, 0], [4, 4], [5, -2]]) {
    const game = hall({ '10,10': 'o' }), ball = put(game, 1, 10.5 - vx * 0.2, 10.5 - vy * 0.2, vx, vy);
    let most = 0;
    run(game, 30, () => (most = Math.max(most, Math.abs(ball.vx))));
    close(most, 18.75, 0.01, `from ${vx},${vy}`);
    close(ball.vy / ball.vx, vy / vx, 0.01, 'direction');
    assert.ok(game.readyAt.some((at) => at > 600 && at < 631));
  }
});

test('bounce: a wall gives back a fifth of the speed, and very slow hits nothing', () => {
  for (const [vx, back] of [[6, 0.2], [18, 0.2], [0.4, 0]]) {
    const game = hall(), ball = put(game, 1, 38.4 - vx * 0.05, 10, vx);
    let before = vx;
    run(game, 40, () => { if (ball.vx > 0.05) before = ball.vx; });
    let after = 0;
    const again = hall(), second = put(again, 1, 38.4 - vx * 0.05, 10, vx);
    run(again, 40, () => (after = Math.min(after, second.vx)));
    close(-after / before, back, 0.02, `bounce from ${vx}`);
  }
});

test('bounce: a third of the speed along the wall becomes spin', () => {
  const game = hall(), ball = put(game, 1, 10, 2, 6, -6);
  run(game, 20);
  close(ball.vx, 6 * (2 / 3) * Math.exp(-0.5 * (20 / 60)), 0.05, 'speed along the wall');
  assert.ok(Math.abs(ball.spin) > 3, `spin ${ball.spin}`);
});

test('walls: a ball rolls over the joints between tiles and into a 45 degree wall without a bump', () => {
  const game = hall(), ball = put(game, 1, 2, 1.475, 6);
  run(game, 200, () => close(ball.y, 1.475, 0.02, 'height over the wall'));
  const slope = gameOn(['##########', '#.......9#', '#........#', '#........#', '#........#', '##########']), other = put(slope, 1, 4, 1.6, 6);
  run(slope, 60);
  assert.ok(other.vy > 1, 'the slope sends it down');
});

test('bomb: 27.5 in the middle, falling evenly to nothing at 7 tiles', () => {
  for (const far of [2, 4, 6, 7.5]) {
    const game = hall({ '20,10': '@' }), trigger = put(game, 1, 20.5, 9.7), ball = put(game, 2, 20.5 + far, 10.5);
    game.step();
    close(ball.vx, Math.max(0, 27.5 * (1 - far / 7)), 0.01, `at ${far}`);
    assert.ok(trigger.vy < -20, 'it throws the ball that set it off, too');
  }
});

test('balls: a hit from behind hands on 60 of 100 of the speed', () => {
  const game = hall(), a = put(game, 1, 10, 10, 6), b = put(game, 1, 12, 10);
  run(game, 40);
  close(b.vx / (a.vx + b.vx), 0.6, 0.02);
});

test('gravity well: the pull is 56.25 through the distance squared, up to 3.5 tiles', () => {
  for (const far of [1.5, 3, 4]) {
    const game = hall({ '20,10': 'G' }), ball = put(game, 1, 20.5 + far, 10.5);
    game.step();
    close(-ball.vx * 60, far > 3.5 ? 0 : 56.25 / far ** 2, 0.3, `at ${far}`);
  }
});

test('fast balls do not pass through walls or each other', () => {
  const game = hall(), ball = put(game, 1, 20, 10, 60, 45), one = put(game, 1, 5, 5, 26), two = put(game, 1, 9, 5, -26);
  run(game, 120, () => assert.ok(ball.x > 1 && ball.x < 39 && ball.y > 1 && ball.y < 19));
  assert.ok(one.x < two.x);
});
