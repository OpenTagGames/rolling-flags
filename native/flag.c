/* The bridge between the game and Box2D: worlds that hold walls and balls, nothing else.
   Numbers go in and out through one shared buffer, so the other side needs no knowledge of Box2D.
   Lengths are in tiles, times in seconds, y grows downward. */
#include "box2d/box2d.h"
#include <stdint.h>

#define EXPORT __attribute__((used, visibility("default")))
#define MAX_WORLDS B2_MAX_WORLDS /* set in build.sh */
#define MAX_BALLS 32
#define BUFFER 32768

#define TILES_PER_METER 2.5f
#define RADIUS 0.475f
#define DAMPING 0.5f
#define FRICTION 0.5f
#define BOUNCE 0.2f
#define BOUNCE_FROM 0.5f /* slower hits do not bounce */
#define SMALL_STEPS 4
#define TOUCH (2 * RADIUS + 0.055f) /* Box2D may turn balls back when they are still 0.05 apart */

typedef struct {
  b2WorldId id;
  b2BodyId ball[MAX_BALLS];
  uint32_t touched[MAX_BALLS]; /* for each ball, one bit for every ball it touched in the last tick */
  int used;
} World;

static World worlds[MAX_WORLDS];
static float buffer[BUFFER];

EXPORT float *shared_buffer(void) { return buffer; }

EXPORT int world_new(void) {
  for (int w = 0; w < MAX_WORLDS; w++) {
    if (worlds[w].used) continue;
    b2SetLengthUnitsPerMeter(TILES_PER_METER);
    b2WorldDef def = b2DefaultWorldDef();
    def.gravity = (b2Vec2){0, 0};
    def.restitutionThreshold = BOUNCE_FROM;
    def.enableSleep = false;
    worlds[w] = (World){.id = b2CreateWorld(&def), .used = 1};
    return w;
  }
  return -1;
}

EXPORT void world_free(int w) {
  b2DestroyWorld(worlds[w].id);
  worlds[w].used = 0;
}

/* One closed wall outline. The buffer holds its corners: x, y, x, y ... with the solid side on the left.
   A chain knows the neighbors of each side, so a ball rolls over the joints between tiles without a bump. */
EXPORT void wall_add(int w, int corners) {
  b2BodyDef body = b2DefaultBodyDef();
  b2SurfaceMaterial material = b2DefaultSurfaceMaterial();
  material.friction = FRICTION;
  material.restitution = BOUNCE;
  b2ChainDef chain = b2DefaultChainDef();
  chain.points = (const b2Vec2 *)buffer;
  chain.pointCount = corners;
  chain.isLoop = true;
  chain.materials = &material;
  chain.materialCount = 1;
  b2CreateChain(b2CreateBody(worlds[w].id, &body), &chain);
}

EXPORT void ball_add(int w, int i) {
  b2BodyDef body = b2DefaultBodyDef();
  body.type = b2_dynamicBody;
  body.linearDamping = DAMPING;
  body.angularDamping = DAMPING;
  b2ShapeDef shape = b2DefaultShapeDef();
  shape.density = 1;
  shape.material.friction = FRICTION;
  shape.material.restitution = BOUNCE;
  worlds[w].ball[i] = b2CreateBody(worlds[w].id, &body);
  b2CreateCircleShape(worlds[w].ball[i], &shape, &(b2Circle){{0, 0}, RADIUS});
}

EXPORT void ball_remove(int w, int i) {
  b2DestroyBody(worlds[w].ball[i]);
  worlds[w].ball[i] = b2_nullBodyId;
}

/* A ball in the buffer is six numbers: x, y, speed x, speed y, angle, spin. */
EXPORT void ball_write(int w, int i) {
  b2BodyId b = worlds[w].ball[i];
  b2Body_SetTransform(b, (b2Vec2){buffer[0], buffer[1]}, b2MakeRot(buffer[4]));
  b2Body_SetLinearVelocity(b, (b2Vec2){buffer[2], buffer[3]});
  b2Body_SetAngularVelocity(b, buffer[5]);
}

EXPORT void ball_read(int w, int i) {
  b2BodyId b = worlds[w].ball[i];
  b2Vec2 p = b2Body_GetPosition(b), v = b2Body_GetLinearVelocity(b);
  buffer[0] = p.x;
  buffer[1] = p.y;
  buffer[2] = v.x;
  buffer[3] = v.y;
  buffer[4] = b2Rot_GetAngle(b2Body_GetRotation(b));
  buffer[5] = b2Body_GetAngularVelocity(b);
}

static void note_touches(World *world) {
  for (int a = 0; a < MAX_BALLS; a++) {
    if (B2_IS_NULL(world->ball[a])) continue;
    for (int b = a + 1; b < MAX_BALLS; b++) {
      if (B2_IS_NULL(world->ball[b])) continue;
      if (b2Distance(b2Body_GetPosition(world->ball[a]), b2Body_GetPosition(world->ball[b])) > TOUCH) continue;
      world->touched[a] |= 1u << b;
      world->touched[b] |= 1u << a;
    }
  }
}

/* One tick, in small steps: a boosted ball moves a third of a tile in a tick, and must not be found deep in another. */
EXPORT void world_step(int w, float seconds) {
  for (int i = 0; i < MAX_BALLS; i++) worlds[w].touched[i] = 0;
  for (int s = 0; s < SMALL_STEPS; s++) {
    b2World_Step(worlds[w].id, seconds / SMALL_STEPS, 1);
    note_touches(&worlds[w]);
  }
}

EXPORT uint32_t ball_touched(int w, int i) { return worlds[w].touched[i]; }
