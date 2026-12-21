// A desktop orrery under a replaceable sphere. Scene units are sphere radii.
const { PI, sin, cos } = Math;
const turn = 2 * PI;
const centre = [0, 1.21, 0];

// Revolve a bottom-to-top radial profile, duplicating the UV seam on each ring.
// Skip collapsed edges at the poles so all counted triangles have area.
function revolve(profile, segments) {
  const n = profile.length * (segments + 1);
  const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3);
  const texcoords = new Float32Array(n * 2);
  const Index = n > 65536 ? Uint32Array : Uint16Array;
  let strips = 0;
  for (let j = 1; j < profile.length; j++) {
    if (profile[j-1][0]) strips++;
    if (profile[j][0]) strips++;
  }
  const indices = new Index(3 * segments * strips);
  let at = 0;
  for (let j = 0; j < profile.length; j++) {
    const [radius, y, horizontal, vertical] = profile[j];
    for (let i = 0; i <= segments; i++) {
      const a = turn * (i % segments) / segments, c = cos(a), s = sin(a);
      const v = j * (segments + 1) + i;
      positions[3*v] = radius*c; positions[3*v+1] = y; positions[3*v+2] = radius*s;
      normals[3*v] = horizontal*c; normals[3*v+1] = vertical; normals[3*v+2] = horizontal*s;
      texcoords[2*v] = i / segments; texcoords[2*v+1] = 1 - j / (profile.length - 1);
      if (j && i) {
        const p = v - segments - 2;
        if (radius) { indices[at++]=p; indices[at++]=v-1; indices[at++]=v; }
        if (profile[j-1][0]) { indices[at++]=p; indices[at++]=v; indices[at++]=p+1; }
      }
    }
  }
  return { positions, normals, texcoords, indices };
}

function ball(radius, n) {
  const profile = [];
  for (let j = 0; j <= n/2; j++) {
    const a = turn*j/n - PI/2;
    const r = j && j < n/2 ? cos(a) : 0;
    profile.push([radius*r, radius*sin(a), r, sin(a)]);
  }
  return revolve(profile, n);
}

function hoop(radius, wire, n = 96) {
  return revolve(Array.from({ length: 11 }, (_, i) => {
    const a = turn*i/10;
    return [radius + wire*cos(a), wire*sin(a), cos(a), sin(a)];
  }), n);
}

function disc(radius, bottom, top, bevel, n = 96) {
  const r = radius - bevel, k = Math.SQRT1_2;
  return revolve([[0,bottom,0,-1],[r,bottom,0,-1],[radius,bottom+bevel,k,-k],
    [radius,top-bevel,k,k],[r,top,0,1],[0,top,0,1]], n);
}

// A single floor and curved sweep. V follows the length of the sweep so the
// printed contact gradient stays in the same place at every camera angle.
function sweep() {
  const positions = [], normals = [], texcoords = [], faces = [];
  function row(y,z,ny,nz,v) {
    const i = positions.length / 3;
    positions.push(-5,y,z, 5,y,z);
    normals.push(0,ny,nz, 0,ny,nz);
    texcoords.push(0,v, 1,v);
    if (i) faces.push(i-2,i-1,i, i,i-1,i+1);
  }
  row(0, 4, 1, 0, 0);
  for (let i = 0; i <= 20; i++) {
    const a = i*PI/40;
    row(1-cos(a), -1.5-sin(a), cos(a), sin(a), .55 + a/10);
  }
  row(6, -2.5, 0, 1, 1);
  return { positions: new Float32Array(positions), normals: new Float32Array(normals),
    texcoords: new Float32Array(texcoords), indices: new Uint16Array(faces) };
}

export function createOrrery(shell, segments = 128, backdrop) {
  if (!Number.isInteger(segments) || segments < 8 || segments % 2 || segments > 1024)
    throw RangeError('Expected an even sphere resolution from 8 to 1024');
  const materials = {
    shell, brass: { color: [.92,.56,.2], metalness: 1, roughness: .24 },
    plinth: { color: [.045,.067,.092], metalness: .83, roughness: .29 },
    ocean: { color: [.012,.24,.28], metalness: .52, roughness: .18 },
    coral: { color: [.64,.082,.026], metalness: .23, roughness: .23 },
    pearl: { color: [.76,.7,.56], metalness: .09, roughness: .29 },
    stage: { color: [1,1,1], roughness: 1, albedo: backdrop }
  };
  const parts = [];
  function add(id, material, geometry, position = [0,0,0], rotation = [0,0,0]) {
    parts.push({ id, material, ...geometry, position, rotation });
  }
  add('sweep', 'stage', sweep());
  add('foot', 'plinth', disc(.8, 0, .086, .016));
  add('lower trim', 'brass', disc(.78, .086, .112, .006));
  add('barrel', 'plinth', disc(.734, .112, .21, .014));
  add('upper trim', 'brass', disc(.727, .21, .23, .006));
  add('seat', 'plinth', disc(.69, .23, .25, .005));
  add('collar', 'brass', hoop(.32, .018), [0,.25,0]);
  add('axis', 'brass', disc(.032, .245, 1.54, .006, 32));
  add('hub', 'plinth', disc(.095, .245, .335, .018, 48));
  add('bead', 'brass', ball(.075, 28), [0,.34,0]);
  add('planet', 'ocean', ball(.295, 56), centre);
  add('equator', 'brass', hoop(.293, .009, 72), centre, [14,0,-24]);
  add('pole', 'brass', ball(.049, 24), [0,1.545,0]);

  function orbit(name, radius, pitch, roll, angle, size, enamel) {
    add(name, 'brass', hoop(radius, .014), centre, [pitch,0,roll]);
    const a = angle*PI/180, p = pitch*PI/180, r = roll*PI/180;
    const x = radius*cos(a), y = -radius*sin(a)*sin(p), z = radius*sin(a)*cos(p);
    add(name+' moon', enamel, ball(size, 32), [x*cos(r)-y*sin(r), centre[1]+x*sin(r)+y*cos(r), z]);
  }
  orbit('inner', .615, 29, -30, 123, .103, 'coral');
  orbit('outer', .816, 49, 54, 13, .102, 'pearl');
  add('globe', 'shell', ball(1,segments), centre);
  const camera = { fov: 28, target: [0,1.01,0], distance: 5.65, yaw: 0, pitch: 9 };
  return { scene: { materials, parts }, camera };
}
