/* The plain look: flat tiles in a few colors, circles for balls. Drawn without any picture. */
import { CORNERS, drawnTiles } from './ground.js';

const FLOOR = '#2a303a', LINE = '#303743', WALL = '#77828f', LIGHT = '#eef1f5', DARK = '#15181d', RED = '#e5484d', VIOLET = '#b08cff', GREEN = '#7bd88f';
const TEAM = ['#f2d14b', '#ff8c42', '#2ec4b6'];
const TURN = 2 * Math.PI;

function disc(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, TURN); }
function shape(c, x, y, corners) {
  c.beginPath();
  for (let k = 0; k < corners.length; k += 2) c.lineTo(x + corners[k], y + corners[k + 1]);
  c.closePath();
}
const STAR = Array.from({ length: 16 }, (_, k) => [Math.cos((k * TURN) / 16), Math.sin((k * TURN) / 16)].map((n) => n * (k % 2 ? 0.22 : 0.42))).flat();

export const plain = {
  id: 'plain', name: 'Plain', teams: ['', 'Orange', 'Teal'], colors: TEAM,

  /* the walls and the floor, which never change */
  ground(map, size) {
    const canvas = document.createElement('canvas'), c = canvas.getContext('2d'), at = drawnTiles(map);
    if (map.width * map.height * size * size > 16e6) size = Math.floor(Math.sqrt(16e6 / (map.width * map.height))); // more than a phone allows
    [canvas.width, canvas.height] = [map.width * size, map.height * size];
    c.scale(size, size);
    c.fillStyle = WALL;
    c.fillRect(0, 0, map.width, map.height);
    c.strokeStyle = LINE;
    c.lineWidth = 0.04;
    for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (at(x, y) !== '#') {
      c.fillStyle = FLOOR;
      c.fillRect(x, y, 1, 1);
      c.strokeRect(x, y, 1, 1);
    }
    c.fillStyle = WALL;
    for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (at(x, y) in CORNERS) {
      c.beginPath();
      for (const [dx, dy] of CORNERS[at(x, y)]) c.lineTo(x + dx, y + dy);
      c.fill();
    }
    c.globalAlpha = 0.3;
    for (const p of map.pieces) if (p.kind === 'tile' || p.kind === 'end') { c.fillStyle = TEAM[p.team]; c.fillRect(p.x - 0.5, p.y - 0.5, 1, 1); }
    return canvas;
  },
  /* what lies outside of the map */
  outside: () => WALL,

  flag(c, x, y, team) {
    c.fillStyle = LIGHT;
    c.fillRect(x - 0.24, y - 0.42, 0.08, 0.84);
    shape(c, x, y, [-0.16, -0.42, 0.36, -0.18, -0.16, 0.06]);
    c.fillStyle = TEAM[team];
    c.fill();
  },

  /* there: false while the piece is used up. state: the state of a gate, or the kind of a power-up */
  piece(c, p, there, state) {
    const { x, y } = p, color = TEAM[p.team];
    c.globalAlpha = there ? 1 : 0.22;
    c.lineWidth = 0.1;
    switch (p.kind) {
      case 'flag': this.flag(c, x, y, p.team); break;
      case 'boost': // two arrow heads
        c.strokeStyle = color;
        c.lineWidth = 0.13;
        for (const dy of [-0.02, 0.26]) { c.beginPath(); c.moveTo(x - 0.28, y + dy); c.lineTo(x, y + dy - 0.26); c.lineTo(x + 0.28, y + dy); c.stroke(); }
        break;
      case 'bomb':
        disc(c, x, y, 0.36); c.fillStyle = RED; c.fill();
        disc(c, x, y, 0.15); c.fillStyle = DARK; c.fill();
        break;
      case 'spike': shape(c, x, y, STAR); c.fillStyle = LIGHT; c.fill(); break;
      case 'portal':
        c.strokeStyle = p.team ? color : VIOLET;
        disc(c, x, y, 0.36); c.stroke();
        if (p.to >= 0) { disc(c, x, y, 0.16); c.stroke(); } // a portal without a second ring is only an exit
        break;
      case 'well':
        disc(c, x, y, 0.45); c.fillStyle = '#000'; c.fill();
        c.strokeStyle = VIOLET; c.lineWidth = 0.05; c.stroke();
        break;
      case 'power': shape(c, x, y, [0, -0.36, 0.36, 0, 0, 0.36, -0.36, 0]); c.fillStyle = [GREEN, RED, LIGHT][state]; c.fill(); break;
      case 'button': disc(c, x, y, 0.2); c.fillStyle = LIGHT; c.fill(); break;
      case 'gate': // open: only a frame. Closed: filled in the color of the team that may pass, red when nobody may.
        c.fillStyle = c.strokeStyle = [WALL, TEAM[1], TEAM[2], RED][state];
        c.lineWidth = 0.06;
        c.strokeRect(x - 0.42, y - 0.42, 0.84, 0.84);
        if (state) { c.globalAlpha = 0.6; c.fillRect(x - 0.42, y - 0.42, 0.84, 0.84); }
    }
    c.globalAlpha = 1;
  },

  ball(c, x, y, team, angle) {
    disc(c, x, y, 0.475);
    c.fillStyle = TEAM[team];
    c.fill();
    /* a dark mark, so that one sees the ball turn */
    c.fillStyle = '#15181d55';
    c.beginPath();
    c.arc(x, y, 0.475, angle - 0.45, angle + 0.45);
    c.arc(x, y, 0.475, angle + Math.PI - 0.45, angle + Math.PI + 0.45);
    c.fill();
  },
};
