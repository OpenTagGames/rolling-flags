/* The list of maps: cards with a small picture, the search, and which map is chosen. */
import { readMap } from '../engine.js';
import { smallMap } from './ground.js';

const RED = '#ff6b6b', BLUE = '#6fa8ff', YELLOW = '#f2d14b';
const COLORS = { floor: '#59626f', wall: '#20252d', marks: { R: RED, B: BLUE, Y: YELLOW, '[': '#8a4a4a', ']': '#4a5f8a', '(': '#7d6163', ')': '#616b80', o: '#d8c15a', m: RED, n: BLUE, '@': '#e5484d', '*': '#eef1f5', g: '#5fae74', p: '#b08cff', u: '#b08cff', v: '#b08cff', '%': '#7bd88f', G: '#000' } };
const TITLES = { now: 'In the rotation, end of 2026', classic: 'Well known from earlier years', ours: 'Made for this project', own: 'Opened by you' };

export const bytes = async (address) => {
  const answer = await fetch(address);
  if (!answer.ok) throw new Error('This map could not be loaded.');
  return new Uint8Array(await answer.arrayBuffer());
};
const text = async (address) => new TextDecoder().decode(await bytes(address));

export class MapList {
  /* chosen: called with the entry when a card is pressed */
  constructor(box, chosen) {
    this.box = box;
    this.chosen = chosen;
    this.entries = [];
    this.at = 0;
    this.filter = { words: '', kind: '' };
    /* a small picture is made when its card comes into view */
    this.seen = new IntersectionObserver((cards) => {
      for (const { isIntersecting, target } of cards) if (isIntersecting) { this.seen.unobserve(target); this.picture(target); }
    }, { root: null, rootMargin: '200px' });
  }
  async load() {
    this.entries = JSON.parse(await text('maps/list.json'));
    this.show();
  }
  get current() { return this.entries[this.at]; }

  /* the map of an entry, ready to play */
  async read(entry) {
    entry.map ??= await readMap(await bytes(`maps/${entry.file}.png`), await text(`maps/${entry.file}.json`), entry.name);
    return { ...entry.map, name: entry.name };
  }
  add(map) {
    this.entries.unshift({ name: map.name, maker: map.json.info?.author || 'unknown', kind: map.tiles.includes('Y') ? 'neutral flag' : 'two flags', when: 'own', map });
    this.at = 0;
    this.show();
  }

  /* the maps that fit the search */
  get fitting() {
    const words = this.filter.words.toLowerCase();
    return this.entries.filter((m) => (!this.filter.kind || m.kind === this.filter.kind) && `${m.name} ${m.maker}`.toLowerCase().includes(words));
  }
  step(by) {
    const list = this.fitting.length ? this.fitting : this.entries, at = list.indexOf(this.current);
    this.choose(list[(at + by + list.length) % list.length]);
  }
  random() {
    const list = (this.fitting.length > 1 ? this.fitting : this.entries).filter((m) => m !== this.current);
    this.choose(list[Math.floor(Math.random() * list.length)]);
  }
  choose(entry) {
    this.at = this.entries.indexOf(entry);
    for (const card of this.box.querySelectorAll('.map')) card.setAttribute('aria-pressed', card.entry === entry);
  }

  show() {
    this.box.replaceChildren();
    for (const [when, title] of Object.entries(TITLES).sort(([a], [b]) => (b === 'own') - (a === 'own'))) {
      const list = this.fitting.filter((m) => m.when === when);
      if (!list.length) continue;
      const head = document.createElement('h2');
      head.textContent = title;
      this.box.append(head, ...list.map((entry) => this.card(entry)));
    }
    if (!this.fitting.length) this.box.textContent = 'No map has that name or maker.';
  }
  card(entry) {
    const card = document.createElement('button'), name = document.createElement('b'), maker = document.createElement('small');
    card.type = 'button';
    card.className = 'map';
    card.entry = entry;
    card.setAttribute('aria-pressed', entry === this.current);
    name.textContent = entry.name;
    maker.textContent = `by ${entry.maker}`;
    card.title = `${entry.name} by ${entry.maker}, ${entry.kind}`;
    card.append(document.createElement('i'), name, maker);
    card.onclick = () => { this.choose(entry); this.chosen(entry); };
    this.seen.observe(card);
    return card;
  }
  async picture(card) {
    const map = await this.read(card.entry).catch(() => null);
    if (map) card.firstChild.replaceWith(smallMap(map, 5, COLORS));
  }
}
