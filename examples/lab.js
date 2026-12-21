import { createStudio } from '../src/index.js';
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
    const framing = [1.15 - .15*progress, 1.31, 1.24][selection];
    c.distance *= framing * Math.max(1, (.99+progress*.31)/aspect) / zoom;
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
        'const model = ' + catalog[selection][1] + '();', 'const studio = createStudio(canvas);', 'studio.setScene(model.scene);',
        "studio.setMaterial('" + surface + "', " + params(material()) + ');',
        'studio.setLighting(' + params(lighting()) + ');',
        'studio.setCamera(' + params(view) + ');',
        'studio.setQuality(' + params(quality) + ');',
        'studio.resize(canvas.clientWidth, canvas.clientHeight, ' + ratio + ');',
        'for (const [id, pose] of Object.entries(model.pose(' + round(progress) + '))) {',
        '  studio.setTransform(id, pose);', '}', 'studio.render();'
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
    if (i === selection) return;
    const [create, , name, group, title, label, cn] = catalog[i];
    const next = create();
    studio.setScene(next.scene);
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
  canvas.onpointerdown = e => {
    if (drag || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    drag = e;
    spin(false);
  };
  canvas.onpointermove = e => {
    if (drag?.pointerId !== e.pointerId) return;
    yaw -= (e.clientX-drag.clientX)*.45;
    pitch = clamp(pitch+(e.clientY-drag.clientY)*.4,-98,70);
    drag = e; schedule();
  };
  canvas.onlostpointercapture = e => { if (drag?.pointerId === e.pointerId) drag = null; };
  canvas.onwheel = e => {
    e.preventDefault();
    zoom = clamp(zoom*Math.exp(-e.deltaY*.001),.55,3.5);
    schedule();
  };
  canvas.onkeydown = e => {
    if (e.key === 'ArrowLeft') yaw -= 8;
    else if (e.key === 'ArrowRight') yaw += 8;
    else if (e.key === 'ArrowDown') pitch = Math.max(pitch-6,-98);
    else if (e.key === 'ArrowUp') pitch = Math.min(pitch+6,70);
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
    if (!e.persisted) { observer.disconnect(); cancelAnimationFrame(tick); studio.dispose(); }
  });
  configure();
}

function fail(error) {
  $('error').hidden = false;
  $('error').textContent = error.message;
}
window.addEventListener('error', e => fail(e.error || e));
try { lab(); } catch (error) { fail(error); }
