/* Turns wall tiles into closed outlines, for the physics and for drawing. Tiles that lie side by side become one shape. */
export type Point = [x: number, y: number];
export type Loop = Point[];

/* The corners of each wall tile, in the order that keeps the solid side on the left. */
const CORNERS: Record<string, Point[]> = {
  '#': [[0, 0], [1, 0], [1, 1], [0, 1]],
  '7': [[0, 0], [1, 0], [0, 1]],
  '9': [[0, 0], [1, 0], [1, 1]],
  '3': [[1, 0], [1, 1], [0, 1]],
  '1': [[0, 0], [1, 1], [0, 1]],
};
export const isWall = (tile: string) => tile in CORNERS;

const same = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1];
const turn = (a: Point, b: Point, c: Point) => {
  const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
  return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
};

export function outline(width: number, height: number, tileAt: (x: number, y: number) => string): Loop[] {
  /* All sides of all wall tiles. A side that two tiles share appears once in each direction: both go. */
  const sides = new Map<string, [Point, Point]>();
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const corners = CORNERS[tileAt(x, y)]?.map(([cx, cy]): Point => [x + cx, y + cy]) ?? [];
    corners.forEach((a, i) => {
      const b = corners[(i + 1) % corners.length];
      if (!sides.delete(`${b}>${a}`)) sides.set(`${a}>${b}`, [a, b]);
    });
  }
  const from = new Map<string, Point[]>();
  for (const [a, b] of sides.values()) from.set(`${a}`, [...(from.get(`${a}`) ?? []), b]);

  /* Walk along the sides until each walk is back where it began. */
  const loops: Loop[] = [];
  for (const [start, second] of sides.values()) {
    if (!from.get(`${start}`)?.includes(second)) continue;
    const loop = [start];
    let at = start, next = second;
    for (;;) {
      from.set(`${at}`, from.get(`${at}`)!.filter((p) => p !== next));
      if (same(next, start)) break;
      loop.push(next);
      const ways = from.get(`${next}`)!, before = at;
      at = next;
      /* where two walls meet at one corner, stay with the wall we are on */
      next = ways.reduce((best, p) => (turn(before, at, p) > turn(before, at, best) ? p : best));
    }
    loops.push(tidy(loop));
  }
  return loops;
}

/* Leaves out corners on a straight line. Box2D wants four corners or more, so a lone triangle gets one in a side. */
function tidy(loop: Loop): Loop {
  const n = loop.length;
  const out = loop.filter((p, i) => Math.abs(turn(loop[(i + n - 1) % n], p, loop[(i + 1) % n])) > 1e-6);
  if (out.length === 3) out.push([(out[2][0] + out[0][0]) / 2, (out[2][1] + out[0][1]) / 2]);
  return out;
}
