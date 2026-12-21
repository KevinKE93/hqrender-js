// A +Z camera with 10% clearance at the nearest face of the world-space box.
export function fit(min, max) {
  const target = min.map((v,i) => (max[i]+v)/2);
  const [x,y,z] = target.map((v,i) => v-min[i]);
  const fov = 30;
  const distance = z + 1.1*Math.max(x,y,z*.05,1e-8) / Math.tan(fov*Math.PI/360);
  return { target, yaw:0, pitch:0, roll:0, fov, distance };
}
