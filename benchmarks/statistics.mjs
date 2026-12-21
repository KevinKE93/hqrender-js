export function summarize(samples) {
  const stats=column=>{
    const times=samples.map(sample=>sample[column]).sort((a,b)=>a-b);
    const n=times.length;
    return {median:(times[(n-1)>>1]+times[n>>1])/2,p95:times[Math.ceil(n*.95)-1]};
  };
  return {submit:stats(0),frame:stats(1),samples};
}

export function merge(paths) {
  const out={};
  for(const key of Object.keys(paths[0])) {
    const rows=paths.map(path=>path[key]);
    const samples=rows.flatMap(row=>row.samples);
    const {submit,frame}=summarize(samples);
    out[key]={submit,frame,runMedians:rows.map(row=>row.frame.median),samples};
  }
  return out;
}
