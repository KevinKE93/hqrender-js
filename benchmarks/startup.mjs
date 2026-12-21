import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

// Cover each order position once per browser process. Retain slow runs too.
const dir='dist/comparison/';
const passes=[];
for(let i=0;i<3;i++){
  execFileSync(process.execPath,['benchmarks/compare.mjs'],{stdio:'inherit'});
  const report=JSON.parse(await readFile(dir+'results.json','utf8'));
  assert.equal(report.meta.runs,6);
  assert.equal(Object.keys(report.results).length,6);
  passes.push(report);
}
const {meta,results}=passes[0];
for(const pass of passes)assert.deepEqual(pass.meta,meta);
meta.processes=passes.length;
meta.runs*=passes.length;
for (const [id,row] of Object.entries(results)) {
  const runs=passes.map(p=>p.results[id]);
  for(const trial of runs) {
    assert.deepEqual(trial.versions,row.versions);
    assert.equal(trial.gzip,row.gzip);
    assert.equal(trial.samples.length,6);
  }
  row.runMedians=runs.map(trial=>trial.medianMs);
  row.samples=runs.flatMap(trial=>trial.samples);
  const sorted=row.samples.map(s=>s.readyMs).sort((a,b)=>a-b);
  row.medianMs=+((sorted[8]+sorted[9])/2).toFixed(1);
  console.log(id,row.gzip,row.medianMs,row.runMedians);
}
await writeFile(dir+'combined.json',JSON.stringify({meta,results},null,2)+'\n');
