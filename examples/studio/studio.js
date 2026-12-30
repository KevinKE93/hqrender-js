import { createStudio, materialPreset } from '../../src/index.js';
import { viewerProfile } from '../../src/viewer.js';
import { orbit } from '../../src/controls.js';
import { captureImage } from '../../src/capture.js';
import { download, localFiles } from './files.js';
import { createSpeaker } from '../finishes.js';
import { createGallery } from '../lighting.js';
import { dusk } from './dusk.js';
import { createOrrery } from '../orrery.js';
import { createArcade } from '../arcade.js';
import { raceLighting, followTraffic } from '../race-lighting.js';

const $ = selector => document.querySelector(selector);
const canvas = $('canvas');
const controls = ['ambient', 'diffuse', 'specular', 'reflection'];
const scenes = {
  speaker: { title: 'Desktop speaker', category: '01 / Product', material: 'gold',
    lighting: { rotation: -4, key: .95, fill: .53, rim: .63, ambient: 1.1, diffuse: .95, specular: .88, reflection: 1.08 } },
  orrery: { title: 'Celestial orrery', category: '02 / Geometry', material: 'glass',
    lighting: { rotation: 0, key: 1, fill: 1, rim: 1, ambient: 1, diffuse: 1, specular: 1, reflection: 1 } },
  arcade: { title: 'Night shift', category: '03 / Motion',
    lighting: { rotation: 0, key: 1, fill: 1, rim: 1, ambient: 1, diffuse: 1, specular: 1, reflection: .16 } }
};

function message(text) {
  $('#message').textContent = text;
  $('#message').hidden = !text;
  $('header').inert = $('aside').inert = !!text;
}

function start() {
  let studio, rig, local;
  const look = $('#look');
  const raceMode = () => look.value==='auto' ? (budget.samples>=4 ? 'coated' : 'fast') : look.value;
  const environments = { gallery: createGallery(), studio: null };
  const seek = $('#seek');
  const profile = $('#quality');
  const count = new Intl.NumberFormat('en-US');
  let budget = viewerProfile(profile.value);
  let current, material, race, cars, releaseOrbit;
  let frame = 0, playing = false, seconds = 0, previous = 0, lost = false;
  let aspectScale = 1, baseDistance, moving = false, settle;

  function requestDraw() {
    if (!frame && !lost && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function quality() {
    const { interactionQuality, ...still } = budget;
    const { maxPixels, samples, occlusion } = interactionQuality;
    studio.setQuality({...(playing || moving ? { maxPixels, samples, occlusion } : still),
      shadowMapSize:rig?.shadowMapSize ?? 0});
    requestDraw();
  }

  function move(camera) {
    studio.setCamera(camera);
    if (!moving) {
      moving = true;
      quality();
    } else requestDraw();
    clearTimeout(settle);
    settle = setTimeout(() => { moving = false; quality(); }, budget.interactionQuality.settleMs);
  }

  function playback(on) {
    if (on && seconds >= Number(seek.max)) seconds = 0;
    playing = on;
    previous = 0;
    $('#play').textContent = on ? 'Pause' : 'Play';
    if (studio) quality();
  }

  function track(input) {
    input.style.setProperty('--value', (100 * input.valueAsNumber / input.max) + '%');
  }

  function draw(now) {
    frame = 0;
    if (lost) return;
    if (race) {
      if (playing) {
        if (previous) seconds = Math.min(Number(seek.max), seconds + (now - previous) / 1000);
        previous = now;
        if (seconds >= Number(seek.max)) playback(false);
      }
      seek.value = seconds;
      track(seek);
      $('#time').textContent = seconds.toFixed(2) + ' s';
      const { camera, traffic } = race.pose(seconds * 60);
      studio.setCamera(camera);
      if (rig.shadowMapSize) studio.setLighting({shadowFocus:followTraffic(traffic)});
      for (const { id, car } of cars) studio.setTransform(id, traffic[car]);
    }
    const { width, height, triangles, samples } = studio.render();
    $('#pixels').textContent = width + ' × ' + height;
    $('#triangles').textContent = count.format(triangles);
    $('#samples').textContent = samples ? samples + '× MSAA' : 'MSAA off';
    if (playing) requestDraw();
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    studio.resize(w, h, devicePixelRatio);
    if (!race) {
      const factor = Math.max(1, (current === 'speaker' ? 1.33 : 1) * h / w);
      studio.setCamera({ distance: studio.getSettings().camera.distance * factor / aspectScale });
      aspectScale = factor;
    }
    requestDraw();
  }

  function globe() {
    const { scene, camera } = createOrrery(materialPreset(material), Number($('#segments').value));
    // The fixed cyclorama would block views from behind the globe.
    scene.parts = scene.parts.filter(part => part.id !== 'sweep');
    studio.setScene(scene);
    requestDraw();
    return { ...camera, fov: 31, target: [0, .95, 0] };
  }

  function settings() {
    const { shading, ibl, lighting, quality } = studio.getSettings();
    const code = ["const profile = viewerProfile('" + profile.value + "');",
      "const studio = createStudio(canvas, {", "  ...profile, shading: '" + shading + "',",
      "  ibl: '" + ibl + "', shadowMapSize: " + quality.shadowMapSize, "});"];
    if (race) {
      code.push("const { scene, pose } = createArcade();", "raceLighting(scene, '" + raceMode() + "');",
        "const { traffic, camera } = pose(" + Math.round(seconds * 60) + ");", "studio.setCamera(camera);");
    }
    code.push('studio.setScene(scene);');
    if (race) {
      code.push('for (const p of scene.parts) {', '  if (p.car >= 0) studio.setTransform(p.id, traffic[p.car]);', '}');
    } else if (local) {
      code.splice(code.length - 1, 0, 'const model = await loadModel(file);', 'const scene = model.scene;');
      code.push('studio.setCamera(' + JSON.stringify(studio.getSettings().camera) + ');');
    } else code.push("studio.setMaterial('shell',\n  materialPreset('" + material + "'));");
    const environmentsCode = { gallery: 'createGallery()', dusk: 'dusk()', studio: 'null' };
    code.push('studio.setLighting({', '  environment: ' + environmentsCode[$('#environment').value] + ',');
    if (race && rig.shadowMapSize) code.push('  shadowFocus: followTraffic(traffic),');
    if (lighting.groundReflection) code.push('  groundReflection: ' + JSON.stringify(lighting.groundReflection) + ',');
    for (const key of ['background', 'toneMapping', 'key', 'fill', 'rim', 'shadowStrength', 'rotation', ...controls])
      code.push('  ' + key + ': ' + JSON.stringify(lighting[key]) + ',');
    code.push('});', 'studio.render();');
    $('#snippet').textContent = code.join('\n');
  }

  function swatches() {
    for (const button of document.querySelectorAll('[data-material]')) {
      const selected = button.dataset.material === material;
      button.setAttribute('aria-pressed', selected);
      if (selected) $('#finish').textContent = button.ariaLabel;
    }
  }

  function environment() {
    const name = $('#environment').value;
    if (name === 'dusk') environments.dusk ??= dusk();
    studio.setLighting({ environment: environments[name] });
    requestDraw();
  }

  function select(name, keepTime=false) {
    cancelLoad();
    $('#feedback').hidden = true;
    const previousCamera = keepTime && !race ? studio.getSettings().camera : null;
    const previousScale = aspectScale;
    const previousLighting = keepTime ? Object.fromEntries(controls.map(k => [k, $('#' + k).valueAsNumber])) : {};
    clearTimeout(settle);
    moving = false;
    playback(false);
    if (!keepTime) seconds = 0;
    releaseOrbit?.();
    releaseOrbit = null;
    studio?.dispose();
    if (name !== 'local') { local?.dispose(); local = null; }
    current = name;
    const scene = scenes[name];
    if (!keepTime) material = scene.material;
    race = name === 'arcade' ? createArcade() : null;
    rig = race ? raceLighting(race.scene, raceMode()) : null;
    const physical=budget.samples>0;
    studio=createStudio(canvas,{...budget,
      shading:rig?.shading ?? (physical?'cook-torrance':'classic'),
      ibl:physical?'ggx':'classic'});
    cars = race?.scene.parts.filter(part => part.car >= 0);
    $('#category').textContent = scene.category;
    $('h1').textContent = scene.title;
    $('#mesh').hidden = name !== 'orrery';
    $('#drive').hidden = !race;
    $('#surface').hidden = !!race || !!local;
    if (!keepTime) {
      $('#segments').value = '128';
      $('#environment').value = race ? 'studio' : 'gallery';
    }
    $('#hint').textContent = race ? '' : 'Drag to orbit · Scroll or pinch to zoom';
    canvas.tabIndex = race ? -1 : 0;
    canvas.setAttribute('aria-label', race ? scene.title : scene.title + '. Arrow keys to orbit, plus or minus to zoom.');
    for (const b of document.querySelectorAll('[data-scene]')) b.setAttribute('aria-pressed', b.dataset.scene === name);
    studio.setLighting({ ...scene.lighting, ...rig?.lighting, ...previousLighting, background: race ? [.08, .06, .25] : 'transparent' });
    environment();
    for (const key of controls) {
      const input = $('#' + key);
      input.value = previousLighting[key] ?? scene.lighting[key];
      input.labels[0].querySelector('span').textContent = input.valueAsNumber.toFixed(2);
      track(input);
    }
    if (race) {
      studio.setScene(race.scene);
    } else {
      let camera;
      if (local) {
        studio.setScene(local.scene);
        camera = local.camera;
      } else if (name === 'speaker') {
        studio.setScene(createSpeaker(materialPreset(material)));
        camera = { target: [0,-4,2], distance: 470, yaw: 29, pitch: 20, fov: 18 };
      } else camera = globe();
      studio.setCamera(previousCamera ?? { ...camera, roll: 0 });
      baseDistance = camera.distance;
      aspectScale = previousCamera ? previousScale : 1;
      releaseOrbit = orbit(canvas, studio, move, { minDistance: camera.distance / 2, maxDistance: camera.distance * 4 });
      swatches();
    }
    quality();
    settings();
    resize();
  }

  function feedback(error) {
    $('#feedback').textContent = error.message;
    $('#feedback').hidden = false;
  }
  const cancelLoad = localFiles($('#file'), $('#drop'), (model, title) => {
    // Check GPU resources before relinquishing the previous scene.
    studio.setScene(model.scene);
    local?.dispose();
    local = model;
    scenes.local = { title, category: model.format.toUpperCase() + ' / Local', lighting: scenes.speaker.lighting };
    select('local');
  }, feedback);
  $('#open').onclick = () => $('#file').click();
  $('#png').onclick = async () => {
    $('#png').disabled = true;
    $('#feedback').hidden = true;
    try {
      const image = await captureImage(studio, { background: 'transparent' });
      download(image, 'hqrender.png');
    } catch (error) { feedback(error); }
    finally { $('#png').disabled = false; }
  };
  for (const key of controls) {
    const label = document.createElement('label');
    label.textContent = key[0].toUpperCase() + key.slice(1);
    const output = document.createElement('span');
    output.setAttribute('aria-hidden', 'true');
    const input = document.createElement('input');
    Object.assign(input, { id: key, type: 'range', min: 0, max: 2, step: .01 });
    label.htmlFor = key;
    label.append(output, input);
    $('#sliders').append(label);
    input.oninput = () => {
      output.textContent = input.valueAsNumber.toFixed(2);
      track(input);
      studio.setLighting({ [key]: input.valueAsNumber });
      settings();
      requestDraw();
    };
  }
  for (const b of document.querySelectorAll('[data-scene]')) {
    b.onclick = () => { if (current !== b.dataset.scene) select(b.dataset.scene); };
  }
  for (const b of document.querySelectorAll('[data-material]')) {
    b.title = b.ariaLabel;
    b.onclick = () => {
      material = b.dataset.material;
      studio.setMaterial('shell', materialPreset(material));
      swatches();
      settings();
      requestDraw();
    };
  }
  canvas.onkeydown = event => {
    if (race || lost) return;
    const { yaw, pitch, distance } = studio.getSettings().camera;
    const patch = {
      ArrowLeft: { yaw: yaw - 10 }, ArrowRight: { yaw: yaw + 10 },
      ArrowUp: { pitch: Math.min(89, pitch + 10) }, ArrowDown: { pitch: Math.max(-89, pitch - 10) },
      '+': { distance: Math.max(baseDistance / 2, distance * .9) }, '-': { distance: Math.min(baseDistance * 4, distance / .9) }
    }[event.key];
    if (patch) { event.preventDefault(); move(patch); }
  };
  $('#segments').onchange = globe;
  $('#environment').onchange = () => { environment(); settings(); };
  $('#reset').onclick = () => {
    profile.value = look.value = 'auto';
    budget = viewerProfile();
    select(current);
  };
  function applyMode() {
    const resume=playing;
    select(current,true);
    if (resume) playback(true);
  }
  look.onchange = applyMode;
  profile.onchange = () => {
    const oldMode=raceMode(), wasPhysical=budget.samples>0;
    budget = viewerProfile(profile.value);
    if ((race && raceMode()!==oldMode) || wasPhysical !== (budget.samples>0)) applyMode();
    else { quality(); settings(); }
  };
  $('#play').onclick = () => { playback(!playing); settings(); };
  seek.oninput = () => { seconds = seek.valueAsNumber; previous = 0; settings(); requestDraw(); };
  document.onvisibilitychange = () => {
    if (document.hidden && playing) playback(false);
    if (!document.hidden) requestDraw();
  };
  canvas.addEventListener('webglcontextlost', () => {
    lost = true;
    playback(false);
    message('Graphics context lost. Waiting for the browser to restore it.');
  });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; message(''); resize(); });
  const observer = new ResizeObserver(resize);
  select(location.hash === '#arcade' ? 'arcade' : 'speaker');
  observer.observe(canvas);
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    clearTimeout(settle);
    cancelAnimationFrame(frame);
    observer.disconnect();
    releaseOrbit?.();
    studio.dispose();
    local?.dispose();
  });
}

try { start(); } catch (error) { message(error.message); console.error(error); }
