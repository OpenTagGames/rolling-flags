/* The page: the menu, the text over the field, and the loop that runs and draws the game. The game itself is in engine.js. */
import { load, readMap, LocalSession, OnlineSession } from '../engine.js';
import { mapInAddress } from './link.js';
import { MapList, bytes } from './maps.js';
import { PACKS, loadPack } from './packs.js';
import { plain } from './plain.js';
import { camera, draw } from './view.js';
import { listen } from './input.js';
import { play, toggleMute, wakeSound } from './sound.js';

const TICKS = 60, $ = (id) => document.getElementById(id);
const canvas = $('field'), menu = $('menu'), hasServer = document.documentElement.dataset.server === 'yes';
const keys = listen(canvas, $('action'));
let session, look = plain;
const last = new Map(); // where each ball was a tick ago

// Looks

const looks = [...PACKS, ['plain', 'Plain']];
async function wear(id) {
  const [, name] = looks.find(([known]) => known === id) ?? looks[0];
  look = id === 'plain' ? plain : await loadPack(id, name).catch(() => plain);
  $('looks').value = look.id;
  for (const team of [1, 2]) document.documentElement.style.setProperty(`--team${team}`, look.colors[team]);
  try { localStorage.setItem('look', look.id); } catch { /* the browser keeps nothing */ }
}
for (const [id, name] of looks) $('looks').add(new Option(name, id));
$('looks').onchange = () => wear($('looks').value);

// Maps

const maps = new MapList($('maps'), () => show(false));
/* A new game on the chosen map. plays: false shows bots only, behind the menu. */
async function show(plays) {
  const entry = maps.current, file = await maps.read(entry);
  if (entry !== maps.current) return; // another one was chosen in the meantime
  session?.close();
  session = new LocalSession(file, plays);
  if (plays && wantBots) session.setBots(wantBots);
  bots();
  last.clear();
  const about = $('chosen'), from = document.createElement('a');
  about.textContent = `${entry.name} by ${entry.maker}, ${entry.kind}. `;
  if (entry.link) {
    from.href = entry.link;
    from.textContent = 'The original';
    about.append(from);
  }
}
const change = async (choose) => {
  choose();
  await show(menu.hidden).catch(complain);
  if (menu.hidden) say(`${maps.current.name} by ${maps.current.maker}`);
};
$('next').onclick = () => change(() => maps.step(1));
$('random').onclick = () => change(() => maps.random());
$('search').oninput = $('kind').onchange = () => { maps.filter = { words: $('search').value.trim(), kind: $('kind').value }; maps.show(); };

const complain = (error) => say(error.message);
async function bring(map) {
  try {
    maps.add(await map);
    await show(false);
  } catch (error) { complain(error); }
}
async function openFiles(files) {
  const png = files.find((f) => /\.png$/i.test(f.name)), json = files.find((f) => /\.json$/i.test(f.name));
  if (!png) return say('A map needs its PNG file.');
  await bring(readMap(new Uint8Array(await png.arrayBuffer()), (await json?.text()) ?? '{}', png.name.replace(/\.png$/i, '')));
}

// The game on the field

function step() {
  for (const b of session.game.balls.values()) last.set(b.id, { x: b.x + session.offset(b.id).x, y: b.y + session.offset(b.id).y });
  for (const event of session.step(menu.hidden ? keys() : 0)) if (session.me >= 0) tell(event);
}

function tell(event) {
  const me = session.game.balls.get(session.me), mine = event.ball === me?.id, name = session.game.balls.get(event.ball)?.name, team = look.teams[event.team];
  const everywhere = ['grab', 'capture', 'overtime', 'over'].includes(event.kind);
  play(event.kind, me && !everywhere ? Math.hypot(me.x - event.x, me.y - event.y) : 0);
  if (event.kind === 'grab') say(mine ? 'You have the flag. Bring it home.' : `${name} (${team}) has the flag.`);
  if (event.kind === 'capture') say(`${mine ? 'You score' : `${name} scores`} for ${team}.`);
  if (event.kind === 'overtime') say('Overtime. The next capture wins.');
  if (event.kind === 'over') say(`${team} wins.`);
}

let clearAt = 0;
function say(text) {
  $('message').textContent = text;
  clearAt = performance.now() + 3000;
}
const write = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };

let before = 0, owed = 0;
function frame(now) {
  requestAnimationFrame(frame);
  owed = Math.min(owed + ((now - before) / 1000) * TICKS, 6); // after a pause, do not hurry
  before = now;
  if (!session?.game) return;
  for (; owed >= 1; owed--) step();
  const { game } = session, ball = game.balls.get(session.me);
  draw(canvas, look, game, ball, (b) => {
    /* between the last tick and this one, so that the picture is smooth on every screen */
    const off = session.offset(b.id), x = b.x + off.x, y = b.y + off.y, was = last.get(b.id);
    return was && Math.hypot(was.x - x, was.y - y) < 1.5 ? { x: was.x + (x - was.x) * owed, y: was.y + (y - was.y) * owed } : { x, y };
  });
  const left = Math.ceil(Math.max(0, game.endsAt - game.tick) / TICKS);
  write('score1', `${game.score[1]}`);
  write('score2', `${game.score[2]}`);
  write('clock', game.phase === 'overtime' ? 'Overtime' : game.phase === 'over' ? 'Game over' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
  $('action').hidden = !ball?.alive || ball.powers[1] <= game.tick;
  if (now > clearAt) write('message', '');
}

// The buttons over the field: zoom and bots

let wantBots; // how many on each team, kept for the next map
const MOST = 8; // bots on a team
function bots() {
  const alone = session instanceof LocalSession && session.me >= 0;
  $('bots').hidden = !alone;
  if (!alone) return void ($('crew').hidden = true);
  const now = session.bots(), all = now[1] + now[2];
  $('bots').textContent = all ? `Bots: ${now[1]} and ${now[2]}` : 'No bots';
  for (const team of [1, 2]) {
    $(`team${team}`).textContent = look.teams[team];
    $(`many${team}`).textContent = now[team];
    $(`less${team}`).disabled = !now[team];
    $(`more${team}`).disabled = now[team] >= MOST;
  }
  $('none').textContent = all ? 'Take all away' : 'Bring them back';
  $('still').textContent = session.botsOn ? 'Let them stand still' : 'Let them play';
}
function setBots(wanted) { session.setBots((wantBots = wanted)); bots(); }
const add = (team, by) => { const now = session.bots(); now[team] = Math.min(MOST, Math.max(0, now[team] + by)); setBots(now); };
const switchBots = () => { if (!(session instanceof LocalSession) || session.me < 0) return; const now = session.bots(); setBots(now[1] + now[2] ? { 1: 0, 2: 0 } : { 1: 3, 2: 4 }); say(now[1] + now[2] ? 'The bots are gone.' : 'The bots are back.'); };
for (const team of [1, 2]) { $(`less${team}`).onclick = () => add(team, -1); $(`more${team}`).onclick = () => add(team, 1); }
$('none').onclick = switchBots;
$('still').onclick = () => { session.botsOn = !session.botsOn; bots(); };
$('crew').addEventListener('click', () => document.activeElement?.blur()); // the keys belong to the ball
function zoom(by) {
  camera.whole = by === 0 && !camera.whole;
  if (by) camera.zoom = Math.min(2, Math.max(0.3, camera.zoom * by));
  $('whole').setAttribute('aria-pressed', String(camera.whole));
  try { localStorage.setItem('zoom', camera.zoom); } catch { /* the browser keeps nothing */ }
}
try { camera.zoom = Math.min(2, Math.max(0.3, +localStorage.getItem('zoom') || 1)); } catch { /* the browser keeps nothing */ }
for (const [id, press] of [['bots', () => ($('crew').hidden = !$('crew').hidden)], ['out', () => zoom(1 / 1.2)], ['in', () => zoom(1.2)], ['whole', () => zoom(0)]]) $(id).onclick = (e) => { press(); e.currentTarget.blur(); };
let turned = 0;
canvas.addEventListener('wheel', (e) => {
  if (!menu.hidden) return;
  e.preventDefault();
  turned += e.deltaY;
  if (Math.abs(turned) >= 40) { zoom(turned > 0 ? 1 / 1.1 : 1.1); turned = 0; }
}, { passive: false });

// The menu

function showMenu(open) {
  menu.hidden = !open;
  $('open-menu').hidden = $('tools').hidden = open;
  bots();
}
function begin() {
  wakeSound();
  document.activeElement?.blur();
  showMenu(false);
}
$('open-menu').onclick = () => showMenu(true);
$('play').onclick = async () => {
  begin();
  await show(true).catch((error) => { complain(error); showMenu(true); });
};
$('online').onclick = () => {
  wakeSound();
  session?.close();
  last.clear();
  const online = (session = new OnlineSession(location.href.replace(/^http/, 'ws').replace(/#.*/, ''), 'Player', () => {
    last.clear();
    begin();
  }, () => {
    if (session !== online) return;
    say('The server is gone.');
    showMenu(true);
    show(false);
  }));
};
$('files').onchange = () => openFiles([...$('files').files]);
$('by-number').onsubmit = async (e) => {
  e.preventDefault();
  const number = $('number').value;
  bring((async () => readMap(await bytes(`site/${number}.png`), new TextDecoder().decode(await bytes(`site/${number}.json`)), `Map ${number}`))());
};
addEventListener('dragover', (e) => { e.preventDefault(); showMenu(true); menu.classList.add('over'); });
addEventListener('dragleave', () => menu.classList.remove('over'));
addEventListener('drop', (e) => { e.preventDefault(); menu.classList.remove('over'); openFiles([...e.dataTransfer.files]); });
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && session?.me >= 0) return showMenu(menu.hidden);
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || /^(input|select)$/i.test(e.target.tagName)) return;
  const alone = session instanceof LocalSession;
  if (e.code === 'KeyT') wear(looks[(looks.findIndex(([id]) => id === look.id) + 1) % looks.length][0]).then(() => menu.hidden && say(look.name));
  if (e.code === 'KeyN' && alone) change(() => maps.step(1));
  if (e.code === 'KeyR' && alone) change(() => maps.random());
  if (e.code === 'KeyM') say(toggleMute() ? 'Sound is off.' : 'Sound is on.');
  if (e.code === 'KeyB') switchBots();
  if (e.key === '-' || e.key === '_') zoom(1 / 1.2);
  if (e.key === '+' || e.key === '=') zoom(1.2);
  if (e.code === 'KeyV') zoom(0);
});

$('online').hidden = $('by-number').hidden = !hasServer;
$('friends').hidden = $('no-number').hidden = hasServer;
await load();
let worn = null;
try { worn = localStorage.getItem('look'); } catch { /* the browser keeps nothing */ }
await Promise.all([wear(looks.some(([id]) => id === worn) ? worn : looks[0][0]), maps.load()]);
/* a map in the address starts at once, against bots */
async function follow() {
  const found = await mapInAddress().catch(() => { say('The map in this address could not be read.'); return null; });
  $('back').hidden = !found;
  if (!found) return show(false);
  $('back').href = found.back;
  maps.add(found.map);
  await show(true);
  begin();
  say(`${maps.current.name} by ${maps.current.maker}`);
}
const start = () => follow().catch(async (error) => { complain(error); showMenu(true); maps.step(1); await show(false); });
addEventListener('hashchange', start);
await start();
requestAnimationFrame(frame);
