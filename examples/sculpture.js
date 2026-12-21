// The analytic frame is periodic, so the three-lobed sweep closes without
// accumulating a twist or duplicating vertices at the seam.
const { PI, cos, sin, hypot } = Math;
const count = 540;
const unit = v => {
  const inv = 1 / hypot(...v);
  return v.map(x => x * inv);
};
const cross = ([x,y,z], [a,b,c]) => [y*c-z*b, z*a-x*c, x*b-y*a];

function section(_, i) {
  const t = i * (2*PI/count);
  const center = [8*(sin(t)+2*sin(2*t)), 8*(2*cos(2*t)-cos(t)), 10*sin(3*t)];
  const tangent = unit([8*(cos(t)+4*cos(2*t)), 8*(sin(t)-4*sin(2*t)), 30*cos(3*t)]);
  const side = unit([-tangent[1], tangent[0], 0]);
  const normal = cross(tangent, side);
  const bank = .36 + .94*sin(3*t-.64) + .36*cos(2*t-.3);
  const a = side.map((s,k) => s*cos(bank) + normal[k]*sin(bank));
  const b = side.map((s,k) => normal[k]*cos(bank) - s*sin(bank));
  return { center, a, b };
}

function sweep(frames, id, material, offset, width, height, power, steps) {
  const positions = new Float32Array(3*count*steps);
  const normals = new Float32Array(positions.length);
  const indices = new Uint16Array(6*count*steps);
  const shape = v => Math.sign(v) * Math.pow(Math.abs(v), power);
  const ring = Array.from({length:steps}, (_,j) => {
    const t = 2*PI*j/steps;
    return [offset + width*shape(cos(t)), height*shape(sin(t))];
  });
  const vertex = (i,j) => ((i+count)%count)*steps + (j+steps)%steps;
  let at = 0;
  for (let i=0; i<count; i++) {
    const {center,a,b} = frames[i];
    for (let j=0; j<steps; j++) {
      const [x,y] = ring[j];
      const v = vertex(i,j);
      for (let k=0; k<3; k++) positions[3*v+k] = center[k] + x*a[k] + y*b[k];
      const next = vertex(i+1,j+1);
      indices[at++] = v;
      indices[at++] = vertex(i,j+1);
      indices[at++] = next;
      indices[at++] = v;
      indices[at++] = next;
      indices[at++] = vertex(i+1,j);
    }
  }
  // Both derivatives wrap at the seam. This includes the changing bank
  // of the ribbon, which is particularly visible in the grazing highlights.
  for (let i=0; i<count; i++) {
    for (let j=0; j<steps; j++) {
      const u = 3*vertex(i,j+1), v = 3*vertex(i,j-1);
      const s = 3*vertex(i+1,j), t = 3*vertex(i-1,j);
      const x = positions[u]-positions[v], y = positions[u+1]-positions[v+1], z = positions[u+2]-positions[v+2];
      const a = positions[s]-positions[t], b = positions[s+1]-positions[t+1], c = positions[s+2]-positions[t+2];
      const nx = y*c-z*b, ny = z*a-x*c, nz = x*b-y*a;
      const k = 3*vertex(i,j), inv = 1/Math.sqrt(nx*nx+ny*ny+nz*nz);
      normals[k] = nx*inv;
      normals[k+1] = ny*inv;
      normals[k+2] = nz*inv;
    }
  }
  return { id, material, positions, normals, indices };
}

export function createSculpture() {
  const frames = Array.from({length:count}, section);
  const materials = {
    ribbon: { color:[.885,.105,.052], metalness:.785, roughness:.235, finish:'satin' },
    edge: { color:[.98,.69,.39], metalness:.96, roughness:.16, finish:'plain' }
  };
  const parts = [
    sweep(frames, 'body', 'ribbon', 0, 4.02, 1.44, .73, 48),
    sweep(frames, 'inside', 'edge', -4.395, .33, .86, .8, 20),
    sweep(frames, 'outside', 'edge', 4.395, .33, .86, .8, 20)
  ];
  const smooth = p => p*p*(3-2*p);
  function pose(progress, time = 0) {
    const t = smooth(progress);
    // Keep the trim aligned with the body throughout the turn.
    const rotation = [-17*sin(t*PI), 56*t, -106*t + 2*sin(.42*time)];
    return Object.fromEntries(parts.map(({id}) => [id, {rotation}]));
  }
  function camera(progress) {
    const t = smooth(progress);
    return { target:[1.8*(1-t),1.25*(1-t),0], yaw:8, pitch:-8, roll:11, fov:26, distance:121 + 7*t };
  }
  return { scene:{materials, parts}, pose, camera };
}
