import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { resolve, join, dirname, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const run = (args,cwd) => execFileSync(process.execPath,args,{cwd, encoding:'utf8'});
const npm = (args,cwd) => run([process.env.npm_execpath,...args,'--ignore-scripts','--no-audit','--no-fund'],cwd);
const dist = resolve('dist');
await mkdir(dist,{recursive:true});
const [pkg] = JSON.parse(npm(['pack','--pack-destination',dist,'--json']));
const pkgId = 'hqrender-js';
assert.equal(pkg.name,pkgId);
assert(pkg.files.every(f => ['LICENSE','package.json','README.md','llms.txt'].includes(f.path) ||
  /^src\/[a-z.]+\.(js|d\.ts)$/.test(f.path)), 'Unexpected package content');
// The registry selected the localized readme when both matched README.*.
assert.deepEqual(pkg.files.filter(f=>/^readme/i.test(f.path)).map(f=>f.path),['README.md']);
const readme=await readFile('README.md','utf8');
assert(readme.includes('README-zh-CN.md'));
for(const [,url] of readme.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g))
  assert(url.startsWith('https://raw.githubusercontent.com/'),'Use absolute image URLs on npm');
const temp = resolve(tmpdir());
const app = await mkdtemp(join(temp,'hqrender-consumer-'));
try {
  await writeFile(join(app,'package.json'),JSON.stringify({type:'module',private:true}));
  npm(['install','--offline','--no-package-lock',join(dist,pkg.filename)],app);
  const reference = await readFile(join(app,'node_modules',pkgId,'llms.txt'),'utf8');
  assert.equal(reference,await readFile('llms.txt','utf8'));
  assert(readme.includes('node_modules/hqrender-js/llms.txt'));
  await copyFile('test/api.ts',join(app,'api.ts'));
  await copyFile('test/profile.ts',join(app,'profile.ts'));
  run([require.resolve('typescript/bin/tsc'),'--strict','--noEmit','--module','NodeNext',
    '--target','ES2022','--lib','ES2022,DOM','api.ts','profile.ts'],app);
  const imports = ['','/glb','/codec','/hdr','/io','/formats','/export','/capture','/viewer'].map(path => pkgId+path);
  run(['--input-type=module','-e','for(const id of '+JSON.stringify(imports)+') await import(id)'],app);
  console.log(pkg.filename,pkg.size,'bytes. Isolated npm install, imports and strict TypeScript passed.');
  await checkBrowser(app,join(app,'node_modules',pkgId,'src'));
} finally {
  if (dirname(app)===temp && basename(app).startsWith('hqrender-consumer-'))
    await rm(app,{recursive:true,force:true,maxRetries:3});
}

async function checkBrowser(app,installed) {
  // Expose only the shipped modules and a synthetic mesh on an ephemeral loopback port.
  const files = new Map();
  for (const name of await readdir(installed))
    if (name.endsWith('.js')) files.set('/pkg/'+name,await readFile(join(installed,name)));
  for (const name of ['hqrender.js','decode.worker.js'])
    files.set('/esm/'+name,await readFile(join(dist,name)));
  const bundle = await build({
    stdin:{resolveDir:app,contents:`
      export {createViewer} from 'hqrender-js/viewer';
      export {encodeGLB} from 'hqrender-js/export';
    `},
    bundle:true, write:false, format:'esm', target:'es2022'
  });
  files.set('/app/bundle.js',bundle.outputFiles[0].contents);
  files.set('/app/decode.worker.js',files.get('/esm/decode.worker.js'));
  const docs = await readFile('docs/VIEWER.md','utf8');
  const pageSource = docs.split('```html\n')[1].split('```')[0];
  const workers = [];
  const server = createServer((req,res) => {
    if (req.url==='/') return res.writeHead(200,{'Content-Type':'text/html'}).end(
      '<!doctype html><canvas style="width:192px;height:128px"></canvas>');
    if (req.url==='/esm/starter.html') return res.writeHead(200,{'Content-Type':'text/html'}).end(pageSource);
    if (req.url==='/part.obj') return res.writeHead(200,{'Content-Type':'text/plain'}).end(
      'v -1 -1 0\nv 1 -1 0\nv 0 1 0\nf 1 2 3\n');
    if (!files.has(req.url)) return res.writeHead(404).end();
    if (req.url.endsWith('/decode.worker.js')) workers.push(req.url);
    res.writeHead(200,{'Content-Type':'text/javascript'}).end(files.get(req.url));
  });
  let browser;
  try {
    server.listen(0,'localhost');
    await once(server,'listening');
    const origin = 'http://localhost:'+server.address().port;
    browser = await chromium.launch({
      channel:process.env.BROWSER_CHANNEL || (process.platform==='win32'?'msedge':undefined),
      args:['--enable-webgl']
    });
    const page = await browser.newPage({serviceWorkers:'block'});
    await page.route('**/*',r => new URL(r.request().url()).origin===origin ? r.continue() : r.abort());
    for (const path of ['/pkg/viewer.js','/esm/hqrender.js','/app/bundle.js']) {
      await page.goto(origin);
      const result = await page.evaluate(async path => {
        const sdk = await import(path);
        const view = sdk.createViewer(document.querySelector('canvas'),{worker:true});
        try {
          const model = await view.load('/part.obj',{signal:AbortSignal.timeout(10000)});
          const pixels = view.pixels({background:'transparent'});
          const png = await view.capture({width:128});
          const writer = sdk.encodeGLB ? sdk : await import('/pkg/export.js');
          const glb = await writer.encodeGLB(view.studio.getScene());
          const copy = await view.load(glb.bytes,{worker:false});
          return [model.format,model.warnings.some(w=>/worker/i.test(w)),
            pixels.data[4*(96+64*192)+3],png.type,copy.format,view.render().triangles];
        } finally { view.dispose(); }
      },path);
      assert.deepEqual(result,['obj',false,255,'image/png','glb',1]);
    }
    assert.deepEqual(workers,['/pkg/decode.worker.js','/esm/decode.worker.js','/app/decode.worker.js']);
    await page.goto(origin+'/esm/starter.html');
    await page.setInputFiles('#pick',{name:'mesh.obj',mimeType:'text/plain',
      buffer:Buffer.from('v -1 -1 0\nv 1 -1 0\nv 0 1 0\nf 1 2 3\n')});
    const [file] = await Promise.all([page.waitForEvent('download',{timeout:12000}),page.click('#save',{timeout:12000})]);
    assert.equal(file.suggestedFilename(),'product.png');
    const bytes = await readFile(await file.path());
    assert.equal(bytes.readUInt32BE(16),1600);
    console.log('The HTML quick start in docs/VIEWER.md opened a file and exported a PNG.');
    console.log('Installed, bundled and standalone ESM passed URL, default worker, pixel, PNG and GLB checks.');
  } finally {
    await browser?.close();
    server.close();
    server.closeAllConnections();
  }
}
