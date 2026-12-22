/* Looks from texture packs: nine pictures in the format that players make for the classic flag game. The packs here are from
   the project "Flag texture packs" (CC BY 4.0). To add one, put its folder into packs/ and its name into this list. */
import { CORNERS, drawnTiles } from './ground.js';
import { FULL, wallPieces } from './walls.js';

export const PACKS = [
  ['blue-slate', 'Blue Slate'], ['midnight', 'Midnight'], ['neon-edge', 'Neon Edge'], ['high-contrast', 'High Contrast'], ['cut-grass', 'Cut Grass'],
  ['lava-rock', 'Lava Rock'], ['eight-bit-brick', 'Eight Bit Brick'], ['night-garden', 'Night Garden'], ['daylight', 'Daylight'], ['pink-pearl', 'Pink Pearl'],
];
const FILES = ['tiles', 'speedpad', 'speedpadred', 'speedpadblue', 'portal', 'portalred', 'portalblue', 'gravitywell'];
const CELL = 40; // pixels of a tile in the pictures
/* column and row of a piece in tiles.png */
const FLOOR = { '(': [14, 4], ')': [15, 4], '=': [13, 5], '[': [14, 5], ']': [15, 5] }, PLAIN_FLOOR = [13, 4];

const picture = (address) => new Promise((done, fail) => {
  const image = new Image();
  image.onload = () => done(image);
  image.onerror = () => fail(new Error('This look could not be loaded.'));
  image.src = address;
});

export async function loadPack(id, name) {
  const loaded = await Promise.all(FILES.map((file) => picture(`packs/${id}/${file}.png`)));
  const pictures = Object.fromEntries(FILES.map((file, i) => [file, loaded[i]]));
  const { tiles } = pictures;
  const cell = (c, [column, row], x, y, size = 1) => c.drawImage(tiles, column * CELL, row * CELL, CELL, CELL, x - size / 2, y - size / 2, size, size);
  /* pads and portals: the last cell is the used one, the others move */
  const moving = (c, file, there, x, y) => {
    const image = pictures[file], last = Math.round(image.width / CELL) - 1;
    c.drawImage(image, (there ? Math.floor(performance.now() / 100) % last : last) * CELL, 0, CELL, CELL, x - 0.5, y - 0.5, 1, 1);
  };
  const TEAM_FILE = ['', 'red', 'blue'];

  return {
    id, name, teams: ['', 'Red', 'Blue'], colors: ['#f2d14b', '#ff6b6b', '#6fa8ff'],

    ground(map) {
      const canvas = document.createElement('canvas'), c = canvas.getContext('2d'), at = drawnTiles(map), { width, height } = map;
      [canvas.width, canvas.height] = [width * CELL, height * CELL];
      c.scale(CELL, CELL);
      const walls = wallPieces(width, height, at);
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const tile = at(x, y);
        if (tile === '#') continue;
        cell(c, FLOOR[tile] ?? PLAIN_FLOOR, x + 0.5, y + 0.5);
        if (tile === '*') cell(c, [12, 0], x + 0.5, y + 0.5);
      }
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const tile = at(x, y);
        if (!(tile in CORNERS)) continue;
        for (let k = 0; k < 4; k++) {
          const piece = walls[(y * width + x) * 4 + k], [column, row] = piece ?? FULL[k], open = { 1: 1, 7: 2, 9: 3, 3: 0 }[tile] === k;
          if (!piece && open) continue;
          c.save();
          if (!piece && tile !== '#') { // no piece fits here: cut one to the shape of the wall
            c.beginPath();
            for (const [dx, dy] of CORNERS[tile]) c.lineTo(x + dx, y + dy);
            c.clip();
          }
          c.drawImage(tiles, column * 20, row * 20, 20, 20, x + (k === 1 || k === 2 ? 0.5 : 0), y + (k > 1 ? 0.5 : 0), 0.5, 0.5);
          c.restore();
        }
      }
      return canvas;
    },

    /* the walls go on outside of the map */
    outside(c, size) {
      const block = document.createElement('canvas'), b = block.getContext('2d'), half = size / 2;
      block.width = block.height = size;
      FULL.forEach(([column, row], k) => b.drawImage(tiles, column * 20, row * 20, 20, 20, k === 1 || k === 2 ? half : 0, k > 1 ? half : 0, half, half));
      return c.createPattern(block, 'repeat');
    },

    flag(c, x, y, team, there = true) { cell(c, [13 + team, there ? 1 : 2], x, y); },

    piece(c, p, there, state) {
      const { x, y } = p;
      switch (p.kind) {
        case 'flag': this.flag(c, x, y, p.team, there); break;
        case 'boost': moving(c, `speedpad${TEAM_FILE[p.team]}`, there, x, y); break;
        case 'portal': moving(c, `portal${TEAM_FILE[p.team]}`, there && p.to >= 0, x, y); break;
        case 'bomb': cell(c, [12, there ? 1 : 2], x, y); break;
        case 'well': c.drawImage(pictures.gravitywell, x - 0.5, y - 0.5, 1, 1); break;
        case 'power': cell(c, there ? [12, 4 + state] : [12, 8], x, y); break;
        case 'button': cell(c, [13, 6], x, y); break;
        case 'gate': cell(c, [[12, 3], [14, 3], [15, 3], [13, 3]][state], x, y); break;
      }
    },

    ball(c, x, y, team, angle) {
      c.save();
      c.translate(x, y);
      c.rotate(angle);
      cell(c, [13 + team, 0], 0, 0);
      c.restore();
    },
  };
}
