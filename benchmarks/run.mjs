import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { strict as assert } from 'node:assert';
import { summarize } from './reference.mjs';

// Use fresh browser processes and rotate workloads. Report all rounds,
// including slow ones, with one distribution per feature and renderer.
const jobs=['orbit','products','tiles'];
const files={orbit:'orbit',products:'results',tiles:'results'};
const reports={orbit:[],products:[],tiles:[]};
for(let run=0;run<3;run++){
  for(let i=0;i<jobs.length;i++){
    const job=jobs[(i+run)%jobs.length];
    console.log('Pass',run+1,job);
    execFileSync(process.execPath,['benchmarks/'+job+'.mjs'],{stdio:'inherit'});
    reports[job].push(JSON.parse(await readFile('dist/'+job+'/'+files[job]+'.json','utf8')));
  }
}

function merge(paths) {
  const out={};
  for(const key of Object.keys(paths[0])) {
    const rows=paths.map(path=>path[key]);
    const samples=rows.flatMap(row=>row.samples);
    const {submit,frame}=summarize(samples);
    out[key]={submit,frame,runMedians:rows.map(row=>row.frame.median),samples};
  }
  return out;
}
const [orbit]=reports.orbit, [products]=reports.products, [tiles]=reports.tiles;
for(const runs of Object.values(reports)){
  for(const report of runs){
    assert.equal(report.browser,orbit.browser);
    assert.equal(report.baseline,orbit.baseline);
    assert.equal(report.rounds,runs[0].rounds);
  }
  runs[0].runs=runs.length;
}
for(const [i,group] of orbit.results.entries())
  group.results=merge(reports.orbit.map(run=>run.results[i].results));
for(const [model,steps] of Object.entries(products.models)){
  for(const step of Object.keys(steps)){
    steps[step]=merge(reports.products.map(run=>run.models[model][step]));
  }
}
tiles.results=merge(reports.tiles.map(run=>run.results));
for(const job of jobs)
  await writeFile('dist/'+job+'/combined.json',JSON.stringify(reports[job][0])+'\n');
