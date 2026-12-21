import { createStudio } from '../../src/index.js';
import { createLens } from '../lens.js';
import { createDie } from '../die.js';
import { createSculpture } from '../sculpture.js';

const $ = id => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// 01. Product. A change to the selected finish invalidates one frame.
function product(studio, invalidate, signal) {
  const lens = createLens();
  studio.setScene(lens.scene);
  const finishes = {
    graphite: lens.scene.materials.barrel.color,
    fern: [.028, .151, .092],
    copper: [.47, .123, .038],
    cobalt: [.028, .092, .365]
  };
  const buttons = [...$('swatches').querySelectorAll('button')];
  let finish = 'graphite';
  for (const button of buttons) {
    button.addEventListener('click', () => {
      if (finish === button.dataset.finish) return;
      finish = button.dataset.finish;
      for (const b of buttons) b.setAttribute('aria-pressed', b === button);
      $('finish').value = button.getAttribute('aria-label');
      invalidate();
    }, {signal});
  }
  return (_, aspect) => {
    const view = lens.camera(0);
    view.distance *= Math.max(1, 1.12/aspect);
    studio.setCamera({...view, roll: -2});
    studio.setMaterial('barrel', {color: finishes[finish]});
    studio.setMaterial('knurl', {color: finishes[finish]});
    studio.render();
  };
}

// 02. Game. Returning true asks the host for the next animation frame.
function game(studio, invalidate, signal) {
  const die = createDie();
  studio.setScene(die.scene);
  let playing = !reduced.matches;
  let yaw = 0, spread = 0, target = 0;
  function toggle(rotate) {
    playing = rotate;
    $('motion').classList.toggle('paused', !playing);
    $('motion').setAttribute('aria-label', playing ? 'Pause rotation' : 'Play rotation');
    invalidate();
  }
  toggle(playing);
  $('motion').addEventListener('click', () => toggle(!playing), {signal});
  reduced.addEventListener('change', () => toggle(!reduced.matches), {signal});
  $('split').addEventListener('click', () => {
    target = 1-target;
    $('split').textContent = target ? 'Assemble' : 'Expand';
    invalidate();
  }, {signal});

  return (dt, aspect) => {
    if (playing) yaw = (yaw + 18*dt) % 360;
    if (spread !== target) {
      const step = reduced.matches ? 1 : 1.35*dt;
      spread += Math.sign(target-spread) * Math.min(step, Math.abs(target-spread));
      for (const [id, pose] of Object.entries(die.pose(spread))) studio.setTransform(id, pose);
    }
    const view = die.camera(spread);
    view.yaw += yaw;
    view.distance *= 1.23 * Math.max(1, 1/aspect);
    studio.setCamera(view);
    studio.render();
    return playing || spread !== target;
  };
}

// 03. Editorial. One value drives a transparent canvas and a layer of HTML type.
function story(studio, invalidate, signal) {
  const knot = createSculpture();
  studio.setScene(knot.scene);
  const slider = $('scrub');
  let progress = 0;
  function scroll() {
    if (reduced.matches) return;
    const start = Math.max(0, $('story').offsetTop - innerHeight*.77);
    const end = document.documentElement.scrollHeight - innerHeight;
    if (end <= start) return;
    progress = Math.max(0, Math.min(1, (scrollY-start)/(end-start)));
    invalidate();
  }
  function mode() {
    $('instruction').textContent = reduced.matches ? 'Drag to turn' : 'Scroll or drag';
    scroll();
  }
  slider.addEventListener('input', () => {
    progress = slider.valueAsNumber/100;
    invalidate();
  }, {signal});
  window.addEventListener('scroll', scroll, {passive:true, signal});
  window.addEventListener('resize', scroll, {signal});
  reduced.addEventListener('change', mode, {signal});
  mode();
  return (_, aspect) => {
    const view = knot.camera(progress);
    view.distance *= 1.19 * Math.max(1, 1.06/aspect);
    studio.setCamera(view);
    for (const [id, pose] of Object.entries(knot.pose(progress))) studio.setTransform(id, pose);
    studio.render();
    slider.value = Math.round(progress*100);
    $('progress').value = slider.value + '%';
    $('story').style.setProperty('--shift', (progress-.5)*7 + '%');
  };
}

// The host owns scheduling, element size and lifetime. A hidden example uses
// no frames. Resume starts with zero elapsed time, avoiding a jump on return.
function mount(canvas, setup) {
  const events = new AbortController();
  const {signal} = events;
  let studio, draw, resize, visibility;
  let frame = 0, last, visible = false, lost = false, cached = false;
  function invalidate() {
    if (!frame && visible && !document.hidden && !lost && !cached && !signal.aborted)
      frame = requestAnimationFrame(paint);
  }
  function suspend() {
    cancelAnimationFrame(frame);
    frame = 0;
    last = undefined;
  }
  function dispose() {
    suspend();
    events.abort();
    visibility?.disconnect();
    resize?.disconnect();
    studio?.dispose();
  }
  function fail(error) {
    dispose();
    console.error(error);
    const status = document.createElement('p');
    status.className = 'error';
    status.setAttribute('role', 'alert');
    status.textContent = error.message;
    canvas.after(status);
  }
  function paint(now) {
    frame = 0;
    try {
      // Cap continuous rendering on high-refresh displays. An on-demand frame
      // has no previous timestamp and always draws immediately.
      if (last !== undefined && now - last < 16) return invalidate();
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      studio.resize(w, h, Math.max(1.6, devicePixelRatio));
      const again = draw(last === undefined ? 0 : Math.min(.08,(now-last)/1000), w/h);
      last = again ? now : undefined;
      if (again) invalidate();
    } catch (error) { fail(error); }
  }

  try {
    studio = createStudio(canvas, {
      lighting: {background: 'transparent'}, maxPixels: 2_400_000,
      onRestore() { lost = false; invalidate(); }
    });
    draw = setup(studio, invalidate, signal);
    canvas.addEventListener('webglcontextlost', () => { lost = true; suspend(); }, {signal});
    document.addEventListener('visibilitychange', () => document.hidden ? suspend() : invalidate(), {signal});
    window.addEventListener('pagehide', event => {
      if (event.persisted) { cached = true; suspend(); }
      else dispose();
    }, {signal});
    window.addEventListener('pageshow', () => {
      if (cached) { cached = false; invalidate(); }
    }, {signal});
    resize = new ResizeObserver(invalidate);
    resize.observe(canvas);
    visibility = new IntersectionObserver(entries => {
      visible = entries.at(-1).isIntersecting;
      if (visible) invalidate(); else suspend();
    });
    visibility.observe(canvas);
  } catch (error) { fail(error); }
  return dispose;
}

mount($('lens'), product);
mount($('die'), game);
mount($('knot'), story);
