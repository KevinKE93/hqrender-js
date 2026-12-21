// An original studio panorama. Values above one preserve bright softboxes
// in rough reflections. Keep this outside the runtime and generate it once.
export function createGallery(width=512) {
  const height=width/2, data=new Float32Array(width*height*3);
  const box=(x,radius,fade)=>Math.min(1,Math.max(0,(radius-Math.abs(x))/fade+.5));
  for (let y=0,i=0;y<height;y++) for (let x=0;x<width;x++) {
    const a=(x+.5)/width*Math.PI*2-Math.PI;
    const b=(.5-(y+.5)/height)*Math.PI;
    const u=a+.27*b;
    const top=box(b-1.03,.14,.14)*box(u,1.74,.9)*3;
    const window=box(u+.91,.51,.12)*box(b-.22,.46,.15)*1.8;
    const cool=box(u-.85,.09,.05)*box(b-.12,.88,.28)*5.4;
    const rim=box(u-2.35,.30,.08)*box(b-.35,.63,.15)*2;
    const edge=box(b+.58,.045,.05)*box(u+.18,1.92,.84)*3.9;
    const back=box(u+2.35,.12,.15)*box(b-.48,.81,.51)*3;
    const floor=.055+.12*Math.exp(-2*(b+1)*(b+1));
    data[i++]=floor+window+top+rim+.45*cool+edge+.55*back;
    data[i++]=floor*1.07+1.04*window+.9*top+.72*rim+.75*cool+.72*edge+.7*back;
    data[i++]=floor*1.26+1.19*window+.78*top+.55*rim+cool+.42*edge+back;
  }
  return {width,height,data};
}
