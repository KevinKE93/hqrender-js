// The published 1.53.4 web runtime is a classic script which resolves
// filament.wasm relative to its own URL. Both files are served locally.
let loading;
function runtime() {
  return loading ??= new Promise((resolve,reject) => {
    const script=document.createElement('script');
    script.src='/filament.js';
    script.onerror=()=>reject(Error('Filament script unavailable'));
    script.onload=()=>window.Filament.init([],()=>resolve(window.Filament));
    document.head.append(script);
  });
}

// A small studio cubemap gives the metallic surfaces a reflected light source
// without downloading sample assets. Filament generates the roughness mips.
function makeLight(F,engine) {
  const size=32;
  const cube=F.Texture.Builder().width(size).height(size).levels(6)
    .sampler(F.Texture$Sampler.SAMPLER_CUBEMAP).format(F.Texture$InternalFormat.RGBA8)
    .build(engine);
  const bytes=new Uint8Array(6*size*size*4);
  let i=0;
  for (let face=0;face<6;face++) for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const u=(x+.5)*2/size-1,v=(y+.5)*2/size-1;
    const [a,b,c]=[[1,-v,-u],[-1,-v,u],[u,1,v],[u,-1,-v],[u,-v,1],[-u,-v,-1]][face];
    const t=(a-.35*b+.1*c)/Math.hypot(a,b,c);
    const value=18+205*Math.exp(-45*(t+.5)**2)+145*Math.exp(-130*(t-.6)**2);
    bytes[i++]=value*.91; bytes[i++]=value; bytes[i++]=value*1.08; bytes[i++]=255;
  }
  cube.setImageCube(engine,0,F.PixelBuffer(bytes,F.PixelDataFormat.RGBA,F.PixelDataType.UBYTE));
  cube.generateMipmaps(engine);
  const indirect=F.IndirectLight.Builder().reflections(cube)
    .irradianceSh(1,new Float32Array([.28,.3,.34])).intensity(38000).build(engine);
  return {cube,indirect};
}

export async function mount(container,url) {
  const [F,bytes]=await Promise.all([runtime(),fetch(url).then(async r=>{
    if (!r.ok) throw Error('Model HTTP '+r.status);
    return new Uint8Array(await r.arrayBuffer());
  })]);
  const canvas=document.createElement('canvas');
  const width=canvas.width=container.clientWidth, height=canvas.height=container.clientHeight;
  canvas.style.cssText='width:100%;height:100%;display:block;touch-action:none';
  container.append(canvas);
  const engine=F.Engine.create(canvas);
  const renderer=engine.createRenderer(), swap=engine.createSwapChain();
  const scene=engine.createScene(), view=engine.createView();
  const cameraId=F.EntityManager.get().create(), camera=engine.createCamera(cameraId);
  const light=F.EntityManager.get().create();
  const loader=engine.createAssetLoader();
  const {cube,indirect}=makeLight(F,engine);
  const events=new AbortController();
  let asset,entities=[],frame=0,disposed=false;
  function dispose() {
    if (disposed) return;
    disposed=true;
    cancelAnimationFrame(frame);
    events.abort();
    for (const entity of entities) { scene.remove(entity); entity.delete(); }
    if (asset) loader.destroyAsset(asset);
    loader.delete();
    scene.remove(light);
    engine.destroyView(view);
    engine.destroyRenderer(renderer);
    engine.destroyScene(scene);
    engine.destroySwapChain(swap);
    engine.destroyCameraComponent(cameraId);
    engine.destroyEntity(light);
    engine.destroyIndirectLight(indirect);
    engine.destroyTexture(cube);
    light.delete(); cameraId.delete();
    F.Engine.destroy(engine);
    canvas.remove();
  }
  try {
    renderer.setClearOptions({clear:true,clearColor:[.035,.046,.065,1]});
    view.setViewport([0,0,width,height]);
    view.setCamera(camera);
    view.setScene(scene);
    F.LightManager.Builder(F.LightManager$Type.DIRECTIONAL)
      .direction([.5,-.7,-.9]).intensity(95000).build(engine,light);
    scene.addEntity(light);
    scene.setIndirectLight(indirect);
    asset=loader.createAsset(bytes);
    if (!asset || asset.getResourceUris().length) throw Error('Expected a self-contained GLB');
    await new Promise(done=>asset.loadResources(done,null,null,1));
    entities=asset.getEntities();
    for (const entity of entities) scene.addEntity(entity);
    if (!scene.getRenderableCount()) throw Error('No Filament renderables');
    const {min,max}=asset.getBoundingBox();
    asset.releaseSourceData();
    const center=min.map((v,i)=>(v+max[i])*.5);
    const [x,y,z]=max.map((v,i)=>v-center[i]);
    const aspect=width/height;
    const base=z+1.1*Math.max(x/aspect,y)/Math.tan(Math.PI/12);
    let yaw=0,pitch=0,distance=base,drag;
    camera.setProjectionFov(30,aspect,base*.01,base*64,F.Camera$Fov.VERTICAL);
    function draw() {
      frame=0;
      const r=distance*Math.cos(pitch);
      camera.lookAt([center[0]+r*Math.sin(yaw),center[1]+distance*Math.sin(pitch),
        center[2]+r*Math.cos(yaw)],center,[0,1,0]);
      const ready=renderer.beginFrame(swap);
      if (ready) { renderer.renderView(view); renderer.endFrame(); }
      engine.execute();
      return ready;
    }
    const schedule=()=>{ if (!frame) frame=requestAnimationFrame(()=>{ if (!draw()) schedule(); }); };
    const on=(name,fn)=>canvas.addEventListener(name,fn,{signal:events.signal,passive:false});
    on('pointerdown',e=>{
      canvas.setPointerCapture(e.pointerId);
      drag=e;
    });
    on('pointermove',e=>{
      if (e.pointerId!==drag?.pointerId) return;
      yaw-=(e.clientX-drag.clientX)*.007;
      pitch=Math.min(1.5,Math.max(-1.5,pitch+(e.clientY-drag.clientY)*.007));
      drag=e;
      schedule();
    });
    for (const name of ['pointerup','pointercancel','lostpointercapture']) on(name,()=>{drag=null;});
    on('wheel',e=>{
      e.preventDefault();
      distance=Math.max(base*.5,Math.min(base*3,distance*Math.exp(.001*e.deltaY)));
      schedule();
    });
    while (!draw()) await new Promise(requestAnimationFrame);
    return dispose;
  } catch (error) {
    dispose();
    throw error;
  }
}
