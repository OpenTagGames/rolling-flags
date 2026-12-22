/* A map in the address: the page after #map= holds a whole map, packed small (JSON, raw deflate, base64url), so no server
   is needed. The map finder makes such links. Everything in it is checked, for anybody can write an address. */
const LIMIT = 4e6, SIDE = 1000, TILES = /^[ .#7913RBY[\]rbomnpuv%*@Gxg()=]*$/;

export async function mapInAddress(hash = location.hash) {
  const packed = /^#map=([\w-]+)$/.exec(hash)?.[1];
  if (!packed) return null;
  const raw = Uint8Array.from(atob(packed.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
  const reader = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), letters = new TextDecoder();
  let text = '', size = 0;
  for (let part; !(part = await reader.read()).done;) {
    size += part.value.length;
    if (size > LIMIT) { reader.cancel(); throw new Error('too large'); }
    text += letters.decode(part.value, { stream: true });
  }
  const { name, maker, number, width, height, tiles, json } = JSON.parse(text);
  const good = [width, height].every((side) => Number.isInteger(side) && side > 0 && side <= SIDE) && typeof tiles === 'string' && tiles.length === width * height && TILES.test(tiles);
  if (!good || typeof json !== 'object' || json === null || Array.isArray(json)) throw new Error('not a map');
  const back = 'https://opentaggames.github.io/map-finder/';
  return {
    map: { name: String(name || 'Unnamed map').slice(0, 60), width, height, tiles, json: { ...json, info: { author: String(maker || 'unknown').slice(0, 60) } } },
    back: Number.isInteger(number) ? `${back}#q=${number}` : back,
  };
}
