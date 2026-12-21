# HQRender.js

**轻量级 WebGL 2 渲染器，支持 JavaScript 和 TypeScript。** 导入 GLB，切换材质、布光，直接导出商品图。查看器自带触控和缩放，也可以单独引入 gzip 后 22.1 kB 的渲染核心，接入自己的游戏循环。

[交互工作台 · 另存为 studio.html](https://raw.githubusercontent.com/KevinKE93/hqrender-js/f0c244e63e0554949e863a19c0a2072ffddc6fc1/demo/studio.html) · [AI 一键安装](#ai-一键安装与接入) · [在线手表案例](https://watchlab.laoke.ai/) · [镜头实验室](https://github.com/KevinKE93/hqrender-js/releases/download/v1.0.1/hqrender.html) · [English](README.md)

[![同一台音箱的金色、拉丝钢、陶瓷、皮革、玻璃和哑光塑料外壳](benchmarks/screenshots/finishes.png)](docs/MATERIALS.md#start-with-a-preset)

同一机位和 HDR 光照，只切换[六种材质预设](docs/MATERIALS.md#start-with-a-preset)。在工作台里选玻璃，再转动音箱，可以看到电路板和线圈。

**1.1.0 新增** · 创建查看器时传入 `{ ...viewerProfile('auto'), shading: 'cook-torrance', ibl: 'ggx' }` 即可开启 [Cook–Torrance 光照和 GGX 反射](docs/PBR.md)。可按需添加车漆清漆层、局部动态投影、前镜片折射和色散。默认保留经典光照。

## AI 一键安装与接入

在 Codex、Claude Code 或 Cursor 中打开项目，复制下面整段提示词。已有查看器的项目，可以直接引用 [SDK 速查表](https://cdn.jsdelivr.net/npm/hqrender-js@1.1.0/llms.txt)，告诉 AI 要改哪个功能。

```text
用当前项目的包管理器安装 hqrender-js@1。
读取 node_modules/hqrender-js/llms.txt 或
https://cdn.jsdelivr.net/npm/hqrender-js@1.1.0/llms.txt
用 viewerProfile('auto') 接入自适应 3D 查看器，加一个下载 PNG 的按钮。
优先加载项目里的静态 GLB，没有就加本地文件选择器。
展示加载错误，组件卸载时释放查看器。运行构建，检查模型可见、
拖拽旋转、缩放和 PNG 导出。列出改动文件和没能验证的项目。
```

## 三行代码接入 3D 商品查看器

```sh
npm install hqrender-js
```

```html
<canvas id="product" style="width:100%;height:420px"></canvas>
```

```js
import { createViewer, viewerProfile } from 'hqrender-js/viewer';
const view = createViewer(document.querySelector('#product'), viewerProfile('auto'));
const model = await view.load('/models/product.glb');
```

[设备档位](docs/VIEWER.md#choose-a-device-budget)可选自动、紧凑、均衡或高画质，支持逐项覆盖。组件卸载时调用 `view.dispose()`。也可以[直接在 HTML 中引入](docs/VIEWER.md)。

## 独立调节反射和高光，导出透明 PNG

```js
import { materialPreset } from 'hqrender-js';

const id = model.scene.parts[0].material;
view.setMaterial(id, materialPreset('brushedSteel', { roughness: 0.28, reflection: 0.8 }));
view.setLighting({ ambient: 0.9, diffuse: 1.1, specular: 0.7, reflection: 1.2 });
const png = await view.capture({ width: 2400, height: 2400, background: 'transparent' });
```

上面的材质反射强度为默认值的 0.8 × 1.2 = **0.96 倍**。[环境光、漫反射和直接高光](docs/ENVIRONMENT.md#control-the-light)可分别调节。只换白底时调用 `view.setLighting({ background: [1, 1, 1] })`，渲染器会复用上一帧的前景。

## HQRender.js 与 Three.js 实测

[1.1 GPU 实测](benchmarks/PBR.md) · 在 RX 6900 XT 上，HQRender.js 与 Three.js r188 的 GPU 帧时间中位数分别为混合材质 **0.328 / 0.350 ms**、镜片折射 **0.422 / 0.587 ms**、33 辆赛车 **0.791 / 0.510 ms**。两者渲染流程有差异。1.1 版查看器压缩并 gzip 后为 36.4 kB。

同一份 GLB 商品模型，1.0 版查看器 **JS 体积小 82%，旋转时每帧主线程提交耗时低 69%**。计入 GPU 工作和回读后，Three.js 的镜头旋转更快。

| 实测项目 | HQRender.js 1.0 | Three.js 0.188 |
| --- | ---: | ---: |
| [交互查看器 JS，经压缩和 gzip](benchmarks/README.md) | **29.1 kB** | 164.2 kB |
| [启动，含 5.08 MB GLB，18 次](benchmarks/results.json) | **72.1 ms** | 94.3 ms |
| [镜头旋转，每帧主线程提交](benchmarks/FRAMES.md) | **16.7 µs** | 54.2 µs |
| [换背景，GPU 计时](benchmarks/FRAMES.md#gpu-time) | **0.021 ms** | 0.104 ms |
| [镜头旋转，每帧含 GPU 工作与回读](benchmarks/FRAMES.md) | 0.229 ms | **0.171 ms** |
| [33 辆赛车，双方输入独立网格](benchmarks/GAME.md) | **0.797 ms** | 1.428 ms |
| [33 辆赛车，Three.js 手动实例化](benchmarks/GAME.md) | 0.797 ms | **0.572 ms** |

数据为 Edge 159、RX 6900 XT 的中位数。启动使用本地 HTTP 和 800 × 600 画布，耗时区间有重叠。镜头使用 1600 × 1200，Three.js 使用双平行光和半球光。换背景时 HQRender.js 复用前景，Three.js 示例重绘场景。游戏为 1280 × 720。帧时间不含浏览器上屏。

[![HQRender.js 与 Three.js 同机位对照，两种 HDR 光照下的玻璃天球仪，以及 33 辆赛车的城市赛道](benchmarks/screenshots/scenes.png)](benchmarks/FRAMES.md)

- **电商选配** · [玻璃球测试](benchmarks/SPHERES.md)对比陶瓷、黄金和透明外壳，两种 HDR 以及从 224 到 588,288 个三角面的球壳。两个示例都使用透明混合近似玻璃。
- **游戏** · [夜间赛道](benchmarks/GAME.md)每帧更新 330 个部件，自动实例化把首帧几何绘制从 1,489 次减到 **95 次**。[接入现有游戏循环](docs/RECIPES.md)。
- **网站** · [先加载预览](docs/VIEWER.md)，再用完整模型查看细节。镜头几何通过 [SGL 压缩约 19 倍](benchmarks/QUALITY.md#how-much-changes-after-geometry-compression)，纹理另计。

## 六款 WebGL 查看器渲染同一个镜头

与 [Three.js、Babylon.js、Google model-viewer、Threepipe 和 Filament Web 同场测试](benchmarks/README.md)时，HQRender.js **查看器压缩后体积最小，启动耗时中位数最低**。各方案保留各自的布光和取景，可以对照镀膜反射和对焦环滚花。

[![HQRender.js、Three.js、Babylon.js、Google model-viewer、Threepipe 与 Filament Web 镜头实测](benchmarks/screenshots/viewers.png)](benchmarks/README.md)

[同机位与 RoomEnvironment 对比](benchmarks/QUALITY.md) · [水瓶纹理](benchmarks/FRAMES.md#water-bottle) · [金属粗糙度球阵与阴影](benchmarks/FRAMES.md#metal-rough-spheres) · [与 alpha.6 逐像素对比 112 帧](benchmarks/fidelity.json)

## 接入与兼容

MIT · 零运行时依赖 · [1.x API 与迁移](docs/COMPATIBILITY.md) · [电商、游戏和滚动展示案例](https://github.com/KevinKE93/hqrender-js/releases/download/v1.0.1/integrations.html)

支持自包含静态 GLB/glTF、OBJ、SGL 和顶点数组。玻璃采用近似效果，1.0 暂不支持骨骼动画。[输入](docs/IO.md) · [输出](docs/OUTPUT.md) · [React](docs/VIEWER.md) · [设备测试](docs/PERFORMANCE.md) · [路线图](ROADMAP.md)

作者为 [KevinKE93](https://github.com/KevinKE93)、[7heaven](https://github.com/7heaven) 和 OpenAI Codex（AI 协作者）。
