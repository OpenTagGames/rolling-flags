/* What the page needs from the game. npm run build makes docs/engine.js from this file and everything it uses. */
import { loadBox2D } from './box2d.ts';
export { readMap } from './map.ts';
export { LocalSession, OnlineSession } from './session.ts';

export async function load() {
  const answer = await fetch(new URL('box2d.wasm', import.meta.url));
  await loadBox2D(await answer.arrayBuffer());
}
