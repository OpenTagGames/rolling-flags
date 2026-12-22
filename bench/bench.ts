/* What a room costs on this computer: npm run bench. It prints a table and takes about six minutes.

   (a) the rules and the physics alone, 8 balls with keys that were recorded before
   (b) the same with 8 bots that think
   (c) 8 people over WebSocket who send keys and get news, no bots
   (d) 1 person over WebSocket and 7 bots

   The people of (c) and (d) are a second process of this script. On a machine with one core it takes a share of that core.
   To leave the core to the rooms, let another computer play the people:

     npm run bench -- --listen 9000            on the machine that is measured
     npm run bench -- --play <address>:9000    on the other one */
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { WebSocket, WebSocketServer } from 'ws';
import { loadBox2D } from '../src/box2d.ts';
import { readMap, buildMap, type MapFile } from '../src/map.ts';
import { Game } from '../src/game.ts';
import { Bots } from '../src/bots.ts';
import { Room, readMessage } from '../src/room.ts';

const TICK = 1000 / 60, KEYS = 1200;
const MOST = 1000; // docs/box2d.wasm is built for 1024 worlds
const { values: options } = parseArgs({ options: { listen: { type: 'string' }, play: { type: 'string' }, row: { type: 'string' }, seconds: { type: 'string', default: '4' } } });
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const again = (...args: string[]) => [...process.execArgv, fileURLToPath(import.meta.url), ...args];

if (options.play) for (let misses = 0; misses < 15; misses++) { // each row is a new process that must be found again
  if (await playPeople(options.play)) misses = 0;
  await wait(1000);
} else if (options.row) await measure(Number(options.row));
else await measureAll();

/* Each row runs in a process of its own, so that no row stands on memory that an earlier one left behind. */
async function measureAll() {
  if (options.listen) console.log(`Now start the people on another computer: npm run bench -- --play <address of this one>:${options.listen}`);
  const lines: string[] = [];
  for (const row of ['0', '1', '2', '3']) {
    const child = spawn(process.execPath, again('--row', row, '--seconds', options.seconds, ...(options.listen ? ['--listen', options.listen] : [])), { stdio: ['ignore', 'pipe', 'inherit'] });
    let said = '';
    child.stdout.on('data', (data) => (said += data));
    if (await new Promise((done) => child.on('close', done))) process.exit(1);
    console.log(said.trim());
    lines.push(said.trim());
  }
  console.log(`\nTypeScript, ${cpus()[0].model.trim()}, ${cpus().length} cores, ${process.platform} ${process.arch}, Node ${process.version}, people ${options.listen ? 'on another computer' : 'on this computer'}\n`);
  console.log(['| | step, mean ms | step, slowest in 100, ms | rooms on a core | memory a room, MB | KB a second to each player |', '|---|---|---|---|---|---|', ...lines].join('\n'));
}

// The people: they connect, press the recorded keys 60 times a second, and read what comes

/* gives whether somebody answered at this address */
async function playPeople(address: string) {
  let people: WebSocket[] = [], keys: number[][] = [], n = 0, found = false;
  const control = new WebSocket(`ws://${address}/control`);
  control.on('open', () => (found = true));
  control.on('message', (data) => {
    const order = JSON.parse(data.toString());
    for (const p of people) p.terminate();
    keys = order.keys;
    /* when very many come at once some are turned away: they knock again */
    const list: WebSocket[] = [], knock = (i: number) => {
      const p = (list[i] = new WebSocket(`ws://${address}/${Math.floor(i / order.each)}`));
      p.on('open', () => p.send('{"type":"join","name":"Player"}'));
      p.on('error', () => setTimeout(() => { if (people === list) knock(i); }, 200));
    };
    people = list;
    for (let i = 0; i < order.rooms * order.each; i++) knock(i);
  });
  let due = performance.now();
  const timer = setInterval(() => {
    for (; due <= performance.now(); due += TICK, n++) people.forEach((p, i) => {
      if (p.readyState === 1) p.send(`{"type":"keys","n":${n},"keys":${keys[i % 8][n % KEYS]}}`);
    });
  }, 4);
  await new Promise((done) => control.on('close', done).on('error', done));
  clearInterval(timer);
  for (const p of people) p.terminate();
  return found;
}

// The rooms

interface Table { tick(): void; close(): void; bytes?: number }
interface Row { name: string; people: number; make(map: MapFile, seed: number): Table }
interface Run { busy: number; late: number; mean: number; slow: number; bytes: number }

async function measure(which: number) {
  const docs = (file: string) => readFile(new URL(`../docs/${file}`, import.meta.url));
  await loadBox2D(await docs('box2d.wasm'));
  const file = await readMap(await docs('maps/twin-wells.png'), (await docs('maps/twin-wells.json')).toString());

  /* the recorded keys: twenty seconds of eight bots */
  const recorded: number[][] = Array.from({ length: 8 }, () => []);
  const model = botRoom(file, 1);
  for (let t = 0; t < KEYS; t++) { model.tick(); for (const b of model.game.balls.values()) recorded[b.id].push(b.keys); }

  const rows: Row[] = [
    { name: '(a) rules and physics only', people: 0, make: (map, seed) => recordedRoom(map, seed, recorded) },
    { name: '(b) with 8 bots', people: 0, make: botRoom },
    { name: '(c) 8 people online, no bots', people: 8, make: (map) => new Room(map, 0, async () => map) },
    { name: '(d) 1 person online, 7 bots', people: 1, make: (map) => new Room(map, 8, async () => map) },
  ];

  let rooms: Table[] = [];
  const server = new WebSocketServer({ port: Number(options.listen ?? 0) });
  await new Promise((done) => server.on('listening', done));
  const { port } = server.address() as { port: number };
  let control: WebSocket | undefined, opened = 0;
  const ready = new Promise<void>((done) => server.on('connection', (socket, request) => {
    socket.on('error', () => socket.close());
    if (request.url === '/control') { control = socket; return done(); }
    socket.once('message', (data) => {
      const room = rooms[Number(request.url?.slice(1))];
      if (readMessage(data)?.type !== 'join' || !(room instanceof Room)) return socket.close();
      room.join(socket, 'Player');
      opened++;
    });
  }));
  const row = rows[which];
  const people = options.listen || !row.people ? undefined : spawn(process.execPath, again('--play', `127.0.0.1:${port}`), { stdio: 'inherit' });
  if (row.people) await ready;

  /* so many rooms together for some seconds */
  async function run(row: Row, count: number): Promise<Run & { memory: number }> {
    globalThis.gc?.();
    await wait(200);
    const before = process.memoryUsage().rss;
    rooms = Array.from({ length: count }, (_, i) => row.make(file, i + 1));
    if (row.people) {
      opened = 0;
      control!.send(JSON.stringify({ rooms: count, each: row.people, keys: recorded }));
      for (let i = 0; i < 100 && opened < count * row.people; i++) await wait(100);
      if (opened < count * row.people) throw new Error(`Only ${opened} of ${count * row.people} people could connect. Allow more open files: ulimit -n 20000`);
    }
    await steps(rooms, 2); // to warm up: JavaScript gets faster while it runs
    const result = await steps(rooms, Number(options.seconds));
    const memory = (process.memoryUsage().rss - before) / count / 1e6;
    for (const room of rooms) room.close();
    rooms = [];
    if (row.people) control!.send(JSON.stringify({ rooms: 0, each: 0, keys: recorded }));
    return { ...result, memory };
  }

  await run(row, 1); // so that all code is loaded before memory is measured
  const few = await run(row, 40);
  /* the most rooms that leave a quarter of the core free and are not late more than once in a hundred steps */
  const fits = ({ busy, late }: Run) => busy <= 0.75 && late <= 0.01;
  let good = 0, bad = Infinity, count = Math.max(1, Math.floor((0.6 / few.busy) * 40));
  while (good < MOST && (good === 0 || bad - good > Math.max(1, good * 0.04))) {
    count = Math.min(count, MOST);
    let last = await run(row, count);
    if (!fits(last)) last = await run(row, count); // another program may have been in the way: only two misses count
    const { busy } = last;
    if (fits(last)) good = count; else bad = count;
    if (bad <= 1) break;
    count = bad === Infinity ? Math.ceil(count * Math.min(1.5, Math.max(1.05, 0.74 / busy))) : good ? Math.round((good + bad) / 2) : Math.floor(bad * 0.7);
  }
  console.log(`| ${row.name} | ${few.mean.toFixed(3)} | ${few.slow.toFixed(3)} | ${good === MOST ? `${MOST} or more` : good} | ${few.memory.toFixed(2)} | ${row.people ? (few.bytes / 1000).toFixed(1) : '-'} |`);
  people?.kill();
  process.exit(0);

  /* Every room does a step 60 times a second. busy: the share of the time in which this process worked, the net included.
     late: the share of the steps that were not over when the next ones were due. */
  async function steps(list: Table[], seconds: number): Promise<Run> {
    const times: number[] = [], first = performance.eventLoopUtilization(), begin = performance.now(), bytes = list.reduce((sum, r) => sum + (r.bytes ?? 0), 0);
    let late = 0, n = 0;
    for (const total = seconds * 60; n < total; n++) {
      const due = begin + n * TICK;
      await until(due);
      for (const room of list) {
        const start = performance.now();
        room.tick();
        times.push(performance.now() - start);
      }
      if (performance.now() > due + TICK) late++;
    }
    await until(begin + n * TICK);
    const busy = performance.eventLoopUtilization(first).utilization, spent = performance.now() - begin;
    times.sort((a, b) => a - b);
    const sent = list.reduce((sum, r) => sum + (r.bytes ?? 0), 0) - bytes, heads = opened || 1;
    return { busy, late: late / n, mean: (busy * spent) / times.length, slow: times[Math.floor(times.length * 0.99)], bytes: sent / heads / (spent / 1000) };
  }
}

async function until(time: number) {
  for (let left; (left = time - performance.now()) > 0; ) await wait(left);
}

function botRoom(map: MapFile, seed: number) {
  const game = new Game(buildMap(map), seed), bots = new Bots();
  for (let i = 0; i < 8; i++) game.add(`Bot ${i}`);
  return {
    game,
    tick() {
      for (const ball of game.balls.values()) ball.keys = bots.think(game, ball);
      endless(game).step();
    },
    close: () => game.free(),
  };
}
function recordedRoom(map: MapFile, seed: number, recorded: number[][]) {
  const game = new Game(buildMap(map), seed);
  for (let i = 0; i < 8; i++) game.add(`Bot ${i}`);
  return {
    tick() {
      for (const ball of game.balls.values()) ball.keys = recorded[ball.id][game.tick % KEYS];
      endless(game).step();
    },
    close: () => game.free(),
  };
}
/* a game that is over stands still and would cost nothing */
function endless(game: Game) {
  game.score.fill(0);
  game.endsAt = game.tick + 1000;
  return game;
}
