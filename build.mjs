/* Makes docs/engine.js, the game as one file for the page: npm run build. The rest of docs/ is written by hand. */
import { build } from 'esbuild';

await build({ entryPoints: ['src/engine.ts'], outfile: 'docs/engine.js', bundle: true, minify: true, format: 'esm', target: 'es2022', legalComments: 'none' });
