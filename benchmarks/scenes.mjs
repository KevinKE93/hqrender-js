import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { merge } from './statistics.mjs';

const jobs=['game','spheres'];
const runs={game:[],spheres:[]};
for(let i=0;i<3;i++) {
  for(const name of (i%2 ? [...jobs].reverse() : jobs)) {
    execFileSync(process.execPath,['benchmarks/'+name+'.mjs'],{stdio:'inherit'});
    const report=JSON.parse(await readFile('dist/'+name+'/results.json','utf8'));
    assert.equal(report.smoke,false);
    runs[name].push(report);
  }
}

for(const name of jobs) {
  const all=runs[name], first=all[0];
  for(const run of all) {
    for(const key of ['frames','rounds','browser','width','height'])assert.equal(run[key],first[key]);
  }
  if(name==='game') {
    for(const [load,data] of Object.entries(first.loads)) {
      const source=all.map(run=>run.loads[load]);
      for(const row of source) {
        assert.equal(row.parts,data.parts);
        assert.equal(row.triangles,data.triangles);
        assert.equal(row.moving,data.moving);
      }
      data.results=merge(source.map(row=>row.results));
    }
  } else {
    for(const [key,data] of Object.entries(first.measurements)) {
      const source=all.map(run=>run.measurements[key]);
      for(const row of source) assert.equal(row.triangles,data.triangles);
      Object.assign(data,merge(source.map(({current,three})=>({current,three}))));
    }
  }
  first.runs=all.length;
  await writeFile('dist/'+name+'/combined.json',JSON.stringify(first)+'\n');
}
