import { build } from 'esbuild';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = new URL('../',import.meta.url);
const dir = fileURLToPath(root);
const license = (await readFile(new URL('LICENSE',root),'utf8')).trim();
const {version} = JSON.parse(await readFile(new URL('package.json',root),'utf8'));
const modules = ['index','viewer','capture','export','io','glb','formats','codec','hdr'];
const contents = modules.map(name => 'export * from "./src/'+name+'.js";').join('\n');
await mkdir(new URL('dist/',root),{recursive:true});

async function emit(name, options) {
  const result = await build({
    ...options, absWorkingDir:dir, bundle:true, minify:true, write:false,
    format:'esm', target:'es2022', legalComments:'none',
    banner:{js:'/*! HQRender.js '+version+'\n'+license+'\n*/'}
  });
  const bytes = result.outputFiles[0].contents;
  await writeFile(new URL('dist/'+name,root),bytes);
  console.log(name,{bytes:bytes.byteLength,gzip:gzipSync(bytes,{level:9}).length});
}
await emit('hqrender.js',{stdin:{contents,resolveDir:dir}});
await emit('decode.worker.js',{entryPoints:['src/decode.worker.js']});
