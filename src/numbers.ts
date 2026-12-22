/* Every number of the game in one place. Lengths are in tiles, speeds in tiles a second, y grows downward.
   Times are in ticks. PHYSICS.md tells where the numbers come from. The ball's weight, bounce and friction are in
   native/flag.c, because Box2D needs them there. */
export const TICKS = 60;
export const RADIUS = 0.475;

export const MOVE = {
  push: 3.75, top: 6.25, // a held key, on each axis by itself
  quickPush: 4.65, // with the quick power-up
  tilePush: 5.55, tileTop: 12.5, // on a tile of your team, without a flag
  quickTilePush: 6.45,
};

export const BOOST = 18.75; // the faster axis leaves a boost at this speed

/* A blast pushes every ball near it straight away: strength in the middle, falling evenly to nothing at reach. */
export const BLAST = {
  bomb: { strength: 27.5, reach: 7 },
  rolling: { strength: 14.1, reach: 4.25 }, // the blast power-up
  pop: { strength: 5.46, reach: 3.5 },
  portal: { strength: 5.44, reach: 4 }, // at the exit, for the balls around it
};

/* The pull of a gravity well is strength / distance². Its middle pops, like a spike. */
export const WELL = { strength: 56.25, reach: 3.5 };

/* How close the middle of a ball must come to the middle of a piece. */
export const TOUCH = { flag: 0.82, spike: 0.82, well: 0.82, boost: 0.835, bomb: 0.84, portal: 0.85, button: 0.695, power: 0.825 };

export const TIME = {
  respawn: 3 * TICKS,
  overtimeRespawn: 3 * TICKS, // added for each time you popped in overtime
  shield: 15, // after a grab nobody can tag you
  boost: 10 * TICKS,
  bomb: 30 * TICKS,
  portalRest: 12, // a ball that came out must be off the exit for so long before it can go in again
  power: 60 * TICKS,
  powerLasts: 20 * TICKS,
  game: 6 * 60 * TICKS,
  over: 6 * TICKS, // the result is shown before the next game
};
export const CAPTURES_TO_WIN = 3;
