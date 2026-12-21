import { createStudio } from '../src/index.js';
import { decodeGLB } from '../src/glb.js';
import { createLens } from './lens.js';
import { createDie } from './die.js';
import { createSculpture } from './sculpture.js';

const $ = id => document.getElementById(id);
const canvas = document.querySelector('canvas');
const zh = navigator.language.toLowerCase().startsWith('zh');
if (zh) {
  document.documentElement.lang = 'zh-CN';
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
    ['Normal,', '暂不加载法线、遮蔽、自发光和金属粗糙度贴图。'],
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
  let loadId = 0, asset = null;
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi,n));
  const round = value => Math.round(value*1000)/1000;
  const params = object => JSON.stringify(object, (k,v) => typeof v === 'number' ? round(v) : v);
  let swatch = 0, yaw = 0, pitch = 0, zoom = 1, drag;
  let auto = false, playing = false, direction = 1;
  let tick = 0, previous = 0, moving = false, time = 0, oldProgress = -1;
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
  function configure() {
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
  function draw(capture) {
    const progress = input('spread') / 100;
    if (progress !== oldProgress) {
      for (const [id,t] of Object.entries(model.pose(progress))) studio.setTransform(id,t);
      range('spread','%');
      oldProgress = progress;
    }
    const fast = !capture && $('quality').value === 'fast';
    const ultra = !capture && $('quality').value === 'ultra';
    const width = capture ? 3840 : canvas.clientWidth;
    const height = capture ? 2160 : canvas.clientHeight;
    const view = camera(progress, width / height);
    const quality = { samples: fast ? 0 : 4, maxPixels: fast ? 1500000 : 8400000, occlusion: !fast };
    const ratio = capture ? 1 : fast ? 1 : ultra ? Math.max(devicePixelRatio,2.5) : Math.max(1.75,devicePixelRatio);
    studio.resize(width, height, ratio);
    studio.setCamera(view);
    studio.setQuality(quality);
    const stats = studio.render();
    if (capture) return stats;
    const info = [stats.width + ' × ' + stats.height, stats.triangles.toLocaleString() + (zh ? ' 三角面' : ' tris'),
      stats.draws + (zh ? ' 次绘制' : ' draws'), stats.samples ? stats.samples + '× MSAA' : 'AA off'].join('   ·   ');
    if ($('stats').textContent !== info) $('stats').textContent = info;
    if ($('params').closest('details').open) {
      $('params').textContent = [
        asset ? 'const model = await decodeGLB(await file.arrayBuffer());' : 'const model = ' + catalog[selection][1] + '();',
        'const studio = createStudio(canvas);', 'studio.setScene(model.scene);',
        'studio.setMaterial(' + JSON.stringify(surface) + ', ' + params(material()) + ');',
        'studio.setLighting(' + params(lighting()) + ');',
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
    draw(false);
    moving = auto || playing;
    if (moving) schedule();
  }
  buttons.forEach((el,i) => el.onclick = () => { swatch = i; configure(); });
  for (const id of ['rough','power','turn','quality','clear']) $(id).oninput = configure;
  $('spread').oninput = () => {
    time = input('spread') / 100;
    direction = time >= 1 ? -1 : 1;
    play(false);
  };
  $('rotate').onclick = () => spin(!auto);
  $('toggle').onclick = () => play(!playing);
  $('reset').onclick = () => {
    spin(false); play(false);
    pitch = yaw = time = swatch = 0;
    zoom = direction = 1;
    $('quality').value = 'fine'; $('clear').checked = false;
    for (const id of ['turn', 'spread', 'power']) $(id).value = $(id).defaultValue;
    $('rough').value = (model.scene.materials[surface].roughness ?? .35) * 100;
    oldProgress = -1;
    configure();
  };
  tabs.forEach((tab,i) => tab.onclick = () => {
    loadId++;
    $('feedback').hidden = true;
    if (i === selection) return;
    const [create, , name, group, title, label, cn] = catalog[i];
    const next = create();
    studio.setScene(next.scene);
    asset?.dispose();
    asset = null;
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
    $('reset').click();
  });
  function report(message, error = false) {
    $('feedback').hidden = !message;
    $('feedback').textContent = message;
    $('feedback').dataset.error = String(error);
  }
  function selectMaterial(id) {
    surface = id;
    swatch = 0;
    const m = model.scene.materials[id];
    colors[0] = m.color;
    $('rough').value = (m.roughness ?? .35) * 100;
    buttons[0].style.setProperty('--swatch', 'rgb(' + m.color.map(x => 255*Math.pow(x,1/2.2)).join(' ') + ')');
    configure();
  }
  $('materialId').onchange = () => {
    const original = model.scene.materials[surface];
    studio.setMaterial(surface, { color:original.color, roughness:original.roughness ?? .35 });
    selectMaterial($('materialId').value);
  };
  $('open').onclick = () => $('file').click();
  $('file').onchange = async () => {
    const file = $('file').files[0];
    if (!file) return;
    $('file').value = '';
    const ticket = ++loadId;
    let next;
    try {
      report(zh ? '正在本地解析 GLB…' : 'Reading GLB locally…');
      if (file.size > 128 * 1024 * 1024) throw Error('Lab limit: 128 MiB');
      next = await decodeGLB(await file.arrayBuffer());
      if (ticket !== loadId) { next.dispose(); return; }
      const ids = [...new Set(next.scene.parts.map(p => p.material))];
      if (!ids.length) throw Error('No renderable meshes');
      const view = initialView(next);
      studio.setScene(next.scene);
      asset?.dispose();
      asset = next;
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
      document.querySelector('.model small').textContent = 'GLB / LOCAL';
      document.querySelector('.model h1').textContent = file.name;
      canvas.setAttribute('aria-label', file.name);
      document.querySelector('label[for="spread"]').textContent = zh ? '转台' : 'Turn';
      selectMaterial(ids[0]);
      $('reset').click();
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
  $('save').onclick = () => {
    try {
      const result = draw(true);
      if (result.width !== 3840 || result.height !== 2160) throw Error('4K output unavailable');
      canvas.toBlob(blob => {
        if (!blob) return fail(Error('PNG capture failed'));
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'hqrender-4k.png'; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      },'image/png');
    } catch (error) { fail(error); }
    finally { draw(false); }
  };
  const observer = new ResizeObserver(schedule);
  observer.observe(canvas);
  document.querySelector('details').ontoggle = schedule;
  window.addEventListener('pagehide', e => {
    if (!e.persisted) { loadId++; observer.disconnect(); cancelAnimationFrame(tick); studio.dispose(); asset?.dispose(); }
  });
  configure();
}

function fail(error) {
  $('error').hidden = false;
  $('error').textContent = error.message;
}
window.addEventListener('error', e => fail(e.error || e));
try { lab(); } catch (error) { fail(error); }
