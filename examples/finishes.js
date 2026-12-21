// Original desktop loudspeaker. Dimensions are in millimetres, with the
// drivers facing +Z. Keep the mechanism intact behind every enclosure.
const { cos,sin,hypot,PI } = Math;
const circle = 2*PI;

function mesh(material) {
  const positions=[], normals=[], indices=[];
  function vertex(x,y,z,nx,ny,nz) {
    positions.push(x,y,z);
    const len=hypot(nx,ny,nz);
    normals.push(nx/len,ny/len,nz/len);
    return positions.length/3-1;
  }
  function quad(i,j,k,l) {
    indices.push(i,j,k,i,k,l);
  }
  function flat(points,z) {
    const [i,j,k,l] = points.map(([x,y])=>vertex(x,y,z,0,0,1));
    quad(i,j,k,l);
  }
  // Sweep a profile along a circle or around a rounded rectangle. Each
  // profile point holds the radius, Z and optional normal angle.
  function sweep(x,y,profile,{w=0,h=0,steps=144,cap=false}={}) {
    const path=[];
    const corners=w||h ? 4 : 1;
    for (let i=0; i<corners; i++) {
      const signX=i===0||i===3?1:-1, signY=i<2?1:-1;
      for (let j=0;j<steps/corners+(corners===4?1:0);j++) {
        const a=circle*(i/corners+j/steps);
        path.push([x+w*signX,y+h*signY,cos(a),sin(a)]);
      }
    }
    for (let i=1;i<profile.length;i++) {
      const [r,z,a]=profile[i-1], [R,Z,b]=profile[i];
      const smooth=a!==undefined && b!==undefined;
      const face=Math.atan2(r-R,Z-z);
      const u=smooth?a:face, v=smooth?b:face;
      const start=positions.length/3;
      for (const [cx,cy,c,s] of path) {
        vertex(cx+c*r,cy+s*r,z,c*cos(u),s*cos(u),sin(u));
        vertex(cx+c*R,cy+s*R,Z,c*cos(v),s*cos(v),sin(v));
      }
      for (let j=0;j<path.length;j++) {
        const f=start+2*j, g=start+2*((j+1)%path.length);
        quad(f,g,g+1,f+1);
      }
    }
    if (cap) {
      const [r,z]=profile.at(-1);
      const origin=vertex(x,y,z,0,0,1);
      for (const [cx,cy,c,s] of path) vertex(cx+c*r,cy+s*r,z,0,0,1);
      for (let i=0;i<path.length;i++)
        indices.push(origin,origin+1+i,origin+1+(i+1)%path.length);
    }
  }
  function button(x,y,r,z0,z1,b=.2,steps=96) {
    sweep(x,y,[[r-b,z0],[r,z0+b],[r,z1-b],[r-b,z1]],{steps,cap:true});
  }
  function mark(x,y,angle,r0,r1,width,z) {
    const c=cos(angle), s=sin(angle), t=width*.5;
    const p=(r,v)=>[x+c*r-s*v,y+s*r+c*v];
    flat([p(r0,-t),p(r1,-t),p(r1,t),p(r0,t)],z);
  }
  function finish() {
    const Index=positions.length/3<65536?Uint16Array:Uint32Array;
    return {id:material,material,positions:new Float32Array(positions),
      normals:new Float32Array(normals),indices:new Index(indices)};
  }
  return {sweep,button,mark,vertex,quad,flat,finish};
}

function fillet(r,z,radius,start,end) {
  return Array.from({length:13},(_,i)=>{
    const a=start+(end-start)*i/12;
    return [r+radius*cos(a),z+radius*sin(a),a];
  });
}

function cabinet({shell,rubber,metal,base}) {
  const form={w:47.5,h:23.5,steps:144};
  const front=fillet(10,27,9,0,PI/2);
  const back=fillet(8,-25,11,-PI/2,0);
  shell.sweep(0,0,[[18,-17.2],[18.8,-16.8],[19,-16.1,0],...front],{...form,cap:true});
  shell.sweep(0,0,[...back,[19,-19.7,0],[18.8,-19],[18,-18.6]],form);
  rubber.sweep(0,0,[[18.5,-19.2],[18.5,-16.9]],form);
  metal.sweep(0,0,[[18.6,-18.3],[18.8,-18.1],[18.8,-17.8],[18.6,-17.6]],form);
  for (const x of [-45,45]) {
    rubber.sweep(x,-42,[[3,-21],[4,-20],[4,22],[3,23]],{w:5,h:1,steps:48,cap:true});
  }
  // The receiver extends beyond the camera frustum, so its edge never
  // crosses the image. The SDK casts the cabinet shadow onto the floor.
  const points=[[-575,-480],[-72,148],[184,65],[-70,-740]];
  if (base) base.quad(...points.map(([x,z])=>base.vertex(x,-47,z,0,1,0)));
}

// A curved, punched metal grille. Hexagonal cells meet edge to edge with
// a rolled bevel around each open hole. The dark driver sits behind them.
function grille({mesh:plate,metal,rubber,alloy}) {
  const x=-26;
  rubber.button(x,0,33.8,35,37.5,.8);
  alloy.sweep(x,0,[[33,36.8],[33.5,37.5],[33.5,38.7],[32.6,39.6],[31.4,39.6],[31,39]]);
  metal.sweep(x,0,[[32.9,39.34],[32.6,39.64],[32.25,39.64],[32.12,39.5]]);
  rubber.sweep(x,0,[[31.6,38.9],[31.6,39.65],[30.8,40.25],[28.8,40.25],[28.3,39.75],[28.3,38.8]]);
  metal.sweep(x,0,[[30.5,40.27],[30.2,40.48],[29.5,40.48],[29,40.18]]);
  const step=1.91;
  const height=(u,v)=>41.55-.0027*(u*u+v*v);
  for (let i=-18;i<=18;i++) for(let j=-16;j<=16;j++) {
    const u=(j+.5*(i&1))*step, v=i*step*Math.sqrt(.75);
    if (hypot(u,v)>29.6) continue;
    const top=[],lip=[],inside=[];
    for (let k=0;k<12;k++) {
      const c=cos(k*PI/6), s=sin(k*PI/6);
      const edge=step/(k%2?Math.sqrt(3):2);
      const a=u+edge*c, b=v+edge*s;
      const outer=(r,t)=>plate.vertex(x+r,t,height(r,t),.0054*r,.0054*t,1);
      top.push(outer(a,b));
      lip.push(outer(u+.745*c,v+.745*s));
      inside.push(plate.vertex(x+u+.62*c,v+.62*s,height(u,v)-.23,-c,-s,.2));
    }
    for(let k=0;k<12;k++) {
      const l=(k+1)%12;
      plate.quad(top[k],top[l],lip[l],lip[k]);
      plate.quad(lip[k],lip[l],inside[l],inside[k]);
    }
  }
}

function controls({rubber,metal,alloy,marker,accent}) {
  const x=34,y=7;
  rubber.button(x,y,19.4,35,37,.45);
  alloy.sweep(x,y,[[19.3,36.2],[19.6,36.7],[19.4,37.1],[18.95,37.1],[18.75,36.9]]);
  for(let i=0;i<=32;i++) {
    const a=-PI*.25+i*PI*1.5/32;
    marker.mark(x,y,a,i%4?17.65:16.5,18.45,i%4?.24:.46,37.05);
  }
  alloy.button(x,y,15,37,47,.45);
  for(let i=0;i<108;i++) {
    const a=circle*i/108;
    const corners=(r,d,z)=>[x+r*cos(a+d),y+r*sin(a+d),z];
    const ring=(d,n)=>[39,46.1].map(z=>metal.vertex(...corners(15.23,d,z),cos(a+n),sin(a+n),0));
    const [a0,a1]=ring(-.013,-.6), [b0,b1]=ring(.013,.6);
    metal.quad(a0,b0,b1,a1);
  }
  metal.sweep(x,y,[[14.8,46.8],[14.6,47.35],[13.9,47.6],[13.4,47.6],[13,47.3]]);
  alloy.button(x,y,13.6,47,47.95,.28);
  accent.mark(x,y,PI*.34,7,12.7,1.22,48.02);
  for (const cx of [21,34,47]) {
    rubber.button(cx,-21,4.85,35,37.2,.55,48);
    alloy.button(cx,-21,4.15,37,39.1,.38,48);
    if (cx!==34) marker.mark(cx,-21,0,-2.1,2.1,.58,39.15);
  }
  marker.mark(47,-21,PI/2,-2.1,2.1,.58,39.15);
  for(const shift of [-1,1]) marker.mark(34+shift,-21,PI/2,-1.9,1.9,.84,39.16);
}

// The internal speaker frame, copper voice coil and amplifier are visible
// through the glass enclosure. Their geometry is shared across finishes.
function mechanism({alloy,copper,rubber,metal,pcb,accent}) {
  rubber.sweep(-26,0,[[19,-19],[22,-18],[22,-5],[33,28],[33,35]]);
  alloy.sweep(-26,0,[[25,3],[25,5],[27,6],[29,8],[29,26],[32,28]]);
  for (let i=0;i<15;i++) {
    const z=8.5+i*1.16;
    copper.sweep(-26,0,[[29,z],[29.6,z+.24],[29.6,z+.85],[29,z+1.1]],{steps:84});
  }
  for (let z=-16;z<=0;z+=4)
    metal.sweep(-26,0,[[22,z],[24,z+.8],[24,z+2],[22,z+2.6]],{steps:84});
  pcb.sweep(34,1,[[2,-22],[2,-20]],{w:23,h:30,steps:16,cap:true});
  for (const x of [16,50]) for (const y of [9,-7]) {
    rubber.sweep(x,y,[[.5,-20],[.5,-17]],{w:3,h:4,steps:12,cap:true});
    for (let k=-3;k<=3;k++) metal.mark(x,y+k,0,-5.2,5.2,.44,-18.95);
  }
  for (const y of [26,-25]) for (let i=0;i<7;i++)
    copper.mark(34,y+i*.68,0,-17,17,.3,-19.95);
  for (const x of [17,28,39,50]) {
    alloy.button(x,20,4.5,-20,-4,.35,40);
    metal.button(x,20,3.7,-4,-3.8,.08,40);
    rubber.mark(x,20,PI*.5,-2,2,.44,-3.7);
  }
  for(const x of [16,51]) for(const y of [-22,26])
    metal.button(x,y,1.9,-24,27,.23,40);
  alloy.button(34,7,12,-20,35,.5);
  for (let i=0;i<8;i++) {
    const z=i*4-10;
    copper.sweep(34,7,[[12,z],[13,z+.5],[13,z+1.6],[12,z+2.1]],{steps:64});
  }
  for (const x of [21,34,47]) {
    rubber.button(x,-21,3.6,-20,35,.45,32);
    accent.button(x,-21,3.8,16,17,.2,32);
  }
}

export function createSpeaker(shell,{floor=false}={}) {
  const materials={
    shell,
    alloy:{color:[.12,.142,.165],metalness:.88,roughness:.28},
    metal:{color:[.52,.56,.61],metalness:1,roughness:.22},
    rubber:{color:[.006,.007,.01],roughness:.64},
    mesh:{color:[.058,.067,.08],metalness:.64,roughness:.38},
    marker:{color:[.78,.79,.8],roughness:.31},
    accent:{color:[.97,.24,.025],emissive:[.5,.042,.001]},
    copper:{color:[.85,.31,.085],metalness:.95,roughness:.22},
    pcb:{color:[.008,.065,.062],roughness:.4}
  };
  if (floor) materials.base={color:[.018,.026,.043],roughness:1,specular:.02,reflection:.012};
  const groups=Object.fromEntries(Object.keys(materials).map(k=>[k,mesh(k)]));
  cabinet(groups);
  grille(groups);
  controls(groups);
  mechanism(groups);
  return {materials,parts:Object.values(groups).map(m=>m.finish())};
}
