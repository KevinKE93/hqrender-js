// The original map remains the performance baseline. These variants only
// edit a fresh scene and leave the shared geometry buffers intact.
export function raceLighting(scene, mode) {
  const physical=mode==='coated' || mode==='wet';
  const wet=mode==='wet';
  const lighting={background:[.08,.06,.25],reflection:.16};
  if (mode!=='classic') {
    const m=scene.materials;
    for (const name of ['coral','blue','amber']) {
      m[name].reflection=physical ? 1.65 : .67/.16;
      if (physical) Object.assign(m[name],{clearcoat:.68,clearcoatRoughness:.17});
    }
    m.glass.reflection=(physical ? .49 : .67)/.16;
    if (physical) {
      scene.parts=scene.parts.filter(p=>p.material!=='shadow');
      Object.assign(lighting,{toneMapping:'filmic',shadowStrength:.94,fill:.72,rim:.62});
      if (wet) {
        Object.assign(m.road,{roughness:.71,reflection:.18});
        lighting.groundReflection={planeY:0,strength:.42,maxDistance:18};
      }
    }
  }
  return {shading:physical?'cook-torrance':'classic',shadowMapSize:physical?512:0,lighting};
}

export function followTraffic(traffic) {
  // A fixed scale keeps the shadow texel footprint stable while driving.
  return {center:[0,.6,traffic[0].position[2]-4.8],radius:9};
}
