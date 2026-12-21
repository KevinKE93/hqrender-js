// The outer shell is split into twenty removable, bevelled enamel tiles.
// A face uses its own planar XY basis with +Y pointing to one of its vertices.
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const add = (a,b) => a.map((x,i) => x+b[i]);
const mul = (a,s) => a.map(x => x*s);
const cross = ([a,b,c],[x,y,z]) => [b*z-c*y, c*x-a*z, a*y-b*x];
const unit = a => mul(a, 1 / Math.hypot(...a));
const TAU = Math.PI*2;
const polar = (r,a,z=0) => [r*Math.cos(a),r*Math.sin(a),z];

function faces() {
  const phi = (1+Math.sqrt(5))/2;
  const vertices = [];
  for (const a of [-1,1]) for (const b of [-phi,phi]) {
    vertices.push([0,a,b],[a,b,0],[b,0,a]);
  }
  const triangles = [];
  for (const [i,a] of vertices.entries()) {
    for (let j=i+1; j<vertices.length; j++) for (let k=j+1; k<vertices.length; k++) {
      const b=vertices[j], c=vertices[k];
      if ([dot(a,b),dot(a,c),dot(b,c)].every(d => Math.abs(d-phi)<1e-6)) {
        triangles.push([a,b,c]);
      }
    }
  }
  // Align the first face to the camera before assigning opposite pairs.
  const [v,b,c] = triangles[0];
  const z=unit(add(v,add(b,c))), x=unit(cross(v,z)), y=cross(z,x);
  const transform = p => [dot(p,x),dot(p,y),dot(p,z)];
  const tiles = triangles.map(t => {
    const corners=t.map(transform);
    const normal=unit(add(corners[0],add(corners[1],corners[2])));
    const top=corners.reduce((a,b) => a[1]>b[1] ? a : b);
    const right=unit(cross(top,normal));
    return {normal,right,up:cross(normal,right)};
  });
  const visible = tiles.filter(f => f.normal[2]>0);
  visible.sort((a,b) => Math.round((b.normal[2]-a.normal[2])*100)
    || Math.atan2(a.normal[1],a.normal[0])-Math.atan2(b.normal[1],b.normal[0]));
  const numbers=[20,2,8,14,16,11,18,9,4,6];
  visible.forEach((f,i) => {
    f.number=numbers[i];
    tiles.find(t => dot(t.normal,f.normal)<-.9999).number=21-f.number;
  });
  return tiles;
}

function batch(id,material) {
  const pos=[],norm=[],idx=[];
  function polygon(...points) {
    const [a,b]=points, d=points[points.length-1], first=pos.length/3;
    const n=unit(cross(add(b,mul(a,-1)),add(d,mul(a,-1))));
    for (const point of points) { pos.push(...point); norm.push(...n); }
    for (let i=2;i<points.length;i++) idx.push(first,first+i-1,first+i);
  }
  function finish() {
    return {id,material,positions:new Float32Array(pos),normals:new Float32Array(norm),indices:new Uint16Array(idx)};
  }
  return {polygon,finish};
}

// A rounded triangle described by the sharp corner radius and fillet radius.
function outline(r,fillet,z) {
  const points=[];
  for (let j=0;j<3;j++) {
    const a=Math.PI/2+j*TAU/3;
    const origin=polar(r-2*fillet,a,z);
    for (let i=-4;i<=4;i++) points.push(add(origin,polar(fillet,a+i*TAU/24)));
  }
  return points;
}

function bridge(surface,outer,inner) {
  for (let j=0;j<outer.length;j++) {
    const k=(j+1)%outer.length;
    surface(outer[j],outer[k],inner[k],inner[j]);
  }
}

// These hand-drawn centre lines describe the raised numerals. Repeating the
// initial point closes a loop; separate strokes form the crossbars.
const digits = [
  [[[0,1],[.9,0],[3.1,0],[4,1],[4,6],[3.1,7],[.9,7],[0,6],[0,1]]],
  [[[.4,5.5],[2.1,7],[2.1,0]],[[.2,0],[4,0]]],
  [[[0,5.7],[1,7],[3,7],[4,6],[4,4.8],[0,1],[0,0],[4.35,0]]],
  [[[0,6],[1,7],[3,7],[4,6],[4,4.6],[3,3.6],[1.6,3.6]],[[3,3.6],[4,2.6],[4,1],[3,0],[1,0],[0,1]]],
  [[[3.3,0],[3.3,7]],[[3.3,6.8],[0,2.72],[0,1.67],[4.44,1.67]]],
  [[[4,7],[.1,7],[.1,3.9],[3,3.9],[4,2.9],[4,1],[3,0],[.9,0],[0,1]]],
  [[[3.65,7],[2.1,7],[0,4.45],[0,1],[1,0],[3,0],[4,1],[4,3],[3,4],[.4,4]]],
  [[[-.2,7],[4,7],[1.2,0]]],
  [[[1,3.55],[0,4.6],[0,6],[1,7],[3,7],[4,6],[4,4.6],[3,3.55],[1,3.55],[0,2.55],[0,1],[1,0],[3,0],[4,1],[4,2.55],[3,3.55]]],
  [[[.35,0],[2,0],[4,2.55],[4,6],[3,7],[1,7],[0,6],[0,4],[1,3],[3.65,3]]]
];

function numberMark(number, surface) {
  const chars = String(number);
  const s=chars.length===1 ? 1.2 : 1.03;
  for (let i=0;i<chars.length;i++) {
    const offset=(i-(chars.length-1)/2)*6.1;
    for (const path of digits[+chars[i]]) {
      const closed=path[0][0]===path.at(-1)[0] && path[0][1]===path.at(-1)[1];
      const normals=path.slice(1).map(([x,y],j) => unit([path[j][1]-y,x-path[j][0],0]));
      const sections=path.map(([x,y],j) => {
        const a=normals[j-1] ?? (closed?normals.at(-1):normals[0]);
        const b=normals[j] ?? (closed?normals[0]:a);
        const m=mul(add(a,b),1/(1+dot(a,b)));
        const point=(k,z)=>[(x-2+offset+k*m[0])*s,(y-3.5+k*m[1])*s-1.6,z];
        return [point(-.54,.04),point(-.41,.24),point(.41,.24),point(.54,.04)];
      });
      for (let j=1;j<sections.length;j++) {
        const a=sections[j-1], b=sections[j];
        for (let k=0;k<3;k++) surface(a[k],b[k],b[k+1],a[k+1]);
      }
      if (!closed) {
        surface(...sections[0]);
        surface(...sections.at(-1).slice().reverse());
      }
    }
  }
}

function star(mark,gem,theta,major) {
  const axis=polar(1,theta), across=polar(1,theta+TAU/4);
  const point=(x,y,z)=>add(add(mul(axis,9.55+y),mul(across,x)),[0,0,z]);
  const stylus=(f,z)=>[
    point(0,major*2*f,z),point(-.5*f,.5*f,z),point(-1.49*f,0,z),point(-.5*f,-.5*f,z),
    point(0,-major*2*f,z),point(.5*f,-.5*f,z),point(1.49*f,0,z),point(.5*f,.5*f,z)
  ];
  const base=stylus(1,.015).reverse(),top=stylus(.72,.21).reverse();
  bridge(mark,base,top);
  for(let i=0;i<8;i++) gem(top[i],top[(i+1)%8],point(0,0,.69));
}

export function createDie() {
  const materials={
    shell:{ color:[.006,.051,.142],metalness:.55,roughness:.235 },
    gold:{ color:[.94,.52,.13],metalness:.93,roughness:.22 },
    gilding:{ color:[1,.62,.205],metalness:1,roughness:.22,finish:'polished' },
    crystal:{ color:[.014,.49,.61],metalness:.77,roughness:.12,finish:'polished' },
    core:{ color:[.015,.21,.32],metalness:.8,roughness:.12 }
  };
  const parts=[],petals=[];
  const heart=batch('heart','core'), veins=batch('veins','gold');
  for (const {normal,right,up,number} of faces()) {
    const groups=new Map();
    const xyz=([x,y,z])=>add(add(mul(right,x),mul(up,y)),mul(normal,20.65+z));
    function surface(mat) {
      const pack=batch('face-'+number+'-'+mat,mat);
      groups.set(mat,pack);
      return (...points)=>pack.polygon(...points.map(xyz));
    }
    const enamel=surface('shell'), rim=surface('gold'), ink=surface('gilding'), gem=surface('crystal');
    // The underside narrows towards the centre, leaving adjacent plates clear.
    const rear=outline(13.48,.43,-2.55);
    const side=outline(15.22,.56,-.54);
    const shoulder=outline(15.48,.62,-.23);
    const lip=outline(14.84,.66,.135);
    const line=outline(14.36,.67,.135);
    const bed=outline(13.84,.68,-.08);
    const inset=outline(13.16,.68,0);
    bridge(enamel,rear,side);
    bridge(rim,side,shoulder);
    bridge(rim,shoulder,lip);
    bridge(ink,lip,line);
    bridge(rim,line,bed);
    bridge(enamel,bed,inset);
    for (let i=0;i<rear.length;i++) {
      const j=(i+1)%rear.length;
      enamel(rear[j],rear[i],[0,0,-2.55]);
      enamel(inset[i],inset[j],[0,0,0]);
    }
    // Inlay on the reverse is visible through the openings during separation.
    const reverse=points=>points.map(([x,y,z])=>[x,y,-2.55-z]).reverse();
    const backLine=reverse(outline(11.44,.60,.016));
    bridge(ink,backLine,reverse(outline(10.98,.60,.016)));
    const compass=Array.from({length:12},(_,i) =>
      polar(i%2 ? 1.41 : i%4 ? 3.94 : 5.05,TAU*(i/12+.25),.015));
    const tips=reverse(compass);
    const crown=reverse(compass.map(([x,y])=>[x*.72,y*.72,.17]));
    bridge(ink,tips,crown);
    for (let i=0;i<12;i++) gem(crown[i],crown[(i+1)%12],[0,0,-2.99]);
    numberMark(number,ink);
    if (number===6 || number===9) {
      ink([3.58,-5.42,.025],[4.08,-4.92,.025],[3.58,-4.42,.025],[3.08,-4.92,.025]);
    }
    for (let j=0;j<3;j++) star(ink,gem,TAU*(.25+j/3),j===0?1.13:.78);
    for (const g of groups.values()) {
      const part=g.finish();
      parts.push(part);
      petals.push({id:part.id,normal});
    }
    // A second, faceted stone is revealed only when the shells separate.
    const ring = Array.from({length:3},(_,j)=>mul(xyz(polar(15.59,TAU*(.25+j/3))),.456));
    const inner = ring.map(p=>add(mul(p,.895),mul(normal,1.27)));
    bridge(veins.polygon,ring,inner);
    for (let i=0;i<3;i++) heart.polygon(inner[i],inner[(i+1)%3],mul(normal,11.94));
  }
  parts.push(heart.finish(),veins.finish());
  function pose(progress,time=0) {
    const state={heart:{position:[0,0,0]},veins:{position:[0,0,0]}};
    for (const {id,normal} of petals) {
      const lag=.10*(1-normal[2]);
      const x=Math.max(0,Math.min(1,(progress-lag)/(1-lag)));
      const travel=x*x*(3-2*x)*(22+.32*Math.sin(time+normal[1]*3));
      state[id]={position:mul(normal,travel)};
    }
    return state;
  }
  function camera(progress) {
    const t=progress*progress*(3-2*progress);
    return {target:[0,0,0],yaw:13+13*t,pitch:10+6*t,roll:-7+6*t,fov:27,distance:111+96*t};
  }
  return {scene:{parts,materials},pose,camera};
}
