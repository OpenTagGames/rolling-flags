/* The held keys as one number, from a keyboard or from a thumb that drags on the field. */
const KEY = { up: 1, down: 2, left: 4, right: 8, action: 16 };

const CODES = {
  ArrowUp: KEY.up, KeyW: KEY.up, ArrowDown: KEY.down, KeyS: KEY.down, ArrowLeft: KEY.left, KeyA: KEY.left, ArrowRight: KEY.right, KeyD: KEY.right, Space: KEY.action,
};
const DEAD = 12; // pixels a thumb must move before it counts

export function listen(field, action) {
  const down = new Set();
  let thumb, drag = 0, press = 0;

  addEventListener('keydown', (e) => {
    if (!(e.code in CODES) || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('#menu')) return;
    down.add(e.code);
    e.preventDefault();
  });
  addEventListener('keyup', (e) => down.delete(e.code));
  addEventListener('blur', () => down.clear());

  field.addEventListener('pointerdown', (e) => {
    if (thumb) return;
    thumb = { id: e.pointerId, x: e.clientX, y: e.clientY };
    field.setPointerCapture(e.pointerId);
  });
  field.addEventListener('pointermove', (e) => {
    if (e.pointerId !== thumb?.id) return;
    const dx = e.clientX - thumb.x, dy = e.clientY - thumb.y, far = Math.hypot(dx, dy);
    /* eight directions: an axis counts when the thumb is more than an eighth of a turn from the other */
    drag = far < DEAD ? 0 : (dx > far * 0.38 ? KEY.right : dx < far * -0.38 ? KEY.left : 0) | (dy > far * 0.38 ? KEY.down : dy < far * -0.38 ? KEY.up : 0);
    /* the middle follows the thumb, so that turning back is always quick */
    if (far > 60) [thumb.x, thumb.y] = [e.clientX - (dx / far) * 60, e.clientY - (dy / far) * 60];
  });
  const lift = (e) => { if (e.pointerId === thumb?.id) [thumb, drag] = [undefined, 0]; };
  field.addEventListener('pointerup', lift);
  field.addEventListener('pointercancel', lift);
  action.addEventListener('pointerdown', () => (press = KEY.action));
  for (const end of ['pointerup', 'pointerleave', 'pointercancel']) action.addEventListener(end, () => (press = 0));

  return () => [...down].reduce((keys, code) => keys | CODES[code], drag | press);
}
