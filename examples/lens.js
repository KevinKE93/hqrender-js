// A procedural prime lens. World units are millimetres; the optical axis is +Z.
// Each mechanical assembly has one draw per finish, including all its engravings.
const PI = Math.PI, TAU = 2 * PI;
const { sin, cos, hypot } = Math;
const clamp01 = x => Math.max(0, Math.min(1, x));
const smooth = x => (x = clamp01(x), x * x * (3 - 2 * x));
const polar = (r, a, z) => [r * cos(a), r * sin(a), z];

function mesh(id, material) {
  const positions = [], normals = [], indices = [];
  function vertex(p, n) {
    positions.push(...p);
    normals.push(...n);
    return positions.length / 3 - 1;
  }
  function quad(a, b, c, d) {
    const x = b[0]-a[0], y = b[1]-a[1], z = b[2]-a[2];
    const u = d[0]-a[0], v = d[1]-a[1], w = d[2]-a[2];
    const nx = y*w-z*v, ny = z*u-x*w, nz = x*v-y*u;
    const len = hypot(nx, ny, nz), n = [nx/len, ny/len, nz/len];
    const i = vertex(a, n);
    vertex(b, n); vertex(c, n); vertex(d, n);
    indices.push(i, i+1, i+2, i, i+2, i+3);
  }
  // Walk counter-clockwise in (radius, z). A profile point can supply its own
  // radial and axial normal for smoothly curved optical surfaces.
  function turn(profile, segments = 160, offset = [0,0], start = 0, arc = TAU) {
    const full = arc === TAU, count = full ? segments : segments + 1;
    for (let k = 1; k < profile.length; k++) {
      const [r, z, nr, nz] = profile[k-1], [R, Z, nR, nZ] = profile[k];
      const len = hypot(R-r, Z-z), dr = (Z-z)/len, dz = (r-R)/len;
      // Keep the edge of a curved element sharp where its polished face meets the rim.
      const curved = nr !== undefined && nR !== undefined;
      const base = positions.length / 3;
      for (let j = 0; j < count; j++) {
        const a = start + arc * j / segments, x = cos(a), y = sin(a);
        vertex([offset[0]+r*x, offset[1]+r*y, z], curved ? [x*nr,y*nr,nz] : [x*dr,y*dr,dz]);
        vertex([offset[0]+R*x, offset[1]+R*y, Z], curved ? [x*nR,y*nR,nZ] : [x*dr,y*dr,dz]);
      }
      for (let j = 0; j < segments; j++) {
        const i = base + j*2, next = base + ((j+1)%count)*2;
        if (r) indices.push(i, next, next+1);
        if (R) indices.push(i, next+1, i+1);
      }
    }
  }
  function ring(inner, outer, back, front, chamfer = 0.06) {
    const b = Math.min(chamfer, (outer-inner)*.44, (front-back)*.44);
    turn([[inner+b,back],[outer-b,back],[outer,back+b],[outer,front-b],
          [outer-b,front],[inner+b,front],[inner,front-b],[inner,back+b],[inner+b,back]]);
  }
  function finish() {
    return { id, material, positions: new Float32Array(positions), normals: new Float32Array(normals),
      indices: positions.length / 3 < 65536 ? new Uint16Array(indices) : new Uint32Array(indices) };
  }
  return { turn, quad, ring, finish };
}

// Spherical plano-convex element. Both clear and tinted glass are actual shells.
function element(batch, radius, edge, height, thickness, direction = 1) {
  const sphere = (radius*radius + height*height) / (2*height);
  const profile = [[0,edge-direction*thickness],[radius-.12,edge-direction*thickness],
                   [radius,edge-direction*(thickness-.12)]];
  const rim = Math.asin(radius/sphere);
  for (let j=32; j>=0; j--) {
    const a = rim*j/32;
    profile.push([sphere*sin(a), edge+direction*(height+sphere*(cos(a)-1)), sin(a), direction*cos(a)]);
  }
  batch.turn(direction > 0 ? profile : profile.reverse());
}

// Dots separate pen strokes. Each pair of digits gives x and y on a 4 x 6 grid.
// Stroke joins share a miter so marks also hold up at macro magnification.
const glyphs = {
  '0':'163645413010010516', '1':'052620.0040', '2':'0516364544010040',
  '3':'05163645443313.334241301001', '4':'30360242', '5':'460603334241301001',
  '6':'46160501103041423303', '7':'064610', '8':'13040516364544331302011030414233',
  '9':'43130405163645413010',
  A:'00163640.0232', C:'4536160501103041', D:'000626354442312000', E:'46060040.0333',
  H:'0006.4640.0343', I:'0646.2620.0040', L:'060040', M:'0006234640',
  O:'163645413010010516', P:'00063645443303', R:'00063645443303.2340',
  S:'453616050413334241301001', T:'0646.2620', U:'060110304146',
  '/':'0046', ':':'2122.2425', '.':'2021'
};

function label(batch, text, point, height, pitch) {
  const scale = height / 6, half = .32;
  for (let i=0; i<text.length; i++) {
    if (text[i] === ' ') continue;
    const dx = (i - (text.length-1)/2) * pitch;
    for (const path of glyphs[text[i]].split('.')) {
      const p = path.match(/../g).map(([x,y])=>[Number(x)-2, Number(y)-3]);
      const sides = p.slice(1).map(([x,y],j)=>{
        const a=x-p[j][0], b=y-p[j][1], l=hypot(a,b);
        return [-b/l, a/l];
      });
      let prev;
      for (let j=0; j<p.length; j++) {
        const [x,y]=p[j], a=sides[j-1] || sides[j], b=sides[j] || a;
        const f=half/(1+a[0]*b[0]+a[1]*b[1]);
        const s=(a[0]+b[0])*f, t=(a[1]+b[1])*f;
        const left=point(dx+(x+s)*scale,(y+t)*scale);
        const right=point(dx+(x-s)*scale,(y-t)*scale);
        if (prev) batch.quad(prev[0],prev[1],right,left);
        prev=[left,right];
      }
    }
  }
}

function faceLabel(batch,text,angle,r,z,height,dir) {
  label(batch,text,(x,y)=>polar(r+dir*y,angle-dir*x/r,z),height,height*.99);
}

function scaleLabel(batch,text,a,r,z,height) {
  label(batch,text,(x,y)=>polar(r,a+x/r,z+y),height,height*.99);
}

function tick(batch,a,r,z,length,width) {
  const point = (x,y)=>polar(r,a+x/r,z+y);
  batch.quad(point(-width/2,0),point(width/2,0),point(width/2,length),point(-width/2,length));
}

// A field of offset diamonds cut into the focus grip. Each flat top has four
// bevels; the root of each tooth is sunk slightly below the sleeve.
function diamonds(batch,r,z0,z1) {
  const n=96, rows=11, da=PI/n, dz=(z1-z0)/(rows+1);
  for (let j=1;j<=rows;j++) for (let i=0;i<n;i++) {
    const theta=da*(2*i+j%2), z=z0+dz*j;
    const diamond=(radius,t)=>[polar(radius,theta,z-dz*t),polar(radius,theta+da*t,z),
                               polar(radius,theta,z+dz*t),polar(radius,theta-da*t,z)];
    const foot=diamond(r-.035,1), top=diamond(r+.30,.49);
    batch.quad(...top);
    for (let k=0;k<4;k++) {
      const l=(k+1)%4;
      batch.quad(foot[k],foot[l],top[l],top[k]);
    }
  }
}

function ribs(batch, r, z0, z1, n) {
  const step=TAU/n;
  for (let i=0;i<n;i++) {
    const t=step*i;
    const patch=(radius,a,h)=>[polar(radius,t-a,z0+h),polar(radius,t+a,z0+h),
                                polar(radius,t+a,z1-h),polar(radius,t-a,z1-h)];
    const foot=patch(r-.045,step*.43,0), top=patch(r+.22,step*.24,.16);
    batch.quad(...top);
    for (let k=0;k<4;k++) {
      const l=(k+1)%4;
      batch.quad(foot[k],foot[l],top[l],top[k]);
    }
  }
}

// The diaphragm has nine swept blades. The gap along each leading edge
// reveals a darker backing plate. A polygonal opening frames the rear optic.
function diaphragm(blades, edge) {
  const count=9, arc=TAU/count;
  for (let i=0;i<count;i++) {
    const start=i*arc;
    const point=(a,t)=>{
      const u=(a-.5)*arc;
      const r=(1-t)*5.9/cos(u) + t*12.3;
      return polar(r,start+a*arc+.89*t-.27*t*t,14.6+.72*t-.075*a);
    };
    for (let j=0; j<=8; j++) for (let k=0; k<9; k++) {
      const a=k*.11, b=a+.11;
      const t=j===0 ? 0 : j===1 ? .026 : (j-1)/8;
      const u=j===0 ? .026 : j/8;
      const batch=j===0 ? edge : blades;
      batch.quad(point(a,t),point(a,u),point(b,u),point(b,t));
    }
  }
}

function screws(socket, heads, radius, z, count, direction) {
  for (let j=0;j<count;j++) {
    const a=j*TAU/count+.23, center=polar(radius,a,0);
    const profile=[[.8,z],[.8,z+.07*direction],[.71,z+.16*direction],[0,z+.16*direction]];
    heads.turn(direction>0 ? profile : profile.reverse(),24,center);
    const point=(x,y)=>[center[0]+x*cos(a)-y*sin(a),center[1]+x*sin(a)+y*cos(a),z+.172*direction];
    socket.quad(point(-.57,-.10*direction),point(.57,-.10*direction),
                point(.57,.10*direction),point(-.57,.10*direction));
  }
}

export function createLens() {
  const materials = {
    barrel:   {color:[.065,.073,.084],metalness:.88,roughness:.31},
    titanium: {color:[.37,.365,.34],metalness:1,roughness:.31,finish:'brushed'},
    copper:   {color:[.91,.38,.109],metalness:.96,roughness:.18,finish:'satin'},
    rim:      {color:[.61,.66,.69],metalness:1,roughness:.13},
    knurl:    {color:[.073,.081,.093],metalness:.91,roughness:.34},
    black:    {color:[.009,.011,.017],metalness:.66,roughness:.43},
    iris:     {color:[.052,.059,.107],metalness:.84,roughness:.35,finish:'satin'},
    white:    {color:[.85,.84,.785],metalness:.09,roughness:.26,finish:'ink'},
    orange:   {color:[1,.26,.04],metalness:.16,roughness:.31,finish:'ink'},
    cobalt:   {color:[.032,.056,.25],metalness:.98,roughness:.105},
    violet:   {color:[.12,.043,.23],metalness:.98,roughness:.09},
    teal:     {color:[.025,.27,.32],metalness:.98,roughness:.10},
    pupil:    {color:[.009,.018,.065],metalness:1,roughness:.076},
    glass:    {color:[.17,.22,.49],metalness:0,roughness:.04,finish:'glass'}
  };
  const parts=[], motion=[];
  function group(name, dz, degrees, build) {
    const batches=new Map();
    build(material=>{
      if (!batches.has(material)) batches.set(material,mesh(name+'-'+material,material));
      return batches.get(material);
    });
    for (const batch of batches.values()) {
      const part=batch.finish();
      parts.push(part);
      motion.push({id:part.id,dz,degrees});
    }
  }

  // Filter threads, inset name ring, two index dots and the polished front bevel.
  group('bezel',55,29,mat=>{
    const body=mat('barrel'), dark=mat('black');
    body.turn([[17.68,17.64],[25.65,17.64],[26.1,18.09],[26.1,22.1],
      [25.70,22.50],[24.95,22.50],[24.70,22.25],[24.70,21.4],
      [24.33,21.03],[19.36,21.03],[17.68,19.35],[17.68,17.64]]);
    mat('rim').ring(25.67,25.89,22.15,22.46,.045);
    body.ring(19.53,24.16,21.045,21.17,.055);
    mat('copper').ring(19.30,19.47,21.04,21.11,.04);
    for (let j=0;j<4;j++) {
      const r=19.28-j*.40, z=20.965-j*.40;
      dark.turn([[r-.39,z-.42],[r,z],[r-.39,z]]);
    }
    for (let j=0;j<3;j++) {
      const z=21.48+j*.25;
      dark.turn([[24.706,z],[24.55,z+.092],[24.706,z+.20]]);
    }
    faceLabel(mat('white'),'35 MM  /  1:1.8',PI/2,21.85,21.195,2.18,1);
    faceLabel(mat('white'),'ASPHERIC   MULTI COATED',-PI/2,21.85,21.195,1.55,-1);
    for(const x of [-1,1]) {
      mat('copper').turn([[.51,21.171],[.47,21.225],[0,21.225]],32,[x*21.85,0]);
    }
    ribs(body,26.1,18.5,20.78,192);
    mat('copper').ring(25.99,26.14,18.014,18.32,.037);
  });

  group('objective',41,-64,mat=>{
    const body=mat('black');
    body.ring(16.56,17.47,15.87,18.45,.18);
    body.ring(15.24,16.64,15.96,16.97,.055);
    mat('teal').turn([[16.52,17],[16.64,17.96],[16.49,18.13],[16.34,17.51]]);
    mat('cobalt').turn([[15.18,15.95],[15.55,17.48],[15.27,17.31],[14.25,16.23]]);
    mat('violet').turn([[14.25,16.23],[15.27,17.31],[14.38,16.59],[13.95,16.16]]);
    element(mat('glass'),16.29,17.98,3.1,.45);
  });

  group('diaphragm',26,-23,mat=>{
    const steel=mat('titanium'), body=mat('barrel'), dark=mat('black');
    steel.turn([[17.81,12.49],[24.75,12.49],[25.68,13.42],[25.68,16.91],
                [25.18,17.41],[17.81,17.41],[17.81,12.49]]);
    body.ring(25.64,25.73,13.65,13.91,.025);
    body.ring(25.64,25.73,16.43,16.69,.025);
    mat('copper').ring(25.64,25.8,16.03,16.36,.03);
    screws(dark,mat('rim'),21.21,17.41,6,1);
    dark.ring(6.57,17.80,12.75,14.13,.12);
    dark.ring(12.10,17.80,14.15,15.65,.14);
    mat('cobalt').ring(12.04,14.0,15.66,15.90,.085);
    mat('teal').ring(12.51,12.66,15.91,15.99,.037);
    element(mat('pupil'),6.58,12.97,1.21,.40);
    mat('violet').ring(5.29,6.46,13.27,13.8,.21);
    diaphragm(mat('iris'),mat('cobalt'));
    // Registration dot on the front sleeve.
    const a=.91;
    tick(mat('orange'),a,25.72,14.17,1.34,.54);
  });

  // The engraved distance scale and the copper datum line are separate surfaces.
  group('distance',12,38,mat=>{
    mat('barrel').ring(15.18,25.85,6.53,12.39,.38);
    mat('rim').ring(25.68,25.91,6.98,7.24,.055);
    mat('black').ring(15.06,15.28,6.97,11.88,.04);
    const values=['0.3','0.4','0.5','0.7','1','1.5','2','3','5','10','15','30'];
    const white=mat('white'), orange=mat('orange');
    for(let j=0;j<values.length;j++) {
      const a=TAU*j/values.length-.17;
      scaleLabel(white,values[j],a,25.886,9.27,1.69);
      tick(orange,a,25.88,10.65,1.10,.19);
      for(let k=1;k<10;k++) {
        const mid=k===5;
        tick(white,a+TAU*k/(values.length*10),25.88,mid?10.91:11.26,mid?.84:.49,.106);
      }
    }
  });

  group('focus',-3,-48,mat=>{
    const body=mat('barrel');
    body.ring(15.45,26.27,-6.73,6.39,.41);
    mat('copper').ring(26.19,26.37,5.025,5.76,.075);
    mat('rim').ring(26.20,26.31,-6.14,-5.89,.055);
    mat('black').ring(15.36,15.62,-6.05,5.65,.045);
    diamonds(mat('knurl'),26.27,-5.65,4.80);
    tick(mat('orange'),.91,26.32,-5.86,.67,.23);
  });

  group('aperture',-18,40,mat=>{
    const body=mat('barrel');
    body.ring(14.36,25.25,-12.52,-6.85,.29);
    ribs(mat('knurl'),25.25,-12.16,-10.05,160);
    mat('rim').ring(25.14,25.30,-9.98,-9.78,.025);
    const values=['1.8','2.8','4','5.6','8','11','16','22'];
    for(let i=0;i<16;i++) {
      const a=i*PI/8+.13;
      scaleLabel(mat(i%8===0?'orange':'white'),values[i%8],a,25.295,-8.42,1.80);
    }
  });

  group('base',-34,17,mat=>{
    mat('titanium').ring(13.38,24.35,-17.27,-12.77,.45);
    mat('black').ring(24.23,24.47,-16.45,-15.97,.044);
    mat('copper').ring(24.19,24.54,-13.87,-13.01,.084);
    mat('barrel').ring(12.03,13.31,-17.14,-12.74,.11);
    screws(mat('black'),mat('rim'),18.78,-12.77,5,1);
    tick(mat('orange'),.91,24.39,-15.67,1.6,.76);
  });

  group('bayonet',-51,-27,mat=>{
    const rim=mat('rim'), dark=mat('black');
    rim.ring(12.10,21.91,-19.27,-17.38,.26);
    mat('titanium').ring(13.40,18.58,-22.37,-19.34,.19);
    dark.ring(9.58,13.32,-22.36,-17.42,.11);
    element(mat('violet'),9.53,-21.24,1.37,.38,-1);
    element(mat('pupil'),9.53,-20.76,1.54,.40);
    for(let j=0;j<3;j++) {
      const a=TAU*j/3;
      rim.turn([[18.45,-22.21],[20.34,-22.21],[20.68,-21.87],[20.68,-20.97],
                [20.43,-20.72],[18.45,-20.72]],40,[0,0],a,1.33);
      for (const t of [a,a+1.33]) {
        const s=t===a?1:-1;
        rim.quad(polar(18.45,t,-21.47-s*.61),polar(20.39,t,-21.47-s*.61),
                 polar(20.39,t,-21.47+s*.61),polar(18.45,t,-21.47+s*.61));
      }
    }
    screws(dark,rim,20.11,-19.27,3,-1);
    for (let i=0;i<9;i++) {
      const a=PI/2+(i-4)*.117;
      mat('copper').turn([[14.36,-22.38],[14.46,-22.55],[17.13,-22.55],[17.23,-22.38]],6,[0,0],a-.037,.074);
    }
  });

  function pose(progress,time=0) {
    const transforms={};
    for (const {id,dz,degrees} of motion) {
      const lag=.14*(1-Math.abs(dz)/55);
      const t=smooth((progress-lag)/(1-lag));
      const spin=degrees*t+.65*Math.sin(time*.55)*t;
      transforms[id]={position:[0,0,dz*t],rotation:[0,0,spin]};
    }
    return transforms;
  }
  function camera(progress) {
    const t=smooth(progress);
    return {target:[0,0,2.5+t*2],yaw:34+27*t,pitch:16-4*t,roll:-13+4*t,
            fov:27,distance:160+177*t};
  }
  return { scene:{materials,parts}, pose, camera };
}
