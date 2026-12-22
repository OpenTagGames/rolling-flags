/* The small server: it hands out the page and runs one game that everybody who opens it plays in.
   npm start -- [--port 8080] [--map <file.png or a number from the community's map site>] [--bots 6] */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { parseArgs } from 'node:util';
import { WebSocketServer } from 'ws';
import { loadBox2D } from './box2d.ts';
import { readMap, type MapFile } from './map.ts';
import { Room, readMessage } from './room.ts';
import { TICKS } from './numbers.ts';

const DOCS = join(import.meta.dirname, '../docs');
const SITE = 'https://fortunatemaps.herokuapp.com';
const { values: options } = parseArgs({ options: { port: { type: 'string', default: '8080' }, map: { type: 'string' }, bots: { type: 'string', default: '6' } } });
await loadBox2D(await readFile(join(DOCS, 'box2d.wasm')));

// Files

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm', '.txt': 'text/plain' };

/* A page cannot read files of another site by itself, so this server fetches a map for it. Only numbers are let through. */
async function fromSite(number: string, kind: 'png' | 'json') {
  const answer = await fetch(`${SITE}/${kind}/${number}.${kind}`);
  if (!answer.ok) throw new Error(`There is no map ${number}.`);
  return new Uint8Array(await answer.arrayBuffer());
}

const http = createServer(async (request, response) => {
  try {
    const path = new URL(request.url ?? '/', 'http://here').pathname;
    const site = /^\/site\/(\d{1,8})\.(png|json)$/.exec(path);
    const file = normalize(path === '/' ? '/index.html' : decodeURIComponent(path));
    let body: Uint8Array | string = site ? await fromSite(site[1], site[2] as 'png' | 'json') : await readFile(join(DOCS, file));
    /* tells the page that there is a game to join here */
    if (file === '/index.html') body = body.toString().replace('data-server="no"', 'data-server="yes"');
    response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'text/html' }).end(body);
  } catch {
    response.writeHead(404).end('Not found');
  }
});

// The game

const list: string[] = JSON.parse(await readFile(join(DOCS, 'maps/list.json'), 'utf8')).map((m: { file: string }) => m.file);
let turn = Math.floor(Math.random() * list.length);
async function nextMap(): Promise<MapFile> {
  const { map } = options;
  if (map && /^\d+$/.test(map)) return readMap(await fromSite(map, 'png'), new TextDecoder().decode(await fromSite(map, 'json')), `Map ${map}`);
  const png = map ?? join(DOCS, 'maps', `${list[turn++ % list.length]}.png`);
  return readMap(await readFile(png), await readFile(png.replace(/\.png$/, '.json'), 'utf8').catch(() => '{}'));
}

const room = new Room(await nextMap(), Math.max(0, Math.min(Number(options.bots), 12)), nextMap);

/* Timers come late now and then, so count the ticks that are due. After a long sleep, do not hurry through all of them. */
let due = performance.now();
setInterval(() => {
  const now = performance.now();
  if (now - due > 500) due = now;
  for (; due <= now; due += 1000 / TICKS) room.tick();
}, 4);

new WebSocketServer({ server: http, maxPayload: 1000 }).on('connection', (socket) => {
  socket.on('error', () => socket.close());
  socket.once('message', (data) => {
    const message = readMessage(data);
    if (message?.type === 'join') room.join(socket, String(message.name || 'Player').slice(0, 16));
    else socket.close();
  });
});

http.listen(Number(options.port), () => {
  console.log('The game runs. Open one of these addresses in a browser, also on another computer or phone in your network:');
  for (const list of Object.values(networkInterfaces())) for (const net of list ?? []) if (net.family === 'IPv4') console.log(`  http://${net.address}:${options.port}`);
});
