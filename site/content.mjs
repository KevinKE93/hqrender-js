const domain = 'https://hqrender.laoke.ai/';
const repo = 'https://github.com/KevinKE93/hqrender-js';
const faq = [
  ['Which files can I open?', 'Open GLB, self-contained glTF, OBJ or SGL. Use GLB to keep textures with the model. Drop a 2:1 Radiance HDR panorama to change the lighting.',
    '支持哪些文件？', '支持 GLB、内嵌资源的 glTF、OBJ 和 SGL。模型带贴图时建议使用 GLB。拖入 2:1 的 Radiance HDR 全景图可更换环境光。'],
  ['Where do my files go?', 'Your browser reads and renders files on your device using WebGL 2. Models and HDR images are never uploaded.',
    '模型会上传吗？', '浏览器在设备上读取文件，使用 WebGL 2 渲染。模型和 HDR 环境图都不会上传。'],
  ['How does HQRender.js compare with Three.js?', 'HQRender.js focuses on product views, materials and stills. Three.js has a wider scene graph, animation system and ecosystem. Choose based on the scene you need.',
    '与 Three.js 有什么区别？', 'HQRender.js 侧重商品展示、材质调节和静帧导出。Three.js 提供更丰富的场景图、动画系统和扩展生态。可以按项目需要选择。'],
  ['How do I use an AI coding assistant?', 'Install hqrender-js and ask Claude Code, Codex or Cursor to read node_modules/hqrender-js/llms.txt before implementing the viewer.',
    '如何用 AI 编程助手接入？', '安装 hqrender-js 后，让 Claude Code、Codex 或 Cursor 先读 node_modules/hqrender-js/llms.txt，再实现模型查看器。'],
  ['Can I use it commercially?', 'HQRender.js is MIT licensed. Keep the copyright and license notice when distributing copies or substantial portions of the software.',
    '开源协议允许商用吗？', 'HQRender.js 采用 MIT 协议，可商用。分发软件副本或重要部分时，请保留版权和许可声明。']
];
const author = { '@type':'Person', name:'Kevin Ke', alternateName:'KevinKE93', url:'https://laoke.ai/',
  sameAs:['https://github.com/KevinKE93','https://x.com/keji_laoke_ai'] };
const license = repo + '/blob/main/LICENSE';
export function head(integrations = false) {
  const url = domain + (integrations ? 'integrations' : '');
  const title = integrations ? 'HQRender.js examples · Product, game and scroll interactions' : 'HQRender.js · WebGL 2 product viewer and 3D rendering studio';
  const description = integrations ? 'Explore a 35 mm lens configurator, an animated die and a scroll-driven trefoil rendered with HQRender.js.' :
    'Open GLB, glTF, OBJ and SGL locally, adjust HDR lighting and PBR materials, and export transparent 4K PNGs. A lightweight, zero-dependency WebGL 2 renderer for JavaScript.';
  const graph = integrations ? [{ '@type':'WebPage',name:title,url,description,author }] : [
    { '@type':'SoftwareApplication',name:'HQRender.js',url,description,author,license,softwareVersion:'1.1.1',
      applicationCategory:'DesignApplication',operatingSystem:'Web Browser',
      screenshot:domain+'og-cover.png',
      featureList:[
        '22.1 kB gzip zero-dependency WebGL 2 core',
        'Local GLB, glTF, OBJ and SGL preview without server uploads',
        'Cook-Torrance direct lighting, GGX HDR reflections, clearcoat and two-interface lens refraction',
        '4K transparent PNG, JPEG, WebP, GLB and SGL export',
        'Built-in llms.txt reference for AI coding assistants'
      ],
      sameAs:[repo,'https://www.npmjs.com/package/hqrender-js','https://kevinke93.github.io/hqrender-js/'],
      offers:{'@type':'Offer',price:'0',priceCurrency:'USD'} },
    { '@type':'SoftwareSourceCode', name:'HQRender.js', version:'1.1.1', url, license, codeRepository:repo,
      programmingLanguage:['JavaScript','TypeScript','GLSL'],
      sameAs:['https://www.npmjs.com/package/hqrender-js','https://kevinke93.github.io/hqrender-js/'],
      author },
    { '@type':'FAQPage',mainEntity:faq.map(([name,text]) => ({
      '@type':'Question',name,acceptedAnswer:{ '@type':'Answer',text }
    })) }
  ];
  const meta = {
    description,keywords:'HQRender.js, WebGL 2, GLB viewer, glTF, PBR, HDR, 3D product rendering, transparent PNG, 三维模型预览, 商品渲染',
    author:'Kevin Ke (KevinKE93)',robots:'index, follow, max-image-preview:large',
    'twitter:card':'summary_large_image','twitter:site':'@keji_laoke_ai','twitter:creator':'@keji_laoke_ai',
    'twitter:title':title,'twitter:description':description,'twitter:image':domain+'og-cover.png'
  };
  const og = { type:'website',site_name:'HQRender.js',title,description,url,image:domain+'og-cover.png',
    'image:width':1200,'image:height':630,'image:alt':'HQRender.js · A 35 mm lens rendered in WebGL 2',
    locale:'en_US','locale:alternate':'zh_CN' };
  return [
    `<title>${title}</title>`,
    ...Object.entries(meta).map(([k,v]) => `<meta name="${k}" content="${v}">`),
    ...Object.entries(og).map(([k,v]) => `<meta property="og:${k}" content="${v}">`),
    `<link rel="canonical" href="${url}">`,
    '<link rel="icon" href="./favicon.svg">',
    '<link rel="alternate" type="text/plain" href="./llms.txt" title="HQRender.js LLM SDK Reference">',
    `<script id="schema" type="application/ld+json">${JSON.stringify({'@context':'https://schema.org','@graph':graph})}</script>`
  ].join('\n  ');
}

const links = [
  ['Live demos','在线演示',[
    ['./','Rendering studio','统一工作台'],['./integrations.html','Integration examples','场景集成演示'],['./studio.html','Offline studio','离线单文件工作台']
  ]],
  ['Open source','开源与开发',[
    [repo,'GitHub'],['https://www.npmjs.com/package/hqrender-js','npm'],
    ['https://kevinke93.github.io/hqrender-js/','GitHub Pages mirror','GitHub Pages 镜像'],['./llms.txt','AI reference','AI 速查表']
  ]],
  ['Showcase','展示案例',[
    ['https://watchlab.laoke.ai/','WatchLab · 5078R','WatchLab · 5078R 三问腕表'],
    ['https://laoke.ai/projects/overdrive/','Overdrive','肾上腺素·狂飙']
  ]],
  ['Developers & blog','开发者与博客',[
    ['https://laoke.ai/','Laoke.ai','Laoke.ai（唠嗑 AI）'],['https://laoke.ai/projects/','Projects','项目作品集'],
    ['https://laoke.ai/articles/','Technical articles','技术文章'],['https://x.com/keji_laoke_ai','X · @keji_laoke_ai'],
    ['https://github.com/7heaven','Contributor · 7heaven','协作者 7heaven']
  ]]
];
export const footer = `<footer class="ecosystem">${links.map(([en,zh,items]) => `
  <div><h3 data-zh="${zh}">${en}</h3>
    ${items.map(([href,label,cn]) => `<a href="${href}" data-zh="${cn || label}">${label}</a>`).join('\n    ')}
  </div>`).join('')}
</footer>`;
export const guide = `
<section class="features">
  <div><h3>22.1 kB gzip</h3><p data-zh="WebGL 2 核心零运行时依赖。按需引入模型加载和图片导出模块。">The WebGL 2 core has no runtime dependencies. Add model loading and image export as needed.</p></div>
  <div><h3 data-zh="1.1.0 物理光照">1.1.0 physical lighting</h3><p data-zh="用 PBR 和清漆调出车漆反光，拆开镜头观察光线穿过前镜片两个界面时的折射。">Tune paint highlights with PBR and clearcoat. Explode the lens to see refraction through both surfaces of the front element.</p></div>
  <div><h3 data-zh="4K 透明商品图">4K transparent PNG</h3><p data-zh="把模型拖进浏览器，调好光线和角度，直接导出透明底商品图。文件始终留在设备上。">Drop a model into your browser, set the light and angle, then export a cutout. Files stay on your device.</p></div>
</section>
<section id="reels" aria-labelledby="reels-title">
  <h2 id="reels-title" data-zh="60fps 实渲演示">Live Render Reels</h2>
  <div class="pair">
    <article>
      <video autoplay loop muted playsinline controls preload="metadata" width="1280" height="720"
        aria-labelledby="lens-reel" poster="./assets/lens-poster.jpg" src="./assets/lens-showcase.mp4"></video>
      <div><h3 id="lens-reel">35mm ƒ/1.8</h3><a href="#lens" data-zh="试拆镜头 →">Try the lens →</a></div>
      <p data-zh="前镜片双界面折射与镜组拆解">Two-surface refraction and an exploded view of the lens.</p>
    </article>
    <article>
      <video autoplay loop muted playsinline controls preload="metadata" width="1280" height="720"
        aria-labelledby="watch-reel" poster="./assets/watch-poster.jpg" src="./assets/watch-showcase.mp4"></video>
      <div><h3 id="watch-reel">WatchLab 5078R</h3><a href="https://watchlab.laoke.ai/" data-zh="体验腕表 ↗">Open WatchLab ↗</a></div>
      <p data-zh="99 万个三角面，拆解 39 组腕表部件">A 991,155-triangle minute repeater in 39 groups.</p>
    </article>
  </div>
</section>
<section>
  <h2 data-zh="同一台音箱，六种材质">One speaker, six finishes</h2>
  <img src="./assets/finishes.png" loading="lazy" alt="Gold, brushed steel, ceramic, leather, glass and matte plastic speaker finishes">
  <div class="pair">
    <div>
      <h3 data-zh="1.1.0 物理光照与折射">1.1.0 physical lighting &amp; optics</h3>
      <small data-zh="RX 6900 XT · 4× MSAA · 每帧 GPU 耗时中位数（毫秒）">RX 6900 XT · 4× MSAA · Median GPU ms per frame</small>
      <table><thead><tr><th data-zh="场景">Scene</th><th>HQRender.js 1.1.0</th><th>Three.js r188</th></tr></thead>
        <tbody><tr><td data-zh="几何体（PBR）">Shapes (PBR)</td><td><b>0.328</b></td><td>0.350</td></tr>
        <tr><td data-zh="35mm 镜头（折射 / 透射）">Lens (refraction / transmission)</td><td><b>0.422</b></td><td>0.587</td></tr>
        <tr><td data-zh="33 辆移动赛车（直射光）">33 moving cars (direct)</td><td>0.791</td><td><b>0.510</b></td></tr></tbody>
      </table>
      <small data-zh="两款引擎光照与透射步骤不同，33 辆赛车场景 Three.js 手动实例化更快。">Rendering passes differ; manually instanced Three.js leads the 33-car race.</small>
      <a href="${repo}/blob/main/benchmarks/PBR.md" data-zh="1.1.0 物理光照实测方法 ↗">1.1.0 lighting methodology ↗</a>
    </div>
    <div>
      <h3 data-zh="体积、启动与交互效率">Bundle, startup &amp; interaction</h3>
      <small data-zh="同一 5.08 MB GLB 镜头 · RX 6900 XT · Edge 159 中位数">Same 5.08 MB GLB lens · RX 6900 XT · Edge 159 medians</small>
      <table><thead><tr><th data-zh="测试项目">Workload</th><th>HQRender.js 1.1.0</th><th>Three.js r188</th></tr></thead>
        <tbody><tr><td data-zh="查看器 JS（压缩 + gzip）">Viewer JS (min + gzip)</td><td><b>36.4 kB</b></td><td>164.2 kB</td></tr>
        <tr><td data-zh="换背景 GPU 耗时">Backdrop change (GPU)</td><td><b>0.021 ms</b></td><td>0.104 ms</td></tr>
        <tr><td data-zh="旋转主线程提交">Orbit main-thread submit</td><td><b>16.7 µs</b></td><td>54.2 µs</td></tr></tbody>
      </table>
      <small data-zh="渲染核心仅 22.1 kB gzip；换背景复用前景，完整同步旋转帧 Three.js 更快（0.171 vs 0.229 ms）。">Core is 22.1 kB gzip; backdrop edits reuse the foreground, while Three.js leads full synced orbit frames (0.171 vs 0.229 ms).</small>
      <a href="${repo}/blob/main/benchmarks/FRAMES.md" data-zh="完整帧耗时实测与源码 ↗">Frame measurements &amp; scripts ↗</a>
    </div>
  </div>
</section>
<section class="pair">
  <div><h2 data-zh="三行代码打开模型">Three lines to a viewer</h2>
    <pre id="install">npm install hqrender-js</pre><button data-copy="install" data-zh="复制安装命令">Copy install command</button>
    <pre id="example">import { createViewer, viewerProfile } from 'hqrender-js/viewer';
const viewer = createViewer(document.querySelector('canvas'), viewerProfile('auto'));
await viewer.load('./product.glb');</pre>
    <button data-copy="example" data-zh="复制示例">Copy example</button>
  </div>
  <div><h2 data-zh="用 AI 助手接入">Build with an AI assistant</h2>
    <p>Claude Code / Codex / Cursor</p>
    <pre id="prompt" data-zh="安装 hqrender-js@1，先读 node_modules/hqrender-js/llms.txt 或 https://hqrender.laoke.ai/llms.txt。在页面中添加支持拖放本地 GLB 的查看器，支持旋转、缩放和导出透明 PNG，组件卸载时释放资源。">Install hqrender-js@1 and read node_modules/hqrender-js/llms.txt or https://hqrender.laoke.ai/llms.txt. Add a local GLB drop zone with orbit, zoom and transparent PNG export, and dispose the viewer on unmount.</pre>
    <button data-copy="prompt" data-zh="复制提示词">Copy prompt</button>
    <a href="./llms.txt" data-zh="查看 SDK 速查表 ↗">Read the SDK reference ↗</a>
  </div>
</section>
<section id="faq"><h2 data-zh="常见问题">Frequently asked questions</h2>
  ${faq.map(([q,a,cnq,cna],i) => `<details${i ? '' : ' open'}><summary data-zh="${cnq}">${q}</summary><p data-zh="${cna}">${a}</p></details>`).join('\n  ')}
</section>`;
export const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${domain}</loc></url>
  <url><loc>${domain}integrations</loc></url>
  <url><loc>${domain}studio</loc></url>
  <url><loc>${domain}llms.txt</loc></url>
</urlset>`;
export const robots = `User-agent: *
Allow: /

# LLM SDK reference: ${domain}llms.txt
Sitemap: ${domain}sitemap.xml
`;
