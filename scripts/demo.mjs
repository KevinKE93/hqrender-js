import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const result = await build({
  absWorkingDir: fileURLToPath(root), entryPoints: ['examples/lab.js'],
  write: false, bundle: true, minify: true, target: 'es2022', format: 'iife', legalComments: 'none'
});
const read = path => readFile(new URL(path, root), 'utf8');
const css = await read('examples/lab.css');
const html = (await read('examples/index.html'))
  .replace('<link rel="stylesheet" href="./lab.css">', () => '<style>' + css + '</style>')
  .replace('<script type="module" src="./lab.js"></script>', () => '<script>' + result.outputFiles[0].text + '</script>');
await mkdir(new URL('demo/', root), { recursive: true });
await writeFile(new URL('demo/hqrender.html', root), html);
console.log('demo/hqrender.html · ' + Buffer.byteLength(html) + ' bytes');
