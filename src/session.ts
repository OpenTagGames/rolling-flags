/* A game on this page: either alone against bots, or online. Both have the same shape, so the page need not care. */
import { Game, type Event, type State } from './game.ts';
import { buildMap, type MapFile } from './map.ts';
import { Bots, BOT_NAMES } from './bots.ts';

export interface Session {
  game: Game;
  me: number; // the id of your ball, -1: you only watch
  step(keys: number): Event[]; // one tick
  offset(ball: number): { x: number; y: number }; // where to draw a ball, seen from where it is
  close(): void;
}
const NOWHERE = { x: 0, y: 0 };

export class LocalSession implements Session {
  game: Game;
  me = -1;
  botsOn = true;
  private brain = new Bots();
  private file: MapFile;
  private wanted?: Record<number, number>;

  constructor(file: MapFile, plays: boolean) {
    this.file = file;
    this.game = this.fresh(plays);
  }
  private fresh(plays: boolean) {
    const game = new Game(buildMap(this.file), Date.now() >>> 0);
    this.me = plays ? game.add('You').id : -1;
    for (let i = 0; game.balls.size < 8; i++) game.add(BOT_NAMES[i]);
    if (this.wanted) this.change(game, this.wanted);
    return game;
  }
  private botsOf(game: Game, team: number) { return [...game.balls.values()].filter((b) => b.team === team && b.id !== this.me); }
  private change(game: Game, wanted: Record<number, number>) {
    for (const team of [1, 2]) {
      const there = this.botsOf(game, team);
      for (const ball of there.slice(wanted[team])) game.remove(ball.id);
      for (let n = there.length; n < wanted[team]; n++) {
        const names = new Set([...game.balls.values()].map((b) => b.name));
        game.add(BOT_NAMES.find((name) => !names.has(name)) ?? `Bot ${game.balls.size}`, team);
      }
    }
  }
  /* how many bots play on each team: { 1: red, 2: blue } */
  bots() { return { 1: this.botsOf(this.game, 1).length, 2: this.botsOf(this.game, 2).length }; }
  /* takes bots away or adds new ones, in the middle of a game */
  setBots(wanted: Record<number, number>) {
    this.wanted = { ...wanted };
    this.change(this.game, wanted);
  }
  step(keys: number) {
    const { game } = this;
    for (const ball of game.balls.values()) ball.keys = ball.id === this.me ? keys : this.botsOn ? this.brain.think(game, ball) : 0;
    game.step();
    const { events } = game;
    if (game.phase === 'over' && game.tick >= game.endsAt) {
      game.free();
      this.game = this.fresh(this.me >= 0);
    }
    return events;
  }
  offset() { return NOWHERE; }
  close() { this.game.free(); }
}

/* Online, the server decides. To feel no delay, this page moves your ball at once and keeps the keys it has sent. When
   news from the server comes, it sets every ball to what the server says and plays the keys again that the server had not
   seen yet. If that ends in another place than before, the ball glides there over some ticks and does not jump. */
export class OnlineSession implements Session {
  game!: Game;
  me = -1;
  private socket: WebSocket;
  private sent: { n: number; keys: number }[] = [];
  private count = 0;
  private events: Event[] = [];
  private off = new Map<number, { x: number; y: number }>();

  /* started: called at each new game, the first time when there is something to show */
  constructor(address: string, name: string, started: () => void, ended: () => void) {
    this.socket = new WebSocket(address);
    this.socket.onopen = () => this.socket.send(JSON.stringify({ type: 'join', name }));
    this.socket.onclose = ended;
    this.socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.type === 'start') {
        this.game?.free();
        this.game = new Game(buildMap(message.map));
        this.game.guess = true;
        this.me = message.me;
        this.sent = [];
        this.off.clear();
        started();
      } else if (message.type === 'state') this.news(message.state, message.ack, message.events);
    };
  }

  private news(state: State, ack: number, events: Event[]) {
    const { game } = this, before = new Map([...game.balls.values()].filter((b) => b.alive).map((b) => [b.id, { x: b.x + this.offset(b.id).x, y: b.y + this.offset(b.id).y }]));
    game.load(state);
    this.sent = this.sent.filter((s) => s.n > ack);
    for (const { keys } of this.sent) this.move(keys);
    for (const b of game.balls.values()) {
      const was = before.get(b.id), x = (was?.x ?? b.x) - b.x, y = (was?.y ?? b.y) - b.y;
      this.off.set(b.id, Math.hypot(x, y) < 3 ? { x, y } : { x: 0, y: 0 });
    }
    this.events.push(...events);
  }
  private move(keys: number) {
    const ball = this.game.balls.get(this.me);
    if (ball) ball.keys = keys;
    this.game.step();
  }

  step(keys: number) {
    this.sent.push({ n: ++this.count, keys });
    if (this.sent.length > 60) this.sent.shift(); // the line is dead for a second: stop running ahead
    if (this.socket.readyState === 1) this.socket.send(JSON.stringify({ type: 'keys', n: this.count, keys }));
    this.move(keys);
    for (const o of this.off.values()) [o.x, o.y] = [o.x * 0.85, o.y * 0.85];
    return this.events.splice(0);
  }
  offset(ball: number) { return this.off.get(ball) ?? NOWHERE; }
  close() {
    this.socket.onclose = null;
    this.socket.close();
    this.game?.free();
  }
}
