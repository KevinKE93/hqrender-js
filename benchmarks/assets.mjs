import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

// Source credits and licenses are in ASSETS.md. Keep the source revision,
// byte counts and digests together when intentionally changing fixtures.
const revision='6927e3f720516e33929f0361d564a2c075f4b3d2';
const root='https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/'+revision+'/Models/';
const folder=new URL('../dist/assets/',import.meta.url);
const assets=[
  ['WaterBottle',8966700,'b337e526fd6a162013c2984aeec163f5fbb4f717252724dfc3f3458bd51df94b'],
  ['MetalRoughSpheres',11221356,'450c05557b0823a10835e32c05caf77a7b175eba94516555c1c9bb084f563f01']
];

const offline=process.argv.includes('--offline');
if (!offline) await mkdir(folder,{recursive:true});
for (const [name,size,digest] of assets) {
  const file=name+'.glb', target=new URL(file,folder);
  let data, downloaded=false;
  try {
    data=await readFile(target);
  } catch (error) {
    if (error.code!=='ENOENT') throw error;
    if (offline) throw Error(file+' is missing. Run node benchmarks/assets.mjs with network access first.');
    const source=root+name+'/glTF-Binary/'+file;
    const response=await fetch(source,{signal:AbortSignal.timeout(120000)});
    if (!response.ok) throw Error(file+' download failed with HTTP '+response.status);
    data=new Uint8Array(await response.arrayBuffer());
    downloaded=true;
  }
  if (data.byteLength!==size || createHash('sha256').update(data).digest('hex')!==digest)
    throw Error(file+' failed integrity verification. No cached file was replaced.');
  if (downloaded) await writeFile(target,data,{flag:'wx'});
  console.log(file,downloaded?'downloaded':'cached',size,'bytes, SHA-256 verified');
}
