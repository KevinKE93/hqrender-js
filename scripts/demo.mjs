import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const license = (await read('LICENSE')).trim();
await mkdir(new URL('demo/', root), { recursive: true });

async function standalone(folder, entry, file) {
  const result = await build({
    absWorkingDir: fileURLToPath(root), entryPoints: [folder + '/' + entry + '.js'],
    define: { 'import.meta.url':'undefined' },
    write: false, bundle: true, minify: true, target: 'es2022', format: 'iife', legalComments: 'none'
  });
  const css = await read(folder + '/' + entry + '.css');
  const template = await read(folder + '/index.html');
  const styleRef = '<link rel="stylesheet" href="./' + entry + '.css">';
  const scriptRef = '<script type="module" src="./' + entry + '.js"></script>';
  if (!template.includes(styleRef) || !template.includes(scriptRef)) throw Error('Unexpected template for ' + file);
  const html = template
    .replace(styleRef, () => '<style>' + css + '</style>')
    .replace(scriptRef, () => '<script>' + result.outputFiles[0].text + '</script>')
    .replace(/<!doctype html>/i, () => '<!doctype html>\n<!-- HQRender.js · ' + license + ' -->');
  await writeFile(new URL('demo/' + file, root), html);
  console.log(file + ' · ' + Buffer.byteLength(html) + ' bytes');
}

await standalone('examples', 'lab', 'hqrender.html');
await standalone('examples/hosts', 'hosts', 'integrations.html');
await standalone('examples/studio', 'studio', 'studio.html');
