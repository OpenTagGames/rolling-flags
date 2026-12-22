/* The picture of a game: the camera, the ground, pieces, balls and the small map. How things look is up to the look. */
import { smallMap } from './ground.js';

const TILES_SHOWN = 32 * 20; // the camera shows about as many tiles as the classic game, on every screen
const TOP = 40; // pixels for the score, when the whole map is shown
const TICKS = 60;
let ground, corner;

const once = (kept, key, make) => (kept && kept.key.every((k, i) => k === key[i]) ? kept : { key, value: make() });

/* how close the camera is: 1 is the classic view, less shows more; whole shows all of the map */
export const camera = { zoom: 1, whole: false };

export function draw(canvas, look, game, me, placeOf) {
  const c = canvas.getContext('2d'), dots = Math.min(devicePixelRatio || 1, 2), w = innerWidth, h = innerHeight, { map } = game;
  if (canvas.width !== Math.round(w * dots) || canvas.height !== Math.round(h * dots)) [canvas.width, canvas.height] = [Math.round(w * dots), Math.round(h * dots)];
  /* who plays has the camera on the own ball. Who only watches sees the whole map. */
  const near = me && !camera.whole;
  const wanted = near ? Math.sqrt((w * h) / TILES_SHOWN) * camera.zoom : Math.min(w / map.width, (h - TOP) / map.height, 48);
  /* whole pixels for a tile and for the place of the map: then the ground is only copied, which every computer does fast */
  const size = Math.max(4, near ? Math.round(wanted * dots) : Math.floor(wanted * dots)), tile = size / dots;
  const middle = near ? placeOf(me) : { x: map.width / 2, y: map.height / 2 - TOP / 2 / tile };
  const left = Math.round((w / 2 - middle.x * tile) * dots), top = Math.round((h / 2 - middle.y * tile) * dots), right = left + map.width * size, bottom = top + map.height * size;
  ground = once(ground, [map, look, size], () => ({ map: inSize(look.ground(map, size), map, size), outside: look.outside(c, size) }));
  c.setTransform(1, 0, 0, 1, left, top);
  c.fillStyle = ground.value.outside;
  const fill = (x0, y0, x1, y1) => { if (x1 > x0 && y1 > y0) c.fillRect(x0 - left, y0 - top, x1 - x0, y1 - y0); };
  fill(0, 0, canvas.width, top);
  fill(0, bottom, canvas.width, canvas.height);
  fill(0, Math.max(0, top), left, Math.min(canvas.height, bottom));
  fill(right, Math.max(0, top), canvas.width, Math.min(canvas.height, bottom));
  c.drawImage(ground.value.map, 0, 0, map.width * size, map.height * size);
  c.setTransform(size, 0, 0, size, left, top);

  map.pieces.forEach((p, i) => {
    if (Math.abs(p.x - middle.x) > w / tile / 2 + 1 || Math.abs(p.y - middle.y) > h / tile / 2 + 1 + TOP / tile) return;
    const there = p.kind === 'flag' ? game.isHome(i) : game.readyAt[i] <= game.tick;
    look.piece(c, p, there, p.kind === 'power' ? game.offers[i] : game.gates[i]);
  });
  for (const ball of game.balls.values()) if (ball.alive) drawBall(c, look, game, ball, placeOf(ball), ball === me);
  if (near) drawCorner(c, look, game, me, w, h, dots);
}

/* the ground in just the size in which it is shown. Phones refuse pictures of more than 16 million pixels: then it stays as it is. */
function inSize(picture, map, size) {
  const [width, height] = [map.width * size, map.height * size];
  if (picture.width === width || width * height > 16e6) return picture;
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d');
  [canvas.width, canvas.height] = [width, height];
  c.imageSmoothingQuality = 'high';
  c.drawImage(picture, 0, 0, width, height);
  return canvas;
}

function ring(c, x, y, r, color, dashes = []) {
  c.setLineDash(dashes);
  c.beginPath();
  c.arc(x, y, r, 0, 2 * Math.PI);
  c.strokeStyle = color;
  c.stroke();
  c.setLineDash([]);
}

function drawBall(c, look, game, ball, { x, y }, mine) {
  /* a power-up that is about to end blinks */
  const [quick, blast, tag] = ball.powers.map((end) => end > game.tick && (end - game.tick > 3 * TICKS || game.tick % 20 < 12));
  look.ball(c, x, y, ball.team, ball.angle);
  c.lineWidth = 0.08;
  if (mine) ring(c, x, y, 0.45, '#fff');
  if (quick) ring(c, x, y, 0.55, '#7bd88f');
  if (tag) ring(c, x, y, 0.64, '#fff', [0.2, 0.15]);
  if (blast) { c.lineWidth = 0.16; ring(c, x, y, 0.12, '#e5484d'); }
  if (ball.flag >= 0) look.flag(c, x + 0.3, y - 0.6, game.map.pieces[ball.flag].team);
}

/* the whole map, small, in the lower right corner: flags, your team, and opponents who carry a flag */
function drawCorner(c, look, game, me, w, h, dots) {
  const { map } = game, size = Math.min((w * 0.24) / map.width, (h * 0.24) / map.height, 4.5), left = w - map.width * size - 12, top = h - map.height * size - 12;
  corner = once(corner, [map, size, dots], () => smallMap(map, Math.max(1, Math.round(size * dots)), { floor: '#4a5361', wall: '#15181d', marks: {} }));
  c.setTransform(size * dots, 0, 0, size * dots, left * dots, top * dots);
  c.globalAlpha = 0.85;
  c.drawImage(corner.value, 0, 0, map.width, map.height);
  c.globalAlpha = 1;
  const dot = (x, y, r, color) => { c.beginPath(); c.arc(x, y, r / size, 0, 2 * Math.PI); c.fillStyle = color; c.fill(); };
  map.pieces.forEach((p, i) => { if (p.kind === 'flag' && game.isHome(i)) c.fillStyle = look.colors[p.team], c.fillRect(p.x - 3 / size, p.y - 3 / size, 6 / size, 6 / size); });
  for (const b of game.balls.values()) if (b.alive && (b.team === me.team || b.flag >= 0)) {
    if (b.flag >= 0) dot(b.x, b.y, 5, look.colors[map.pieces[b.flag].team]);
    dot(b.x, b.y, 3, b === me ? '#fff' : look.colors[b.team]);
  }
}
