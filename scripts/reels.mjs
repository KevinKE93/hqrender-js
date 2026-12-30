// Set HQ_TMP to a fresh scratch directory outside the repository. Run from root:
// node scripts/reels.mjs capture-sample   (inspect the ten PNGs for each reel)
// node scripts/reels.mjs capture
// node scripts/reels.mjs movies
// node scripts/reels.mjs webp
// Append lens or watch to run a single reel. Remove scratch frames after review.
// Requires Edge on RX 6900 XT, FFmpeg with libx264 and libwebp_anim, and ffprobe.
// WATCH_DEPLOY may point at another local WatchLab 1.1.0 WebDeploy directory.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const [action,only] = process.argv.slice(2);
const work = resolve(process.env.HQ_TMP || '.');
if (work.startsWith(process.cwd())) throw Error('Set HQ_TMP outside the repository');
function log(...values) {
  console.log(...values);
  appendFileSync(join(work,'reels.log'),JSON.stringify(values)+'\n');
}
process.on('uncaughtExceptionMonitor',err => log(err.stack));
const deploy = resolve(process.env.WATCH_DEPLOY || '../WatchLab/Production/WebDeploy');
const reels = {
  lens:{count:480, sample:[0,60,108,170,220,276,317,372,425,480], crf:18, webp:77, limit:4500000},
  watch:{count:600, sample:[0,110,195,266,323,390,456,514,567,600], crf:19, webp:48, limit:5500000}
};

async function capture(name,{count,sample}) {
  const server = createServer(async (req,res) => {
    const file = req.url === '/' ? 'index.html' : req.url.slice(1);
    const type = {html:'text/html',css:'text/css',js:'text/javascript',svg:'image/svg+xml',bin:'application/octet-stream',wav:'audio/wav'};
    if (file !== 'index.html' && !/^assets\/[\w.-]+$/.test(file)) return res.writeHead(404).end();
    try {
      const bytes = await readFile(join(deploy,file));
      res.writeHead(200,{'Content-Type':type[file.split('.').pop()]});
      res.end(bytes);
    } catch { res.writeHead(404).end(); }
  });
  const script = await build({entryPoints:['scripts/reels-frame.js'],bundle:true,write:false,format:'iife',target:'es2022'});
  const browser = await chromium.launch({channel:'msedge',args:['--use-angle=d3d11','--mute-audio']});
  try {
    const page = await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
    page.on('pageerror',e => console.error(e.message));
    if (name === 'watch') {
      await new Promise(done => server.listen(0,'127.0.0.1',done));
      const origin = 'http://127.0.0.1:'+server.address().port;
      await page.route('**/*',route => route.request().url().startsWith(origin+'/') ? route.continue() : route.abort());
      await page.addInitScript(() => { window.requestAnimationFrame = () => 0; });
      await page.goto(origin);
      await page.waitForFunction(() => document.getElementById('load').hidden,null,{polling:50});
      await page.addStyleTag({content:'#hud,#show {display:none!important}'});
    }
    await page.addScriptTag({content:script.outputFiles[0].text});
    log(name,await page.evaluate(id => window.setupReel(id),name));
    const preview = action === 'capture-sample';
    const frames = preview ? sample : Array.from({length:count},(_,i) => i);
    const start = Date.now();
    let first,previous;
    for (const [index,i] of frames.entries()) {
      const png = Buffer.from(await page.evaluate(f => window.captureFrame(f),i),'base64');
      if (!index) first = png;
      else assert(!png.equals(previous),'Duplicate frame '+i);
      if (i === count) assert(png.equals(first),'Loop endpoints differ');
      previous = png;
      await writeFile(join(work,name+(preview ? '-sample-' : '-')+String(index).padStart(4,'0')+'.png'),png);
      if ((index+1)%120 === 0 || index+1 === frames.length)
        log(name,index+1,'frames',Date.now()-start,'ms');
    }
  } finally { await browser.close(); server.close(); }
}

function ffmpeg(...args) {
  execFileSync('ffmpeg',['-v','error','-xerror','-y','-filter_threads','2','-threads','2',...args.map(String)],
    {windowsHide:true});
}

async function movies(name,{crf,count}) {
  await mkdir('site/media',{recursive:true});
  const mp4 = 'site/media/'+name+'-showcase.mp4';
  const poster = 'site/media/'+name+'-poster.jpg';
  ffmpeg('-framerate',60,'-i',join(work,name+'-%04d.png'),'-frames:v',count,
    '-c:v','libx264','-profile:v','high','-pix_fmt','yuv420p','-preset','slow','-crf',crf,
    '-vf','scale=out_color_matrix=bt709','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
    ...(name === 'watch' ? ['-maxrate','4050k','-bufsize','4400k'] : []),
    '-threads',5,'-movflags','+faststart','-an',mp4);
  ffmpeg('-i',join(work,name+'-0000.png'),'-frames:v',1,'-q:v',1,'-pix_fmt','yuvj444p',poster);
  const info = JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_streams','-of','json',mp4],
    {windowsHide:true})).streams[0];
  assert.deepEqual([info.width,info.height,info.profile,info.pix_fmt,info.avg_frame_rate,+info.nb_read_frames,+info.duration],
    [1280,720,'High','yuv420p','60/1',count,count/60]);
  ffmpeg('-i',mp4,'-f','null','-');
  log(mp4,(await stat(mp4)).size,info.duration,info.avg_frame_rate,info.nb_read_frames,poster,(await stat(poster)).size);
}

async function animation(name,{count,webp,limit}) {
  const output = 'benchmarks/screenshots/'+name+'-demo.webp';
  const scratch = join(work,name+'.webp');
  // Suppress subpixel shimmer in the watch's guilloché before WebP quantization.
  ffmpeg('-framerate',60,'-i',join(work,name+'-%04d.png'),
    '-vf','framestep=2,scale=960:540:flags=bicubic,format=yuv420p'+(name === 'watch' ? ',gblur=sigma=0.52' : ''),
    '-c:v','libwebp_anim','-compression_level',6,'-quality',webp,'-loop',0,'-threads',2,scratch);
  const bytes = await readFile(scratch);
  log(name,'WebP',webp,bytes.length);
  assert(bytes.length <= limit,'WebP exceeds budget');
  // WebP only stores integral milliseconds. Assign every frame its exact
  // interval, including the last, instead of repeating a rounded duration.
  let frames = 0;
  for (let i=12;i<bytes.length;) {
    const type = bytes.toString('ascii',i,i+4);
    const length = bytes.readUInt32LE(i+4);
    if (type === 'ANIM') assert.equal(bytes.readUInt16LE(i+12),0);
    if (type === 'ANMF') {
      const end = Math.round((frames+1)*1000/30);
      bytes.writeUIntLE(end-Math.round(frames*1000/30),i+20,3);
      frames++;
    }
    i += 8+length+(length%2);
  }
  assert.equal(frames,count/2);
  await writeFile(output,bytes);
  ffmpeg('-i',output,'-f','null','-');
}

if (only && !Object.hasOwn(reels,only)) throw Error('Unknown reel');
for (const [name,config] of Object.entries(reels)) {
  if (only && only !== name) continue;
  if (action === 'capture' || action === 'capture-sample') await capture(name,config);
  else if (action === 'movies') await movies(name,config);
  else if (action === 'webp') await animation(name,config);
  else throw Error('Unknown action');
}
