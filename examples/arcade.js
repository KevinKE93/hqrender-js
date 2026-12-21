// Night Shift. Units are metres. The racer moves down -Z on a floating viaduct.
// Each kit bakes its local triangles once per material. Repetitions share the
// exact same indexed arrays across all renderers, including moving traffic.
function kit(groups, build) {
  const surfaces = new Map();
  function face(material, ...points) {
    if (!surfaces.has(material)) surfaces.set(material, {positions: [], normals: [], indices: []});
    const {positions, normals, indices} = surfaces.get(material);
    const base = positions.length / 3;
    const [a,b,c] = points;
    const [x,y,z] = b.map((v,i) => v - a[i]);
    const [u,v,w] = c.map((d,i) => d - a[i]);
    const normal = [y*w-z*v,z*u-x*w,x*v-y*u];
    const length = Math.hypot(...normal);
    if (!length) throw Error('Degenerate face');
    for (const point of points) {
      positions.push(...point);
      normals.push(...normal.map(n => n / length));
    }
    for (let i=2; i<points.length; i++) indices.push(base, base+i-1, base+i);
  }
  function box(m,x,y,z,width,height,depth) {
    const a=x-width/2,b=x+width/2,c=y-height/2,d=y+height/2,e=z-depth/2,f=z+depth/2;
    face(m,[a,c,f],[b,c,f],[b,d,f],[a,d,f]);
    face(m,[b,c,e],[a,c,e],[a,d,e],[b,d,e]);
    face(m,[b,c,f],[b,c,e],[b,d,e],[b,d,f]);
    face(m,[a,c,e],[a,c,f],[a,d,f],[a,d,e]);
    face(m,[a,d,f],[b,d,f],[b,d,e],[a,d,e]);
    face(m,[a,c,e],[b,c,e],[b,c,f],[a,c,f]);
  }
  build(box,face);
  const batches = [...surfaces].map(([material, data]) => {
    const group = {material, positions:new Float32Array(data.positions), normals:new Float32Array(data.normals),
      indices:new Uint16Array(data.indices), instances:[], id:groups.length};
    groups.push(group);
    return group;
  });
  return (x=0,y=0,z=0,yaw=0,scale=1,car=-1) => {
    for (const g of batches) {
      const {positions,normals,indices,material} = g;
      g.instances.push({id:g.id+'-'+g.instances.length,position:[x,y,z],rotation:[0,yaw,0],scale,
        positions,normals,indices,material,car});
    }
  };
}

function racer(groups, paint) {
  return kit(groups, (box,face) => {
    // Horizontal sections form the tapered chassis, canopy and rear haunches.
    function hull(material, x, ...sections) {
      const loops = sections.map(([y,front,back,w]) => {
        const d=Math.min(.25,w*.45);
        return [[-w+d,back],[w-d,back],[w,back-d],[w,front+d],[w-d,front],
          [-w+d,front],[-w,front+d],[-w,back-d]].map(([u,z]) => [x+u,y,z]);
      });
      face(material,...loops[0].slice().reverse());
      for (let i=1;i<loops.length;i++) for(let j=0;j<8;j++) {
        const k=(j+1)%8;
        face(material, loops[i-1][j], loops[i-1][k], loops[i][k], loops[i][j]);
      }
      face(material,...loops.at(-1));
    }
    hull('shadow',0,[-.012,-1.8,1.88,1.24],[-.007,-1.8,1.88,1.24]);
    hull('carbon',0,[.16,-1.75,1.8,.89],[.39,-2.03,1.97,1.1],[.56,-1.94,1.94,1.05]);
    hull(paint,0,[.45,-2,1.92,1.03],[.68,-1.92,1.96,1.12],[.82,-1.25,1.58,.9]);
    hull('glass',0,[.78,-1.36,1.24,.82],[1.22,-.52,.56,.58]);
    hull(paint,0,[1.217,-.52,.56,.58],[1.25,-.48,.53,.53]);
    box('carbon',0,.51,1.955,1.72,.36,.076);
    box('dim',0,.219,1.84,1.31,.081,.027);
    box('hot',0,.719,1.915,1.68,.045,.052);
    box('carbon',0,.594,2.002,.208,.135,.014);
    box('gold',0,.593,2.014,.119,.028,.014);
    for(let j=0;j<3;j++) box('carbon',0,.434+.048*j,2.005,1.124,.026,.037);
    box('carbon',0,.997,1.65,2.38,.075,.25);
    box(paint,0,1.04,1.66,2.36,.032,.235);
    for(const s of [-1,1]) {
      box('carbon',s*.097,1.257,.024,.113,.014,1.025);
      box('carbon',s*.097,1.062,1.66,.113,.012,.24);
      box('carbon',s*.63,1.066,1.66,.108,.012,.24);
      box('line',s*.728,1.066,1.66,.052,.012,.24);
    }
    for (let i=0;i<5;i++) box('carbon',0,.838+i*.064,1.17-i*.1,1.32-i*.055,.032,.10);
    for (let i=-3;i<=3;i++) box('carbon',i*.119,.298,1.864,.049,.18,.265);
    for (const s of [-1,1]) {
      hull(paint,s*.964,[.23,-1.56,1.76,.21],[.59,-1.83,1.86,.32],[.87,-.48,1.62,.237]);
      box('carbon',s*1.27,.56,.06,.04,.085,2.97);
      for (let j=0;j<3;j++) box('carbon',s*.966,.873,.77+j*.147,.317,.018,.079);
      box('carbon',s*1.114,.421,.1,.208,.37,3.44);
      box('cyan',s*1.228,.292,.1,.036,.036,3.23);
      box('ice',s*1.296,.56,.06,.009,.02,2.82);
      box('carbon',s*.875,.525,1.9,.727,.37,.193);
      box('line',s*.875,.632,1.995,.602,.013,.022);
      box('cyan',s*.875,.517,2.002,.602,.144,.022);
      box('ice',s*.875,.517,2.018,.527,.059,.012);
      box(paint,s*.92,.902,1.64,.065,.133,.16);
      box(paint,s*1.185,1.03,1.65,.047,.195,.404);
      for(let j=0;j<3;j++) box('hot',s*(.23+j*.132),.592,2,.089,.098,.045);
      for(let j=0;j<4;j++) box('carbon',s*(.69+j*.124),.517,2.028,.017,.174,.012);
    }
  });
}

const matte = (color,metalness=0,roughness=.86) => ({color,metalness,roughness});
const glow = emissive => ({...matte([0,0,0],1,1),emissive});
export function createArcade(dense=false) {
  const materials = {
    road:matte([.012,.009,.055],.03,.84), steel:matte([.045,.035,.1]), line:matte([.29,.32,.51]),
    wall:matte([.009,.007,.036]), far:matte([.054,.018,.088]), carbon:matte([.008,.005,.016],.09,.42),
    shadow:matte([.002,.002,.012],1,.19), glass:matte([.012,.045,.121],.56,.21),
    coral:matte([.91,.026,.009],.21,.29), amber:matte([1,.46,.007],.26,.27), blue:matte([.009,.27,.77],.31,.29),
    hot:glow([3,.015,.044]), pink:glow([1.55,.008,.24]), cyan:glow([.004,.51,1.85]),
    ice:glow([.55,2.15,3]), gold:glow([2.4,.45,.02]), dim:glow([.045,.148,.35]),
  };
  const groups=[];
  const backdrop=kit(groups, (box,face) => {
    // A striped disc and stepped gradient are part of the map, not an overlay.
    const stops=[[.5,.019,.117],[.19,.015,.182],[.058,.016,.205],[.009,.014,.086]];
    for (let i=0;i<21;i++) {
      const t=i/7, j=Math.floor(t);
      materials['sky'+i]=glow(stops[j].map((v,k)=>v+(stops[j+1][k]-v)*(t-j)));
      const y=i?i*3:-66, top=i===20?180:(i+1)*3;
      face('sky'+i,[-260,y,-227],[260,y,-227],[260,top,-227],[-260,top,-227]);
    }
    for (let i=0;i<12;i++) {
      const y0=-1+i/6, y1=y0+1/6-(i<6?.082-i*.009:0);
      const arc=(y,s)=>[-7+18*s*Math.sqrt(Math.max(0,1-y*y)),23+18*y,-188];
      materials['sun'+i]=glow([2.4,.055+.69*(i/11)**2,.012]);
      const band=[];
      for(let j=0;j<=6;j++) band.push(arc(y0+(y1-y0)*j/6,1));
      for(let j=i===11?5:6;j>=(i===0?1:0);j--) band.push(arc(y0+(y1-y0)*j/6,-1));
      face('sun'+i,...band);
    }
    for(let i=0;i<210;i++) {
      const x=90*Math.sin(23*i+11), y=25+50*Math.cos(61*i)**2, w=i%9===0?.39:.18;
      face('line',[x,y-w,-216],[x+w,y,-216],[x,y+w,-216],[x-w,y,-216]);
    }
    for(let i=-22;i<=22;i++) {
      const h=3+7*Math.sin(i*4)**2;
      box('far',i*5,h/2,-175,4.2,h,4);
    }
  });
  backdrop();
  const towers=['pink','cyan','dim','gold'].map((light,i)=>kit(groups, (box,face) => {
    const h=5+3*i;
    box('wall',0,h/2-3,0,4,h+6,4);
    box('steel',0,h-.46,0,4.22,.56,4.22);
    box('wall',0,h+.66,0,2,1.35,2);
    box(light,0,h-.38,0,4.23,.098,4.23);
    box('steel',1,h+2,1,.096,3,.096);
    box(light,1,h+3.53,1,.13,.18,.13);
    box(light,-1.85,h*.53,2.022,.133,h*.84,.04);
    for(let floor=0;floor<h-1;floor++) {
      const m=floor%7===i?light:'dim',y=floor+.1;
      for (let col=0;col<4;col++) if ((floor+col*5+i)%6<4) {
        const x=-1.52+col*.888;
        face(m,[x,y,2.01],[x+.68,y,2.01],[x+.68,y+.13,2.01],[x,y+.13,2.01]);
      }
      for(const s of [-1,1]) box(m,s*2.015,y,0,.018,.115,3.66);
    }
  }));
  for(let layer=0;layer<(dense?5:2);layer++) for(const s of [-1,1]) for(let i=0;i<24;i++) {
    const z=17-i*8-layer*2, x=11.25+layer*9+Math.max(0,-z-12)*.166;
    towers[(i+layer+(s<0?2:0))%4](s*x,-1,z,0,.57+.69*((i*17+layer*7+s+32)%13)/12);
  }
  const paving=kit(groups,box=>{
    box('road',0,-.25,0,14,.5,5);
    for(const s of [-1,1]) {
      box('line',s*1.89,.008,0,.064,.015,2.67);
      box('line',s*5.78,.008,0,.084,.015,5);
      box(s>0?'cyan':'pink',s*5.944,.012,0,.095,.02,4.914);
      box('steel',s*6.6,.07,0,1.18,.36,5);
      box('wall',s*6.8,.54,0,.36,.69,5);
      box(s<0?'pink':'cyan',s*6.58,.688,0,.13,.093,4.91);
      box('carbon',s*6.78,.985,0,.53,.17,5);
      for(let j=0;j<4;j++) box('dim',s*6.338,.268,j*1.25-2.08,.44,.04,.68);
    }
  });
  const poles=kit(groups,box=>{
    for(const s of [-1,1]) {
      box('steel',s*6.91,2.99,0,.29,6,.39);
      box(s<0?'pink':'cyan',s*6.743,3.79,0,.049,4.1,.18);
      box('steel',s*5.79,6,0,2.53,.26,.48);
      box('ice',s*5.64,5.858,0,2.18,.063,.22);
    }
  });
  const arrows=kit(groups,(box,face)=>{
    for (const s of [-1,1]) {
      for (let j=0;j<3;j++) {
        const z=j*1.4;
        const arrow=[[0,.018,z-1],[s*.98,.018,z],[s*.98,.018,z+.46],[0,.018,z-.54]];
        face('dim',...(s<0?arrow:arrow.reverse()));
      }
    }
  });
  const marker=kit(groups,(box,face)=>{
    box('carbon',0,1.81,0,1.25,1.32,.15);
    for (const y of [1.44,1.91]) for (const s of [-1,1]) {
      const points=[[0,y+.249,.09],[s*.476,y,.09],[s*.476,y+.228,.09],[0,y+.477,.09]];
      face('gold',...(s>0?points:points.reverse()));
    }
  });
  for(let i=0;i<37;i++) {
    const z=25-5*i;
    paving(0,0,z);
    if(i%4===0) for(const x of [-3.86,0,3.86]) arrows(x,0,z-3.51);
    if(i%3===0) poles(0,0,z);
    if (i%2) for (const s of [-1,1]) marker(s*6.54,0,z+1,-s*48,.91);
  }
  const cars=['coral','blue','amber'].map(color => racer(groups,color));
  const drivers=dense?33:9;
  for(let i=0;i<drivers;i++) cars[(i+Math.floor(i/3))%cars.length](0,0,0,0,1,i);
  const parts=groups.flatMap(g=>g.instances);
  const distance=15, fov=51;
  function pose(frame) {
    const t=frame/60, yaw=6.8+Math.sin(4*t)*2.4, pitch=9.7+.37*Math.sin(6*t), roll=-3.1+Math.sin(6*t)*2;
    const y=yaw*Math.PI/180,p=pitch*Math.PI/180;
    const eye=[1.19+.64*Math.sin(3*t),2.27,8.5-16*t];
    const target=[eye[0]-distance*Math.sin(y)*Math.cos(p),eye[1]-distance*Math.sin(p),eye[2]-distance*Math.cos(y)*Math.cos(p)];
    const traffic=Array.from({length:drivers},(_,i)=>{
      const lane=[-.34,3.75,-3.97][i%3];
      const z=[2.7,-1.374,-6.9][i%3]-Math.floor(i/3)*12-(i>=3?6+3.4*Math.sin(i*23):0)-(16+2.16*Math.sin(i*5))*t;
      return {position:[lane+.39*Math.sin(i*4+t*3),.029+.007*Math.sin(i+t*6),z],
        rotation:[0,-6*Math.cos(i*4+t*3),0]};
    });
    return {camera:{yaw,pitch,roll,distance,fov,target},eye,traffic};
  }
  return {scene:{materials,parts},groups,drivers,distance,fov,pose};
}
