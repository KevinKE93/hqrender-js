import { createStudio, materialPreset } from '../src/index.js';
import { orbit } from '../src/controls.js';
import { viewerProfile } from '../src/viewer.js';
import { decodeHDR } from '../src/hdr.js';
import { encodeGLB } from '../src/export.js';
import { encodeScene } from '../src/codec.js';
import { captureImage } from '../src/capture.js';
import { createGallery } from '../examples/lighting.js';
import { createSpeaker } from '../examples/finishes.js';
import { createLens } from '../examples/lens.js';
import { createOrrery } from '../examples/orrery.js';
import { createArcade } from '../examples/arcade.js';
import { raceLighting, followTraffic } from '../examples/race-lighting.js';
import { dusk } from '../examples/studio/dusk.js';
import { download, localFiles } from '../examples/studio/files.js';

const $ = id => document.getElementById(id);
const canvas = document.querySelector('canvas');
const number = key => $(key).valueAsNumber;
let zh = navigator.language.toLowerCase().startsWith('zh');
const t = pair => pair.split('|')[zh ? 1 : 0];
let timeout;
function notice(text) {
  clearTimeout(timeout);
  $('notice').textContent = text;
  $('notice').hidden = !text;
  timeout = setTimeout(() => $('notice').hidden = true, 5500);
}
function translate() {
  document.documentElement.lang = zh ? 'zh-CN' : 'en';
  for (const el of document.querySelectorAll('[data-zh]')) {
    el.dataset.en ??= el.textContent;
    el.textContent = zh ? el.dataset.zh : el.dataset.en;
  }
  for (const el of document.querySelectorAll('[data-label]'))
    el.title = el.ariaLabel = t(el.dataset.label);
  const graph = JSON.parse($('schema').textContent);
  graph['@graph'].find(node => node['@type'] === 'FAQPage').mainEntity =
    [...document.querySelectorAll('#faq details')].map(item => ({
      '@type':'Question', name:item.querySelector('summary').textContent,
      acceptedAnswer:{ '@type':'Answer', text:item.querySelector('p').textContent }
    }));
  $('schema').textContent = JSON.stringify(graph);
}
for (const button of document.querySelectorAll('[data-copy]')) {
  button.onclick = async () => {
    const el = $(button.dataset.copy);
    try {
      await navigator.clipboard.writeText(el.textContent);
      notice(t('Copied|已复制'));
    } catch {
      const range = document.createRange();
      range.selectNodeContents(el);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      notice(t('Press Ctrl+C or ⌘C to copy|按 Ctrl+C 或 ⌘C 复制'));
    }
  };
}
const finishes = {
  gold:'Gold|黄金', brushedSteel:'Brushed steel|拉丝钢', ceramic:'Ceramic|陶瓷',
  leather:'Leather|皮革', glass:'Glass|玻璃', mattePlastic:'Matte plastic|哑光塑料'
};
const cycles = {
  speaker:Object.keys(finishes),
  orrery:['glass','gold','ceramic','brushedSteel'],
  arcade:['classic','fast','coated','wet']
};
const barrels = { graphite:'Graphite|石墨灰', silver:'Silver|银白', copper:'Copper|赤铜', cobalt:'Cobalt|钴蓝' };
const colors = { graphite:[.065,.073,.084], silver:[.49,.56,.63], copper:[.64,.27,.115], cobalt:[.037,.088,.255] };
const titles = {
  speaker:['Product design|产品设计','Desktop speaker|桌面音箱'],
  lens:['Optics|光学镜头','35 mm ƒ/1.8|35 mm ƒ/1.8'],
  orrery:['Geometry|几何结构','Celestial orrery|天球仪'],
  arcade:['Motion|动态场景','Night shift|夜间赛车']
};
const lightRanges = {
  ambient:['Ambient|环境光',0,2], diffuse:['Diffuse|漫反射',0,2], specular:['Specular|高光',0,2],
  reflection:['Reflection|反射',0,2], rotation:['Light angle|光源角度',-180,180,1], exposure:['Exposure|曝光',0,3]
};
const surfaceRanges = {
  roughness:['Roughness|粗糙度',0,1], clearcoat:['Clearcoat|清漆',0,1],
  clearcoatRoughness:['Coat roughness|清漆粗糙度',0,1],
  ior:['IOR|折射率 IOR',1,2.4], dispersion:['Dispersion|色散',0,.12,.001]
};
function track(key, value) {
  const input = $(key);
  input.value = value;
  const v = input.valueAsNumber;
  input.style.setProperty('--value', 100 * (v-input.min)/(input.max-input.min) + '%');
  const suffix = { spread:'%', rotation:'°', seek:' s' }[key] || '';
  document.querySelector('output[for="' + key + '"]').value = v.toFixed(key === 'spread' || Number(input.step) === 1 ? 0 : key === 'dispersion' ? 3 : 2) + suffix;
}
function sliders(container, ranges, change) {
  for (const [key,[label,min,max,step=.01]] of Object.entries(ranges)) {
    const row = document.createElement('label');
    row.className = 'range';
    row.innerHTML = `<span data-zh="${label.split('|')[1]}">${label.split('|')[0]}</span>
      <input type="range" id="${key}" min="${min}" max="${max}" step="${step}"><output for="${key}"></output>`;
    $(container).append(row);
    $(key).oninput = () => { track(key,number(key)); change(key); };
  }
}
function start() {
  let studio, defaults, release, model, current, local, filename, surface, rig, look, lensGlass;
  let lighting, environment, scale, playing = false, demo = null, clear = false;
  let frame = 0, last = 0, playhead = 0, lensProgress = 0, hdrTicket = 0, lost = false;
  const environments = { gallery:createGallery(), studio:null };
  const edits = new Map();
  function budget() {
    const level = $('quality').value;
    const { maxPixels, samples, occlusion } = viewerProfile(level);
    return level === 'compact' ? { maxPixels, samples, occlusion }
      : { maxPixels:Math.max(maxPixels,4_200_000), samples:4, occlusion:true };
  }
  const raceMode = () => $('look').value === 'auto' ? (budget().samples >= 4 ? 'coated' : 'fast') : $('look').value;
  const isRace = () => current === 'arcade';
  const isLens = () => current === 'lens';
  const shell = () => current === 'speaker' || current === 'orrery';
  const preset = () => edits.get(surface)?.preset ?? ({ speaker:'gold', orrery:'glass', lens:'graphite' }[current]);
  const background = () => isRace() && !clear ? [.08,.06,.25] : 'transparent';

  function request() {
    if (!frame && !document.hidden && !lost) frame = requestAnimationFrame(draw);
  }
  function quality() {
    studio.setQuality({...budget(),shadowMapSize:rig?.shadowMapSize ?? 0});
    request();
  }
  function motionLabels() {
    $('play').textContent = playing || demo ? t('Pause|暂停') : t('Play|播放');
    $('demo').setAttribute('aria-pressed',!!demo);
    $('demo').querySelector('span').textContent = demo ? t('Stop Demo|暂停演示') : t('Auto Demo|自动演示');
    $('demo').title = t('Toggle demo (Space)|空格键开关演示');
    $('paint-mode').hidden = !isRace();
    if (isRace()) $('paint-mode').textContent = $('look').querySelector('[value="'+look+'"]').textContent;
  }
  function stopDemo() {
    if (!demo) return;
    demo = null;
    motionLabels();
  }
  function toggleDemo() {
    if (demo) return stopDemo();
    playing = false;
    last = 0;
    demo = { elapsed:0, camera:studio.getSettings().camera, rotation:lighting.rotation,
      start:playhead, phase:Math.acos(1-number('spread')/50), step:-1 };
    if (isLens()) demo.framing = lensFraming(demo.camera);
    motionLabels();
    request();
  }
  function view(patch) {
    stopDemo();
    studio.setCamera(patch);
    request();
  }
  function aspect(w,h) {
    const width = current === 'speaker' ? 1.36 : isLens() ? 1.02 + number('spread')*.004 : 1;
    return isRace() ? 1 : Math.max(1,width*h/w);
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    studio.resize(w,h,devicePixelRatio);
    const next = aspect(w,h);
    if (next !== scale) studio.setCamera({distance:studio.getSettings().camera.distance*next/scale});
    scale = next;
    request();
  }
  function lensCamera() {
    const camera = model.camera(lensProgress);
    camera.distance *= 1.15 - .15*lensProgress;
    return camera;
  }
  function lensFraming(camera) {
    const base = lensCamera();
    return {yaw:camera.yaw-base.yaw,pitch:camera.pitch-base.pitch,zoom:camera.distance/(base.distance*scale)};
  }
  // Preserve the user's framing when taking over the animated lens with the slider.
  function moveLens(value,framing,turn = 0) {
    track('spread',value);
    spread();
    const camera = lensCamera();
    scale = aspect(canvas.clientWidth,canvas.clientHeight);
    camera.distance *= scale*framing.zoom;
    camera.yaw += framing.yaw + turn;
    camera.pitch = Math.max(-89,Math.min(89,camera.pitch+framing.pitch));
    studio.setCamera(camera);
  }
  function frameModel() {
    scale = 1;
    if (!isRace()) {
      const camera = isLens() ? lensCamera() : model.camera;
      studio.setCamera({roll:0,...camera});
      release?.();
      release = orbit(canvas,studio,view,{minDistance:camera.distance/4,maxDistance:camera.distance*6});
    }
    resize();
  }
  function resetView() {
    stopDemo();
    playing = false;
    if (isRace()) track('seek',playhead = 0);
    frameModel();
    motionLabels();
  }
  function animate(dt) {
    const time = demo.elapsed += dt;
    const cycle = cycles[current];
    if (cycle) {
      const step = Math.floor(time/(isRace() ? 2 : 2.2)) % cycle.length;
      if (demo.step !== step) {
        demo.step = step;
        if (isRace()) {
          $('look').value = cycle[step];
          if (look !== cycle[step]) changePaint();
        } else if (preset() !== cycle[step]) choose(cycle[step]);
      }
    }
    if (isRace()) {
      track('seek',playhead = (demo.start+time)%6);
      return;
    }
    const {yaw,pitch} = demo.camera;
    if (isLens()) {
      moveLens(50*(1-Math.cos(demo.phase+time*Math.PI/4)),demo.framing,14*Math.sin(.65*time));
    } else {
      const localMode = current === 'local';
      studio.setCamera({ yaw:(yaw + time*(localMode ? 16 : 24))%360,
        pitch:localMode ? Math.max(-89,Math.min(89,pitch+7*Math.sin(.55*time))) : pitch });
    }
    const turn = isLens() ? 18*Math.sin(.7*time) : time*10;
    lighting.rotation = (demo.rotation+turn+540)%360-180;
    studio.setLighting({rotation:lighting.rotation});
    if (number('rotation') !== Math.round(lighting.rotation)) track('rotation',lighting.rotation);
  }
  function draw(now) {
    frame = 0;
    if (lost) return;
    const dt = last ? Math.min(.5,(now-last)/1000) : 0;
    last = now;
    if (demo) animate(dt);
    if (isRace()) {
      if (playing) {
        track('seek',playhead = Math.min(6,playhead+dt));
        if (playhead >= 6) { playing = false; motionLabels(); }
      }
      const { camera, traffic } = model.pose(number('seek')*60);
      studio.setCamera(camera);
      if (rig.shadowMapSize) studio.setLighting({shadowFocus:followTraffic(traffic)});
      for (const p of model.scene.parts) if (p.car >= 0) studio.setTransform(p.id,traffic[p.car]);
    }
    const stats = studio.render();
    $('pixels').textContent = stats.width + ' × ' + stats.height;
    $('triangles').textContent = stats.triangles.toLocaleString('en-US');
    $('samples').textContent = stats.samples ? stats.samples + '× MSAA' : t('AA off|抗锯齿关');
    if ($('code').open) snippet();
    if (playing || demo) request();
  }
  function snippet() {
    const { camera, shading, ibl, quality, lighting:{environment:map,...light} } = studio.getSettings();
    const json = x => JSON.stringify(x, (k,v) => typeof v === 'number' ? Number(v.toPrecision(8)) : v);
    const lines = [
      "import { createStudio, materialPreset } from 'hqrender-js';",
      "import { viewerProfile } from 'hqrender-js/viewer';"
    ];
    if (environment === 'custom') lines.push("import { decodeHDR } from 'hqrender-js/hdr';");
    if (environment === 'gallery') lines.push("import { createGallery } from './examples/lighting.js';");
    if (environment === 'dusk') lines.push("import { dusk } from './examples/studio/dusk.js';");
    if (current === 'local') lines.push("import { loadModel } from 'hqrender-js/io';","const model = await loadModel(file);");
    else if (isRace()) lines.push("import { createArcade } from './examples/arcade.js';",
      "import { raceLighting } from './examples/race-lighting.js';","const model = createArcade();",`raceLighting(model.scene, '${look}');`);
    else if (isLens()) lines.push("import { createLens } from './examples/lens.js';","const model = createLens();");
    else if (current === 'speaker') lines.push("import { createSpeaker } from './examples/finishes.js';",
      "const model = { scene:createSpeaker(materialPreset('gold')) };");
    else lines.push("import { createOrrery } from './examples/orrery.js';",
      `const model = createOrrery(materialPreset('glass'), ${$('segments').value});`,
      "model.scene.parts = model.scene.parts.filter(p => p.id !== 'sweep');");
    lines.push(`const studio = createStudio(canvas, { ...viewerProfile('${$('quality').value}'), shading:'${shading}', ibl:'${ibl}',`,
      `  samples: ${quality.samples}, maxPixels: ${quality.maxPixels}, occlusion: ${quality.occlusion}, shadowMapSize: ${quality.shadowMapSize} });`,
      'studio.setScene(model.scene);');
    for (const [name,edit] of edits) lines.push(`studio.setMaterial(${json(name)}, ${json(edit.patch)});`);
    if (isLens()) lines.push(`studio.setMaterial('glass', { refraction:${json(lensGlass)} });`,
      `for (const [id, pose] of Object.entries(model.pose(${number('spread')/100}))) studio.setTransform(id, pose);`);
    if (isRace()) lines.push(`const { traffic } = model.pose(${json(number('seek')*60)});`,
      'for (const p of model.scene.parts) if (p.car >= 0) studio.setTransform(p.id, traffic[p.car]);');
    const env = { gallery:'createGallery()', studio:'null', dusk:'dusk()', custom:'decodeHDR(await hdrFile.arrayBuffer())' };
    lines.push(`studio.setLighting({ ...${json(light)}, environment:${env[environment]} });`,
      `studio.setCamera(${json(camera)});`,'studio.render();');
    $('snippet').textContent = lines.join('\n');
  }

  function labels() {
    const localMode = current === 'local';
    $('category').textContent = localMode ? local.format.toUpperCase() + t(' · Local| · 本地模型') : t(titles[current][0]);
    canvas.ariaLabel = document.querySelector('h1').textContent = localMode ? filename : t(titles[current][1]);
    motionLabels();
    if (!isRace()) {
      const palette = isLens() ? barrels : finishes;
      $('finish').textContent = preset() ? t(palette[preset()]) : t('Original|原材质');
      for (const btn of $('swatches').children) {
        btn.title = btn.ariaLabel = t(palette[btn.dataset.material]);
        btn.setAttribute('aria-pressed', btn.dataset.material === preset());
      }
      $('original').setAttribute('aria-pressed', !edits.has(surface));
    }
    request();
  }
  function showSurface() {
    const value = {...model.scene.materials[surface],...edits.get(surface)?.patch,...lensGlass};
    for (const key in surfaceRanges) {
      const optical = key === 'ior' || key === 'dispersion';
      $(key).closest('label').hidden = optical ? !isLens() : isLens() && key !== 'roughness';
      track(key,value[key] ?? ({roughness:.35,clearcoatRoughness:.15}[key] ?? 0));
    }
    labels();
  }
  function edit(patch, name = preset()) {
    studio.setMaterial(surface,patch);
    edits.set(surface,{preset:name,patch:{...edits.get(surface)?.patch,...patch}});
    showSurface();
  }
  function choose(name) {
    if (isLens()) return edit({color:colors[name]},name);
    const {doubleSided, ...material} = materialPreset(name);
    edit({ ...material,clearcoat:0,clearcoatRoughness:.15,refraction:null,
      albedo:null,normalMap:null,metallicRoughnessMap:null,occlusionMap:null,emissiveMap:null },name);
  }
  function spread() {
    lensProgress = number('spread')/100;
    for (const [id,pose] of Object.entries(model.pose(lensProgress))) studio.setTransform(id,pose);
  }
  function applyScene() {
    studio.setScene(model.scene);
    for (const [name, edit] of edits) studio.setMaterial(name,edit.patch);
    if (isLens()) {
      studio.setMaterial('glass',{refraction:lensGlass});
      spread();
    }
    request();
  }
  function rebuild(keepView = false, preloaded = false) {
    const previous = studio?.getSettings();
    release?.();
    release = null;
    const shading = $('shading').value;
    if (previous?.shading !== shading) {
      studio?.dispose();
      studio = createStudio(canvas,{...budget(),shading,ibl:shading === 'classic' ? 'classic' : 'ggx'});
      defaults = studio.getSettings().lighting;
      preloaded = false;
    }
    studio.setLighting({...defaults,...lighting,environment:environments[environment],background:background()});
    if (!preloaded) applyScene();
    frameModel();
    if (keepView) studio.setCamera(previous.camera);
    quality();
  }
  function globe() {
    const obj = createOrrery(materialPreset('glass'),Number($('segments').value));
    obj.scene.parts = obj.scene.parts.filter(p => p.id !== 'sweep');
    obj.camera = {...obj.camera,fov:31,target:[0,.95,0]};
    return obj;
  }
  function changePaint() {
    model = createArcade();
    look = raceMode();
    rig = raceLighting(model.scene,look);
    lighting = {...lighting,fill:1,rim:1,shadowStrength:.78,groundReflection:null,toneMapping:'classic',...rig.lighting};
    track('reflection',lighting.reflection);
    $('shading').value = rig.shading;
    $('tone').value = lighting.toneMapping;
    rebuild();
    labels();
  }
  function select(name, preloaded = false) {
    cancelLoad();
    hdrTicket++;
    notice('');
    stopDemo();
    playing = false;
    track('seek',playhead = 0);
    track('spread',0);
    $('look').value = 'auto';
    current = name;
    if (name === 'local' && location.hash) history.replaceState(history.state,'',location.pathname + location.search);
    edits.clear();
    lensGlass = rig = null;
    const race = isRace(), lens = isLens();
    let setup = {};
    if (name === 'speaker') {
      model = { scene:createSpeaker(materialPreset('gold')),
        camera:{target:[0,-4,2],distance:460,yaw:29,pitch:20,fov:18} };
      setup = {rotation:-4,key:.95,fill:.53,rim:.63,ambient:1.1,diffuse:.95,specular:.88,reflection:1.08};
    } else if (lens) {
      model = createLens();
      const {positions} = model.scene.parts.find(p => p.material === 'glass');
      let backZ = Infinity;
      for (let i=2; i<positions.length; i+=3) backZ = Math.min(backZ,positions[i]);
      lensGlass = {backZ,ior:1.52,thicknessScale:1,transmission:.98,reflection:1,dispersion:.05};
      setup = {key:.4,fill:.4,rim:.4,reflectionCompression:.8};
    } else if (name === 'orrery') model = globe();
    else if (name === 'local') model = local;
    surface = lens ? 'barrel' : shell() ? 'shell' : $('slot').value;
    $('surface').hidden = race;
    $('paint').hidden = $('drive').hidden = !race;
    $('hint').hidden = race || lens;
    $('explode').hidden = !lens;
    $('segments').closest('label').hidden = name !== 'orrery';
    $('slot').closest('label').hidden = name !== 'local' || $('slot').length < 2;
    $('original').hidden = name !== 'local';
    canvas.tabIndex = race ? -1 : 0;
    for (const btn of document.querySelectorAll('[data-scene]')) btn.setAttribute('aria-pressed',btn.dataset.scene === name);
    $('swatches').replaceChildren(...Object.keys(lens ? barrels : finishes).map(key => {
      const btn = document.createElement('button');
      btn.dataset.material = key;
      btn.onclick = () => { stopDemo(); choose(key); };
      return btn;
    }));
    lighting = {ambient:1,diffuse:1,specular:1,reflection:1,rotation:0,exposure:1,toneMapping:'classic',...setup};
    for (const key in lightRanges) track(key,lighting[key]);
    $('environment').value = environment = race ? 'studio' : 'gallery';
    if (race) return changePaint();
    $('shading').value = 'cook-torrance';
    $('tone').value = lighting.toneMapping;
    rebuild(false,preloaded);
    showSurface();
  }
  const fail = error => notice(error.message);
  async function openHDR(file) {
    if (!file) return;
    const ticket = ++hdrTicket;
    try {
      if (file.size > 64*1024*1024) throw Error('HDR limit: 64 MiB');
      const bytes = await file.arrayBuffer();
      if (ticket !== hdrTicket) return;
      const map = decodeHDR(bytes);
      studio.setLighting({environment:map});
      environments.custom = map;
      const item = $('environment').querySelector('[value=custom]');
      item.textContent = file.name;
      item.hidden = false;
      $('environment').value = environment = 'custom';
      request();
    } catch (e) { if (ticket === hdrTicket) fail(e); }
  }
  const cancelLoad = localFiles($('file'),$('drop'),(next, file) => {
    const ids = [...new Set(next.scene.parts.map(p => p.material))];
    if (!ids.length) throw Error(t('No meshes|未找到可渲染网格'));
    studio.setScene(next.scene);
    local?.dispose();
    local = next;
    filename = file;
    $('slot').replaceChildren(...ids.map(id => new Option(next.materialNames[id] || id,id)));
    document.querySelector('[data-scene=local]').hidden = false;
    select('local',true);
  },fail,openHDR);
  $('hdr').onchange = () => { openHDR($('hdr').files[0]); $('hdr').value = ''; };
  $('open').onclick = () => { stopDemo(); $('file').click(); };
  $('slot').onchange = () => { surface = $('slot').value; showSurface(); };
  $('original').onclick = () => { edits.delete(surface); applyScene(); showSurface(); };
  $('environment').onchange = () => {
    const name = $('environment').value;
    hdrTicket++;
    if (name === 'load') { $('environment').value = environment; return $('hdr').click(); }
    if (name === 'dusk') environments.dusk ??= dusk();
    studio.setLighting({environment:environments[name]});
    environment = name;
    request();
  };
  $('shading').onchange = () => rebuild(true);
  $('tone').onchange = () => {
    lighting.toneMapping = $('tone').value;
    studio.setLighting({toneMapping:lighting.toneMapping});
    request();
  };
  $('segments').onchange = () => { model = globe(); applyScene(); };
  $('look').onchange = () => { stopDemo(); changePaint(); };
  $('quality').onchange = () => isRace() && look !== raceMode() ? changePaint() : quality();
  $('reset').onclick = resetView;
  $('demo').onclick = toggleDemo;
  canvas.addEventListener('pointerdown',stopDemo);
  canvas.ondblclick = resetView;
  document.addEventListener('keydown',event => {
    if (event.code !== 'Space' || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
      event.target.isContentEditable || event.target.closest('button, input, select, textarea, summary, a')) return;
    event.preventDefault();
    toggleDemo();
  });
  document.querySelector('aside').addEventListener('input',stopDemo,true);
  $('clear').onclick = () => {
    clear = !clear;
    $('clear').setAttribute('aria-pressed',clear);
    canvas.parentElement.classList.toggle('grid',clear);
    studio.setLighting({background:background()});
    request();
  };
  $('spread').oninput = () => {
    stopDemo();
    moveLens(number('spread'),lensFraming(studio.getSettings().camera));
    request();
  };
  $('play').onclick = () => {
    if (demo) return stopDemo();
    if (playhead >= 6) track('seek',playhead = 0);
    playing = !playing;
    last = 0;
    motionLabels();
    request();
  };
  $('seek').oninput = () => { stopDemo(); track('seek',playhead = number('seek')); request(); };
  $('code').ontoggle = request;
  $('lang').onclick = () => { zh = !zh; translate(); labels(); };
  function sharedScene() {
    const name = location.hash.slice(1);
    return Object.hasOwn(titles,name) ? name : null;
  }
  for (const btn of document.querySelectorAll('[data-scene]')) btn.onclick = () => {
    const name = btn.dataset.scene;
    select(name);
    if (name !== 'local') history.replaceState(history.state,'','#'+name);
  };
  window.addEventListener('hashchange',() => {
    const name = sharedScene();
    if (name && name !== current) select(name);
  });
  document.querySelector('#reels a[href="#lens"]').onclick = event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    document.querySelector('[data-scene=lens]').click();
    $('workbench').scrollIntoView();
    canvas.focus({preventScroll:true});
  };
  sliders('light-sliders',lightRanges,key => {
    lighting[key] = number(key);
    studio.setLighting({[key]:lighting[key]});
    request();
  });
  sliders('material-sliders',surfaceRanges,key => {
    if (key === 'ior' || key === 'dispersion') {
      lensGlass[key] = number(key);
      studio.setMaterial('glass',{refraction:lensGlass});
      request();
    } else edit({[key]:number(key)});
  });
  canvas.onkeydown = event => {
    if (isRace()) return;
    const {yaw,pitch,distance} = studio.getSettings().camera;
    const patch = {ArrowLeft:{yaw:yaw-8},ArrowRight:{yaw:yaw+8},ArrowUp:{pitch:Math.min(89,pitch+8)},
      ArrowDown:{pitch:Math.max(-89,pitch-8)},'+':{distance:distance*.9},'-':{distance:distance/.9}}[event.key];
    if (patch) { event.preventDefault(); view(patch); }
  };
  $('output').onchange = () => {
    const option = $('output').selectedOptions[0];
    const format = {png:'4K PNG',square:'1:1 PNG',jpeg:'JPEG',webp:'WebP',glb:'GLB',sgl:'SGL'}[option.value];
    const label = $('save').querySelector('span');
    label.textContent = label.dataset.en = label.dataset.zh = format;
    $('save').title = $('save').ariaLabel = option.textContent;
  };
  $('save').onclick = async () => {
    const kind = $('output').value;
    $('save').disabled = true;
    try {
      if (kind === 'glb') {
        const {bytes,warnings} = await encodeGLB(studio.getScene(),{metersPerUnit:isLens() || current === 'speaker' ? .001 : 1});
        download(new Blob([bytes],{type:'model/gltf-binary'}),'hqrender.glb');
        if (warnings.length) notice(zh ? 'GLB 仅导出标准材质，部分表面效果会简化。清漆、折射和色散可用 SGL 保留。' : warnings.join(' '));
      } else if (kind === 'sgl') {
        const scene = studio.getScene();
        if (Object.values(scene.materials).some(m => m.albedo || m.normalMap || m.emissiveMap || m.occlusionMap || m.metallicRoughnessMap))
          throw Error(t('Use GLB to embed textures.|请用 GLB 导出带贴图的模型。'));
        download(new Blob([await encodeScene(scene)]),'hqrender.sgl');
      } else {
        const square = kind === 'square';
        const width = square ? 2048 : 3840, height = square ? 2048 : 2160;
        const type = square ? 'png' : kind;
        const { camera } = studio.getSettings();
        camera.distance *= aspect(width,height)/scale;
        const blob = await captureImage(studio,{width,height,camera,type:'image/'+type,quality:.95,samples:4,occlusion:true,
          background:type === 'png' ? 'transparent' : isRace() ? background() : 'studio'});
        download(blob,'hqrender-' + (square ? 'square' : '4k') + '.' + type);
      }
    } catch (error) { fail(error); }
    finally { $('save').disabled = false; }
  };
  document.onvisibilitychange = () => {
    if (document.hidden) { playing = false; stopDemo(); motionLabels(); }
    else request();
  };
  canvas.addEventListener('webglcontextlost',() => { lost = true; playing = false; stopDemo(); });
  canvas.addEventListener('webglcontextrestored',() => { lost = false; motionLabels(); resize(); });
  const observer = new ResizeObserver(resize);
  translate();
  select(sharedScene() ?? 'speaker');
  observer.observe(canvas);
  window.addEventListener('pagehide',event => {
    if (event.persisted) return;
    hdrTicket++;
    cancelAnimationFrame(frame);
    release?.();
    observer.disconnect();
    studio.dispose();
    local?.dispose();
  });
}

try { start(); }
catch (error) { $('notice').textContent = error.message; $('notice').hidden = false; console.error(error); }
