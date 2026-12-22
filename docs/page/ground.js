/* What walls and floor have to do with the map alone, for every look. */
export const CORNERS = { '#': [[0, 0], [1, 0], [1, 1], [0, 1]], 7: [[0, 0], [1, 0], [0, 1]], 9: [[0, 0], [1, 0], [1, 1]], 3: [[1, 0], [1, 1], [0, 1]], 1: [[0, 0], [1, 1], [0, 1]] };
const OPEN_SIDE = { 7: [1, 1], 9: [-1, 1], 3: [-1, -1], 1: [1, -1] };

/* The tiles as they are drawn: empty space is wall, and so is a slanted wall whose open side has no floor. */
export function drawnTiles(map) {
  const at = (x, y) => (x < 0 || y < 0 || x >= map.width || y >= map.height ? '#' : map.tiles[y * map.width + x]);
  const isFloor = (tile) => tile !== ' ' && !(tile in CORNERS);
  return (x, y) => {
    const tile = at(x, y), side = OPEN_SIDE[tile];
    if (side && !isFloor(at(x + side[0], y)) && !isFloor(at(x, y + side[1])) && !(at(x + side[0], y) in OPEN_SIDE) && !(at(x, y + side[1]) in OPEN_SIDE)) return '#';
    return tile === ' ' ? '#' : tile;
  };
}

/* A picture of the whole map with a few plain colors, size pixels for a tile. For the menu and the small map. */
export function smallMap(map, size, colors) {
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d'), at = drawnTiles(map);
  [canvas.width, canvas.height] = [map.width * size, map.height * size];
  c.scale(size, size);
  for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
    const tile = at(x, y), corners = CORNERS[tile];
    if (tile !== '#') {
      c.fillStyle = colors.floor;
      c.fillRect(x, y, 1, 1);
    }
    if (corners) {
      c.fillStyle = colors.wall;
      c.beginPath();
      for (const [dx, dy] of corners) c.lineTo(x + dx, y + dy);
      c.fill();
    } else if (colors.marks[tile]) {
      c.fillStyle = colors.marks[tile];
      c.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}
