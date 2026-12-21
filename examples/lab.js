import { createStudio } from '../src/index.js';
import { loadModel } from '../src/io.js';
import { encodeScene } from '../src/codec.js';
import { encodeGLB } from '../src/export.js';
import { captureImage } from '../src/capture.js';
import { decodeHDR } from '../src/hdr.js';
import { createGallery } from './lighting.js';
import { createLens } from './lens.js';
import { createDie } from './die.js';
import { createSculpture } from './sculpture.js';

const $ = id => document.getElementById(id);
const canvas = document.querySelector('canvas');
const zh = navigator.language.toLowerCase().startsWith('zh');
if (zh) {
  document.documentElement.lang = 'zh-CN';
  $('save').title = $('save').ariaLabel = '下载';
  $('output').ariaLabel = '输出格式';
  document.querySelectorAll('[data-zh]').forEach(el => { el.textContent = el.dataset.zh; });
  canvas.setAttribute('aria-label', '镜头模型，拖动或使用方向键旋转，滚轮缩放');
}

function initialView({camera, bounds}) {
  const [x, y, z] = bounds.max.map((v,i) => v - bounds.min[i]);
  // A front view looks straight down the length of a Z-aligned object.
  // Keep the SDK's canonical camera intact and reframe only in the lab.
  if (z < 1.2 * Math.max(x,y)) return camera;
  const distance = .53*Math.hypot(x,y,z)/Math.sin(camera.fov*Math.PI/360);
  return y < x
    ? { ...camera, distance, yaw: 7, pitch: 77, roll: -55 }
    : { ...camera, distance, yaw: 76, pitch: 12, roll: -12 };
}

function warningText(text) {
  if (!zh) return text;
  const labels = [
    ['Animations', '显示模型的静态姿态，不播放内嵌动画。'],
    ['BLEND', '半透明材质用玻璃近似。'],
    ['Additional texture', '部分网格缺少 UV，已跳过相应贴图。'],
    ['Procedural finishes', 'GLB 中的程序化表面和玻璃使用标准材质近似。'],
    ['Texture omitted', '部分贴图因无 UV 或导出选项而跳过。'],
    ['Emission above', '超出标准范围的自发光强度已限制为 1。'],
    ['External MTL', '已跳过外部 MTL。可按材质名调整默认中性色。'],
    ['OBJ has no', 'OBJ 未引用 MTL。可按材质名调整默认中性色。'],
    ['Smoothing groups', '已跳过平滑组。缺少法线的面使用平面着色。'],
    ['Extra vertex', '已忽略额外的顶点属性。'],
    ['Only the default', '只加载默认场景或首个场景。'],
    ['Optional extensions', '使用标准 glTF 数据，跳过可选扩展。'],
    ['Custom samplers', '采用默认重复平铺和线性过滤。'],
    ['Embedded cameras', '已自动取景，忽略内嵌相机。']
  ];
  return labels.find(([prefix]) => text.startsWith(prefix))?.[1] ?? text;
}

function lab() {
  const catalog = [
    [createLens, 'createLens', 'barrel', '01 / OPTICS', '35 mm <em>ƒ/1.8</em>', 'Graphite', '石墨灰'],
    [createDie, 'createDie', 'shell', '02 / GAME', 'D20 <em>· icosahedron</em>', 'Enamel', '珐琅蓝'],
    [createSculpture, 'createSculpture', 'ribbon', '03 / FORM', 'Ribbon <em>· study</em>', 'Rose', '玫瑰铜']
  ];
  let model = createLens(), selection = 0, surface = 'barrel';
  const tabs = [...document.querySelectorAll('nav button')];
  const studio = createStudio(canvas);
  studio.setScene(model.scene);
  const colors = [model.scene.materials[surface].color, [.49,.56,.63], [.64,.27,.115], [.037,.088,.255]];
  const buttons = [...$('swatches').querySelectorAll('button')];
  let loadId = 0, asset = null, reading;
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi,n));
  const round = value => Math.round(value*1000)/1000;
  const params = object => JSON.stringify(object, (k,v) => typeof v === 'number' ? round(v) : v);
  let swatch = 0, yaw = 0, pitch = 0, zoom = 1, drag;
  let auto = false, playing = false, direction = 1;
  let tick = 0, previous = 0, moving = false, time = 0, oldProgress = -1;
  let gallery, custom, rig = 'studio', lightId = 0;
  const edits = new Map();
  const input = id => Number($(id).value);

  function range(id, suffix, multiplier = 1) {
    const el = $(id);
    el.style.setProperty('--progress', (input(id)-el.min)/(el.max-el.min)*100+'%');
    document.querySelector('output[for="' + id + '"]').value = round(input(id)*multiplier) + suffix;
  }
  function material() {
    return { color: colors[swatch], roughness: input('rough') / 100 };
  }
  function lighting() {
    return { rotation: input('turn'), exposure: input('power') / 100,
      background: $('clear').checked ? 'transparent' : 'studio' };
  }
  function setRig(name) {
    const environment = name === 'gallery' ? (gallery ??= createGallery()) :
      name === 'custom' ? custom : null;
    studio.setLighting({environment});
    $('rig').value = rig = name;
    schedule();
  }
  $('rig').onchange = () => {
    const name = $('rig').value;
    $('rig').value = rig;
    lightId++;
    if (name === 'load') return $('hdr').click();
    try { setRig(name); }
    catch (e) { report(e.message,true); }
  };
  $('hdr').onchange = async () => {
    const file = $('hdr').files[0];
    if (!file) return;
    $('hdr').value = '';
    const ticket = ++lightId;
    try {
      if (file.size > 64*1024*1024) throw Error('HDR limit: 64 MiB');
      const bytes = await file.arrayBuffer();
      if (ticket !== lightId) return;
      const environment = decodeHDR(bytes);
      studio.setLighting({environment});
      custom = environment;
      $('rig').querySelector('[value=custom]').hidden = false;
      $('rig').value = rig = 'custom';
      report('');
      schedule();
    } catch (e) {
      if (ticket === lightId) report((zh ? '无法读取环境光 · ' : 'Cannot load environment · ')+e.message,true);
    }
  };
  function configure() {
    if (asset) edits.set(surface,{swatch, ...material()});
    studio.setLighting(lighting());
    studio.setMaterial(surface, material());
    buttons.forEach((el,i) => el.setAttribute('aria-pressed', i === swatch));
    $('finish').textContent = zh ? buttons[swatch].dataset.cn : buttons[swatch].ariaLabel;
    range('rough','',.01);
    range('turn','°');
    range('power','×',.01);
    schedule();
  }
  function schedule() {
    if (!tick) tick = requestAnimationFrame(frame);
  }
  function camera(progress, aspect) {
    const c = model.camera(progress);
    const framing = [1.15 - .15*progress, 1.31, 1.24, 1][selection];
    c.distance *= framing * Math.max(1, (asset ? 1 : .99+progress*.31)/aspect) / zoom;
    c.yaw += yaw;
    c.pitch = clamp(c.pitch+pitch,-86,86);
    return c;
  }
  function draw() {
    const progress = input('spread') / 100;
    if (progress !== oldProgress) {
      for (const [id,t] of Object.entries(model.pose(progress))) studio.setTransform(id,t);
      range('spread','%');
      oldProgress = progress;
    }
    const fast = $('quality').value === 'fast';
    const ultra = $('quality').value === 'ultra';
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const view = camera(progress, width / height);
    const quality = { samples: fast ? 0 : 4, maxPixels: fast ? 1500000 : 8400000, occlusion: !fast,
      shadowMapSize: $('shadow').checked ? (ultra ? 2048 : fast ? 512 : 1024) : 0 };
    const ratio = fast ? 1 : ultra ? Math.max(devicePixelRatio,2.5) : Math.max(1.75,devicePixelRatio);
    studio.resize(width, height, ratio);
    studio.setCamera(view);
    studio.setQuality(quality);
    const stats = studio.render();
    const info = [stats.width + ' × ' + stats.height, stats.triangles.toLocaleString() + (zh ? ' 三角面' : ' tris'),
      stats.draws + (zh ? ' 次绘制' : ' draws'), stats.samples ? stats.samples + '× MSAA' : 'AA off'].join('   ·   ');
    if ($('stats').textContent !== info) $('stats').textContent = info;
    if ($('params').closest('details').open) {
      $('params').textContent = [
        asset ? 'const model = await loadModel(file);' : 'const model = ' + catalog[selection][1] + '();',
        'const studio = createStudio(canvas);', 'studio.setScene(model.scene);',
        ...(asset ? [...edits] : [[surface,material()]]).map(([name,{color,roughness}]) =>
          'studio.setMaterial(' + JSON.stringify(name) + ', ' + params({color,roughness}) + ');'),
        ...(rig === 'gallery' ? ["// import { createGallery } from './examples/lighting.js';",
          'const environment = createGallery();'] : rig === 'custom' ?
          ['const environment = decodeHDR(await hdrFile.arrayBuffer());'] : []),
        'studio.setLighting(' + params(lighting()) + ');',
        ...(rig === 'studio' ? [] : ['studio.setLighting({ environment });']),
        'studio.setCamera(' + params(view) + ');',
        'studio.setQuality(' + params(quality) + ');',
        'studio.resize(canvas.clientWidth, canvas.clientHeight, ' + ratio + ');',
        ...(asset ? [] : ['for (const [id, pose] of Object.entries(model.pose(' + round(progress) + '))) {',
          '  studio.setTransform(id, pose);', '}']),
        'studio.render();',
        ...(asset ? ['// At teardown, call studio.dispose() then model.dispose().'] : [])
      ].join('\n');
    }
  }
  function play(active) {
    playing = active;
    $('toggle').querySelector('path').setAttribute('d', playing ? 'M3 2h4v12H3ZM10 2h4v12h-4Z' : 'M3 1 15 8 3 15Z');
    $('toggle').setAttribute('aria-label', playing ? (zh?'暂停':'Pause') : (zh?'播放动画':'Play animation'));
    schedule();
  }
  function spin(active) {
    auto = active;
    $('rotate').setAttribute('aria-pressed', auto);
    schedule();
  }
  function frame(now) {
    tick = 0;
    const dt = moving ? Math.min((now-previous)/1000,.06) : 0;
    previous = now;
    if (playing) {
      time = clamp(time + dt * direction / 2.6, 0, 1);
      $('spread').value = time * 100;
      if (direction > 0 ? time >= 1 : time <= 0) { direction *= -1; play(false); }
    }
    if (auto && !drag) yaw = (yaw + dt*18) % 360;
    draw();
    moving = auto || playing;
    if (moving) schedule();
  }
  buttons.forEach((el,i) => el.onclick = () => { swatch = i; configure(); });
  for (const id of ['rough','power','turn','quality','clear','shadow']) $(id).oninput = configure;
  $('spread').oninput = () => {
    time = input('spread') / 100;
    direction = time >= 1 ? -1 : 1;
    play(false);
  };
  $('rotate').onclick = () => spin(!auto);
  $('toggle').onclick = () => play(!playing);
  function reset(keepRig=false) {
    spin(false); play(false);
    pitch = yaw = time = swatch = 0;
    zoom = direction = 1;
    for (const name of edits.keys()) {
      const original = model.scene.materials[name];
      studio.setMaterial(name,{color:original.color, roughness:original.roughness ?? .35});
    }
    edits.clear();
    $('quality').value = 'fine'; $('clear').checked = false;
    $('shadow').checked = true;
    lightId++;
    if (!keepRig) setRig('gallery');
    for (const id of ['turn', 'spread', 'power']) $(id).value = $(id).defaultValue;
    $('rough').value = (model.scene.materials[surface].roughness ?? .35) * 100;
    oldProgress = -1;
    configure();
  }
  $('reset').onclick = () => reset();
  tabs.forEach((tab,i) => tab.onclick = () => {
    reading?.abort();
    loadId++;
    $('feedback').hidden = true;
    if (i === selection) return;
    const [create, , name, group, title, label, cn] = catalog[i];
    const next = create();
    studio.setScene(next.scene);
    asset?.dispose();
    asset = null;
    edits.clear();
    $('selector').hidden = true;
    model = next;
    selection = i;
    surface = name;
    colors[0] = model.scene.materials[surface].color;
    buttons[0].setAttribute('aria-label',label);
    buttons[0].dataset.cn = cn;
    buttons[0].style.setProperty('--swatch',['#59616e','#206c87','#bf7163'][i]);
    tabs.forEach(el => el.setAttribute('aria-pressed',el === tab));
    document.querySelector('.model small').textContent = group;
    document.querySelector('.model h1').innerHTML = title;
    document.querySelector('label[for="spread"]').textContent = i === 2 ? (zh ? '转场' : 'Turn') : (zh ? '拆解' : 'Explode');
    canvas.setAttribute('aria-label', tab.textContent);
    reset(true);
  });
  function report(message, error = false) {
    $('feedback').hidden = !message;
    $('feedback').textContent = message;
    $('feedback').dataset.error = String(error);
  }
  function selectMaterial(id) {
    surface = id;
    const edited = edits.get(id);
    swatch = edited?.swatch ?? 0;
    const m = model.scene.materials[id];
    colors[0] = m.color;
    $('rough').value = (edited?.roughness ?? m.roughness ?? .35) * 100;
    buttons[0].style.setProperty('--swatch', 'rgb(' + m.color.map(x => 255*Math.pow(x,1/2.2)).join(' ') + ')');
    configure();
  }
  $('materialId').onchange = () => selectMaterial($('materialId').value);
  $('open').onclick = () => $('file').click();
  $('file').onchange = async () => {
    const file = $('file').files[0];
    if (!file) return;
    $('file').value = '';
    reading?.abort();
    reading = new AbortController();
    const ticket = ++loadId;
    let next;
    try {
      report(zh ? '正在本地读取模型…' : 'Reading model locally…');
      next = await loadModel(file, { signal:reading.signal });
      if (ticket !== loadId) { next.dispose(); return; }
      const ids = [...new Set(next.scene.parts.map(p => p.material))];
      if (!ids.length) throw Error('No renderable meshes');
      const view = initialView(next);
      studio.setScene(next.scene);
      asset?.dispose();
      asset = next;
      edits.clear();
      model = {
        scene: next.scene, pose: () => ({}),
        camera: progress => ({...view, yaw:view.yaw + 360*progress})
      };
      selection = 3;
      const options = ids.map(id => new Option(next.materialNames?.[id] || id, id));
      $('materialId').replaceChildren(...options);
      $('selector').hidden = ids.length < 2;
      tabs.forEach(t => t.setAttribute('aria-pressed', false));
      buttons[0].setAttribute('aria-label','Original');
      buttons[0].dataset.cn = '原色';
      document.querySelector('.model small').textContent = next.format.toUpperCase() + ' / LOCAL';
      document.querySelector('.model h1').textContent = file.name;
      canvas.setAttribute('aria-label', file.name);
      document.querySelector('label[for="spread"]').textContent = zh ? '转台' : 'Turn';
      selectMaterial(ids[0]);
      reset(true);
      report(next.warnings.map(warningText).join(' '));
    } catch (e) {
      if (asset !== next) next?.dispose();
      if (ticket === loadId) report((zh ? '无法加载模型 · ' : 'Cannot load model · ') + e.message, true);
    }
  };
  const pointers = new Map();
  function separation() {
    const [a,b] = pointers.values();
    return Math.max(1, Math.hypot(a.clientX-b.clientX, a.clientY-b.clientY));
  }
  canvas.onpointerdown = e => {
    if (pointers.size >= 2 || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
    drag = true;
    spin(false);
  };
  canvas.onpointermove = e => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const before = pointers.size === 2 ? separation() : 0;
    pointers.set(e.pointerId,e);
    if (before) zoom = clamp(zoom*separation()/before,.55,6);
    else {
      yaw -= (e.clientX-prev.clientX)*.45;
      const base = model.camera(input('spread')/100).pitch;
      pitch = clamp(pitch+(e.clientY-prev.clientY)*.4,-86-base,86-base);
    }
    schedule();
  };
  canvas.onlostpointercapture = e => {
    pointers.delete(e.pointerId);
    drag = !!pointers.size;
  };
  canvas.onwheel = e => {
    e.preventDefault();
    zoom = clamp(zoom*Math.exp(-e.deltaY*.001),.55,6);
    schedule();
  };
  canvas.onkeydown = e => {
    if (e.key === 'ArrowLeft') yaw -= 8;
    else if (e.key === 'ArrowRight') yaw += 8;
    else if (e.key === 'ArrowDown') pitch = Math.max(pitch-6,-86-model.camera(input('spread')/100).pitch);
    else if (e.key === 'ArrowUp') pitch = Math.min(pitch+6,86-model.camera(input('spread')/100).pitch);
    else if (e.key === '+' || e.key === '=') zoom = Math.min(zoom*1.2,6);
    else if (e.key === '-') zoom = Math.max(zoom/1.2,.55);
    else return;
    e.preventDefault(); schedule();
  };
  $('save').onclick = async () => {
    const kind = $('output').value;
    const ticket = loadId;
    $('save').disabled = true;
    try {
      draw();
      let blob, name;
      if (kind === 'glb') {
        const model = await encodeGLB(studio.getScene(), {metersPerUnit:asset ? 1 : .001});
        blob = new Blob([model.bytes], {type:'model/gltf-binary'});
        name = 'scene.glb';
        if (ticket === loadId) report(model.warnings.map(warningText).join(' '));
      } else if (kind === 'sgl') {
        const scene = studio.getScene();
        if (Object.values(scene.materials).some(m =>
          m.albedo || m.normalMap || m.emissiveMap || m.occlusionMap || m.metallicRoughnessMap))
          throw Error(zh ? 'SGL 不含贴图，请改用 GLB。' : 'SGL requires separate textures. Choose GLB to embed maps.');
        const bytes = await encodeScene(scene);
        blob = new Blob([bytes], {type:'application/octet-stream'});
        name = 'scene.sgl';
      } else {
        const square = kind === 'square';
        const width = square ? 2048 : 3840, height = square ? 2048 : 2160;
        const type = square ? 'png' : kind;
        blob = await captureImage(studio, {
          width, height, type:'image/'+type, quality:.95, samples:4, occlusion:true,
          camera:camera(input('spread')/100,width/height)
        });
        name = (square ? 'square' : '4k') + '.' + type;
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'hqrender-' + name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch (error) {
      if (ticket === loadId) report((zh ? '导出失败 · ' : 'Export failed · ') + error.message, true);
    } finally { $('save').disabled = false; }
  };
  const observer = new ResizeObserver(schedule);
  observer.observe(canvas);
  document.querySelector('details').ontoggle = schedule;
  window.addEventListener('pagehide', e => {
    if (!e.persisted) { lightId++; reading?.abort(); loadId++; observer.disconnect(); cancelAnimationFrame(tick); studio.dispose(); asset?.dispose(); }
  });
  setRig('gallery');
  configure();
}

function fail(error) {
  $('error').hidden = false;
  $('error').textContent = error.message;
}
window.addEventListener('error', e => fail(e.error || e));
try { lab(); } catch (error) { fail(error); }
