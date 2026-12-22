/* One game on the server, with the people who play in it and the bots that fill the empty places. */
import type { WebSocket } from 'ws';
import { Game, type Ball, type Event } from './game.ts';
import { buildMap, type MapFile } from './map.ts';
import { Bots, BOT_NAMES } from './bots.ts';

interface Player { socket: WebSocket; name: string; ball: Ball; waiting: { n: number; keys: number }[]; ack: number }

export class Room {
  game!: Game;
  bytes = 0; // sent so far
  private players = new Set<Player>();
  private bots = new Bots();
  private events: Event[] = [];
  private changing = false;
  private file!: MapFile;
  private balls: number;
  private nextMap: () => Promise<MapFile>;

  /* balls: how many there should be, people and bots together */
  constructor(file: MapFile, balls: number, nextMap: () => Promise<MapFile>) {
    this.balls = balls;
    this.nextMap = nextMap;
    this.begin(file);
  }
  private begin(file: MapFile) {
    const game = new Game(buildMap(file), Date.now() >>> 0);
    this.game?.free();
    [this.game, this.file] = [game, file];
    for (const player of this.players) this.start(player);
  }
  private send(player: Player, message: string) {
    if (player.socket.readyState !== 1) return;
    player.socket.send(message);
    this.bytes += message.length;
  }
  private start(player: Player) {
    player.ball = this.game.add(player.name);
    player.waiting = [];
    this.send(player, JSON.stringify({ type: 'start', map: this.file, me: player.ball.id }));
  }

  join(socket: WebSocket, name: string) {
    if (this.players.size >= 16) return socket.close();
    const player: Player = { socket, name, ball: undefined!, waiting: [], ack: 0 };
    this.start(player);
    this.players.add(player);
    socket.on('message', (data) => {
      const message = readMessage(data);
      if (message?.type === 'keys' && typeof message.n === 'number' && typeof message.keys === 'number') player.waiting.push({ n: message.n, keys: message.keys & 31 });
    });
    socket.on('close', () => {
      if (this.players.delete(player)) this.game.remove(player.ball.id);
    });
  }

  /* bots fill the empty places, on the side that has fewer balls */
  private fill(isPlayer: (ball: Ball) => boolean) {
    const { game } = this, bots = [...game.balls.values()].filter((b) => !isPlayer(b)), wanted = Math.max(0, this.balls - this.players.size);
    const one = [...game.balls.values()].filter((b) => b.team === 1).length, two = game.balls.size - one;
    if (bots.length > wanted || (bots.length && Math.abs(one - two) > 1)) game.remove((bots.find((b) => b.team === (one > two ? 1 : 2)) ?? bots[0]).id);
    else if (bots.length < wanted) game.add(BOT_NAMES.find((name) => !bots.some((b) => b.name === name)) ?? 'Bot');
  }

  tick() {
    for (const p of this.players) {
      /* one press of keys for each tick. A few may wait, for a line that stutters, but not many: waiting is delay. */
      while (p.waiting.length > 8) p.ack = p.waiting.shift()!.n;
      const next = p.waiting.shift();
      if (next) [p.ack, p.ball.keys] = [next.n, next.keys];
    }
    const { game } = this, own = new Set([...this.players].map((p) => p.ball)), isPlayer = (ball: Ball) => own.has(ball);
    this.fill(isPlayer);
    for (const ball of game.balls.values()) if (!isPlayer(ball)) ball.keys = this.bots.think(game, ball);
    game.step();
    this.events.push(...game.events);
    if (game.tick % 2 === 0) {
      /* the same for everybody but the first number, so it is written only once */
      const news = `"state":${JSON.stringify(game.save())},"events":${JSON.stringify(this.events)}}`;
      for (const p of this.players) this.send(p, `{"type":"state","ack":${p.ack},${news}`);
      this.events = [];
    }
    if (game.phase === 'over' && game.tick >= game.endsAt && !this.changing) {
      this.changing = true;
      this.nextMap().then((file) => this.begin(file)).catch((error) => console.error(error.message)).finally(() => (this.changing = false));
    }
  }
  close() {
    for (const { socket } of this.players) socket.terminate();
    this.players.clear();
    this.game.free();
  }
}

interface Message { type?: string; name?: string; n?: number; keys?: number }
export function readMessage(data: unknown): Message | undefined {
  try {
    const message = JSON.parse(String(data));
    return typeof message === 'object' && message !== null ? message : undefined;
  } catch { return undefined; }
}
