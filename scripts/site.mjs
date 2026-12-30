import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, writeFile, copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { head, guide, footer, sitemap, robots } from '../site/content.mjs';

const root = new URL('../',import.meta.url);
const out = new URL('dist/site/',root);
const read = file => readFile(new URL(file,root),'utf8');
const write = (file,data) => writeFile(new URL(file,out),data);
const copy = (from,to) => copyFile(new URL(from,root),new URL(to,out));
await mkdir(new URL('assets/',out),{recursive:true});

const result = await build({
  absWorkingDir:fileURLToPath(root), entryPoints:['site/workbench.js'],
  write:false, bundle:true, minify:true, target:'es2022', format:'iife', legalComments:'none',
  define:{'import.meta.url':'undefined'}
});
const js = result.outputFiles[0].text;
const footerCSS = await read('site/footer.css');
const css = await read('site/site.css') + footerCSS;
const html = (await read('site/index.html'))
  .replace('<!-- head -->',head()).replace('<!-- guide -->',guide).replace('<!-- footer -->',footer);
const integrations = (await read('demo/integrations.html'))
  .replace(/<title>.*?<\/title>/,head(true))
  .replace('<header>', '<a class="back" href="./">← HQRender.js Studio</a><header>')
  .replace('</body>',footer + '</body>')
  .replace('</head>',`<style>
    ${footerCSS}
    .back { display:inline-block; margin-top:14px }
    .ecosystem { padding-inline:0; margin-top:40px }
    .ecosystem a { color:#424b57 }
    .ecosystem a:hover { color:#161d22 }
  </style></head>`);

// The standalone demos need inline scripts. Allow only their built contents.
const hashes = [integrations,await read('demo/studio.html')].map(page => {
  const script = page.match(/<script>([\s\S]*?)<\/script>/)[1].replaceAll('\r\n','\n');
  return "'sha256-" + createHash('sha256').update(script).digest('base64') + "'";
});
await Promise.all([
  write('index.html',html),write('integrations.html',integrations),
  write('assets/site.js',js),write('assets/site.css',css),
  write('sitemap.xml',sitemap),write('robots.txt',robots),write('.nojekyll',''),
  copy('site/favicon.svg','favicon.svg'),write('_headers',(await read('site/_headers')).replace('INLINE_SCRIPT_HASHES',hashes.join(' '))),
  copy('llms.txt','llms.txt'),copy('demo/studio.html','studio.html'),
  copy('benchmarks/screenshots/finishes.png','assets/finishes.png')
]);

const coverSource = new URL('site/og-cover.png',root);
const refreshCover = process.argv.includes('--cover') || !existsSync(coverSource);
if (refreshCover) {
  const { chromium } = await import('playwright');
  // Render the actual workbench lens offline, with no HTTP server or remote assets.
  const browser = await chromium.launch({
    channel:process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined),
    args:process.platform === 'linux' ? ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] : []
  });
  try {
    const page = await browser.newPage({offline:true,viewport:{width:1200,height:630},deviceScaleFactor:1});
    const errors = [];
    page.on('pageerror',e => errors.push(e.message));
    page.on('console',msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    const cover = (await read('site/cover.html')).replace('<!-- logo -->',await read('site/favicon.svg'));
    await page.setContent(html.replace(/<link[^>]+>|<img[^>]+>|<script type="module"[^>]*><\/script>/g,'')
      .replace('</head>',() => '<style>' + css + '</style></head>').replace('</body>',cover + '</body>'));
    await page.addScriptTag({content:js});
    await page.evaluate(() => {
      document.querySelector('[data-scene=lens]').click();
      document.querySelector('#quality').value = 'high';
      document.querySelector('#quality').dispatchEvent(new Event('change'));
    });
    await page.waitForFunction(() => document.querySelector('#triangles').textContent === '153,356' ||
      !document.querySelector('#notice').hidden);
    if (errors.length) throw Error(errors.join('\n'));
    await page.screenshot({path:fileURLToPath(coverSource)});
  } finally { await browser.close(); }
}
await copy('site/og-cover.png','og-cover.png');
console.log('dist/site · homepage, integrations, standalone studio, SDK reference and 1200×630 cover');
