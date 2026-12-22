/* Loads the physics (docs/box2d.wasm, made from native/flag.c) and gives it a shape that is easy to use. */
import type { Loop } from './outline.ts';

export interface Body { x: number; y: number; vx: number; vy: number; angle: number; spin: number }

interface Exports {
  memory: WebAssembly.Memory;
  _initialize?(): void;
  shared_buffer(): number;
  world_new(): number;
  world_free(world: number): void;
  wall_add(world: number, corners: number): void;
  ball_add(world: number, ball: number): void;
  ball_remove(world: number, ball: number): void;
  ball_write(world: number, ball: number): void;
  ball_read(world: number, ball: number): void;
  world_step(world: number, seconds: number): void;
  ball_touched(world: number, ball: number): number;
}

let wasm: Exports;

export async function loadBox2D(bytes: BufferSource) {
  const module = await WebAssembly.compile(bytes);
  /* The C library asks for files and a clock. There are none here, and 8 is its number for "no such thing". */
  const imports: WebAssembly.Imports = {};
  for (const { module: from, name } of WebAssembly.Module.imports(module)) (imports[from] ??= {})[name] = () => 8;
  wasm = (await WebAssembly.instantiate(module, imports)).exports as unknown as Exports;
  wasm._initialize?.();
}

/* The shared buffer. The memory can grow and then moves, so this is asked for again each time. */
const buffer = (length: number) => new Float32Array(wasm.memory.buffer, wasm.shared_buffer(), length);

export class World {
  private id: number;

  constructor(walls: Loop[]) {
    this.id = wasm.world_new();
    if (this.id < 0) throw new Error('Too many games at once.');
    for (const loop of walls) {
      if (loop.length > 16000) throw new Error('This map has too many corners.');
      buffer(loop.length * 2).set(loop.flat());
      wasm.wall_add(this.id, loop.length);
    }
  }
  add(ball: number, body: Body) {
    wasm.ball_add(this.id, ball);
    this.write(ball, body);
  }
  remove(ball: number) {
    wasm.ball_remove(this.id, ball);
  }
  write(ball: number, b: Body) {
    buffer(6).set([b.x, b.y, b.vx, b.vy, b.angle, b.spin]);
    wasm.ball_write(this.id, ball);
  }
  read(ball: number, into: Body) {
    wasm.ball_read(this.id, ball);
    [into.x, into.y, into.vx, into.vy, into.angle, into.spin] = buffer(6);
  }
  step(seconds: number) {
    wasm.world_step(this.id, seconds);
  }
  touched(a: number, b: number) {
    return ((wasm.ball_touched(this.id, a) >>> b) & 1) === 1;
  }
  free() {
    wasm.world_free(this.id);
  }
}
