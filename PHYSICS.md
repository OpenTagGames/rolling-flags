# How the balls move

The game wants to feel like the classic flag game that this kind of map comes from. This page says which part does what, where the numbers come from, and how well they fit.

## Who does what

**Box2D v3** (`native/flag.c`) does everything between solid things: a ball against a wall, a ball against a ball, friction, spin, bounce, and the slowing down of a free ball. Walls are closed chains around whole groups of tiles. A chain knows its next side, so a ball does not catch on the joint between two tiles.

**The game** (`src/physics.ts`, about 60 lines) changes a ball's speed before each tick: keys, boosts, blasts and gravity wells.

There are 60 ticks in a second. Each tick is four small Box2D steps. A boosted ball moves a third of a tile in a tick, and two of them that meet would otherwise be deep inside each other before anything notices.

## The numbers

One tile is 0.4 meters for Box2D. All numbers here are in tiles and seconds.

| What | Number | Test in `test/physics.test.ts` |
|---|---|---|
| Radius of a ball | 0.475 | all |
| Push of a held key, on each axis | 3.75 a second | roll |
| Top speed by keys, on each axis | 6.25 | roll |
| Speed lost while rolling | half of it a second, all the time (39% after one second) | roll |
| On a tile of your team | push 5.55, top 12.5 | team tiles |
| Boost | the faster axis is set to 18.75 | boost |
| Bounce from a wall or a ball | 20% of the speed, nothing below 0.5 | bounce |
| Friction | 0.5 | bounce |
| Bomb | 27.5 in the middle, evenly down to 0 at 7 tiles | bomb |
| Blast power-up | 14.1, down to 0 at 4.25 tiles | power-ups |
| A pop pushes the balls around | 5.46, down to 0 at 3.5 tiles | |
| Coming out of a portal pushes them | 5.44, down to 0 at 4 tiles | |
| Gravity well | 56.25 / distance², up to 3.5 tiles, the middle pops | gravity well |

## Where they come from

The community of the classic game has measured its physics for years and published the results, in meters and ticks. These numbers are those, turned into tiles and seconds.

They were then laid beside the way of balls in recorded games. A small program with one ball and these numbers (only its boosts were stronger on team tiles) followed 18,549 pieces of flight from such records, each from the same start and with the same keys. Half of the flights without a wall ended less than 0.20 tiles from the recorded ball, and half of those with a wall less than 0.13. One flight in ten was more than 2.4 tiles off, or 2.9 with a wall. Other balls in the way are a likely reason, but nobody has tested that.

That comparison was made with the small program and not with this game. What ties the two together are the tests: they measure each number in the running game.

## What is different on purpose

- The classic game uses an older Box2D. Version 3 solves contacts in another way, so a hit between three balls at once will not end the same to the last digit.
- A gravity well of the classic game reaches 6.5 tiles and does not pop. This one reaches 3.5 tiles and pops in the middle, because a ball could otherwise hang in it for good.

## Online play

The server decides everything. A page moves its own ball at once, and when news comes it goes back to what the server says and plays its own newest keys again. Both run the same code and the same WebAssembly, so most of the time nothing has to be corrected.
