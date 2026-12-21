import { hq, three } from './orbit.js';
import { createStudio } from '../../src/index.js';
import { createLens } from '../../examples/lens.js';
import { encodeGLB } from '../../src/export.js';

// The same model and cameras as the wall-clock benchmark. Keep GPU queries
// out of those measurements, and retrieve every query asynchronously.
window.gpuTimes=async function({width,height,frames,rounds,pass}) {
  const {bytes}=await encodeGLB(createLens().scene,{metersPerUnit:.001});
  const views=[], data={orbit:{},backdrop:{}};
  const colors=Array.from({length:frames},(_,i)=>[18+6*i,36+4*i,70+3*i]);
  const backgrounds=colors.map(rgb=>rgb.map(x=>x/255));
  const hex=colors.map(([r,g,b])=>r*65536+g*256+b);
  try {
    for (const id of ['hqrender','alpha6','three','room']) {
      const canvas=document.createElement('canvas');
      const sdk=id==='hqrender'||id==='alpha6';
      const view=sdk ? await hq(canvas,bytes,id==='alpha6'?window.previous:createStudio)
        :await three(canvas,bytes,id==='room');
      const gl=canvas.getContext('webgl2'), ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
      if (!ext) throw Error('EXT_disjoint_timer_query_webgl2 unavailable. Use compare:frames for elapsed time.');
      view.resize(width,height);
      const pixel=new Uint8Array(4);
      const check=()=>{
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        if (gl.getError()!==gl.NO_ERROR || pixel[3]!==255) throw Error('Invalid GPU output '+id);
      };
      data.orbit[id]=[];
      data.backdrop[id]=[];
      const draw=(mode,i)=>mode==='orbit'?view.draw(22+i*24/(frames-1)):view.draw(34,sdk?backgrounds[i]:hex[i]);
      const query=gl.createQuery();
      views.push({id,dispose(){ gl.deleteQuery(query); view.dispose(); },
        reset(){view.draw(34,sdk?[21/255,28/255,39/255]:0x151c27);view.draw(34);},
        image(i){
          draw('backdrop',i);
          check();
          if(colors[i].some((value,k)=>Math.abs(pixel[k]-value)>1))throw Error('Backdrop mismatch '+id);
          return canvas.toDataURL();
        },
        run(mode) {
          if (gl.getParameter(ext.GPU_DISJOINT_EXT)) throw Error('GPU changed clocks. Repeat run.');
          gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
          for(let i=0;i<frames;i++) draw(mode,i);
          gl.endQuery(ext.TIME_ELAPSED_EXT);
          // One synchronization per batch, outside the timer.
          check();
        },
        result(){
          if (!gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)) return;
          if (gl.getParameter(ext.GPU_DISJOINT_EXT)) throw Error('Disjoint GPU query. Repeat run.');
          const ns=gl.getQueryParameter(query,gl.QUERY_RESULT);
          if(!Number.isFinite(ns)||ns<=0)throw Error('Invalid GPU query');
          return +(ns/frames/1e6).toFixed(6);
        }
      });
      if (view.draw(34)!==153356) throw Error('Lens geometry changed');
    }
    for(const i of [0,frames-1]) {
      const [current,previous]=views.map(v=>v.image(i));
      if(current!==previous)throw Error('Backdrop cache changed the output');
    }
    for(const mode of ['orbit','backdrop']) {
      views.forEach(v=>v.reset());
      for(let round=-6;round<rounds;round++) {
        for(let j=0;j<views.length;j++)views[(j+round+6+pass)%views.length].run(mode);
        const pending=new Set(views);
        for(let wait=0;wait<200 && pending.size;wait++) {
          await new Promise(resolve=>setTimeout(resolve,1));
          for(const v of pending) {
            const ms=v.result();
            if (ms===undefined) continue;
            if (round>=0) data[mode][v.id].push(ms);
            pending.delete(v);
          }
        }
        if(pending.size)throw Error('GPU query timeout');
      }
    }
    return data;
  } finally { for(const v of views)v.dispose(); }
};
