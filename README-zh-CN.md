# HQRender.js

**22 kB 零依赖 WebGL 2 渲染器 & 浏览器本地 3D 摄影棚。** 打开网页拖入本地 `GLB / glTF / OBJ / SGL`，切换物理材质与 HDR 布光，直接导出 **4K 透明底商品图**——所有渲染留在本地浏览器，文件不上传服务器；也可以按需引入核心模块接入 React、Vue 或自己的游戏循环。

**[立即打开在线工作台（支持拖入本地模型 · 自动演示）](https://kevinke93.github.io/hqrender-js/)** · [主域名 hqrender.laoke.ai](https://hqrender.laoke.ai/) · [35mm 镜头折射](https://kevinke93.github.io/hqrender-js/#lens) · [夜间赛车](https://kevinke93.github.io/hqrender-js/#arcade) · [WatchLab 5078R 案例](https://watchlab.laoke.ai/) · [开发者博客 Laoke.ai](https://laoke.ai/) · [English](README.md)

[![同一台音箱的金色、拉丝钢、陶瓷、皮革、玻璃和哑光塑料外壳](benchmarks/screenshots/finishes.png)](https://kevinke93.github.io/hqrender-js/)

同一机位与 HDR 光照，只切换[六种材质预设](docs/MATERIALS.md#start-with-a-preset)。在[在线工作台](https://kevinke93.github.io/hqrender-js/)里点 **自动演示** 可一键环绕轮播全部材质（选玻璃能透视内部电路板与铜线圈）；直接把你手里的 `.glb` / `.obj` 或 `.hdr` 拖进画布，就能立刻打光并导出 4K 透明 PNG。

## 为什么做 HQRender.js

- **极轻、零运行时依赖**：核心仅 **22.1 kB** gzip，1.1.0 自适应交互查看器 **36.4 kB** gzip（1.0 经典版 29.1 kB vs Three.js 164.2 kB），自带触控旋转、双指缩放与分辨率自适应。
- **1.1.0 物理画质（按需开启）**：传入 `{ shading: 'cook-torrance', ibl: 'ggx' }` 即可开启 [Cook–Torrance 直接高光与 GGX 环境光](docs/PBR.md)，支持车漆清漆（Clearcoat）、Filmic 色调映射、局部动态投影、湿路倒影与前镜片双界面折射色散；默认保持经典模式 100% 兼容。
- **纯本地出图 + AI 编程友好**：浏览器本地解码并导出 4K 透明 PNG / 1:1 商品图 / GLB / SGL；包内和官网根目录提供 [llms.txt](https://hqrender.laoke.ai/llms.txt)，一句话就能让 AI 编程助手完成接入。

## AI 一键安装与接入

在 Claude Code、Codex 或 Cursor 中打开项目，复制下面提示词即可完成接入。已有查看器的项目，直接附带 [SDK 速查表](https://hqrender.laoke.ai/llms.txt) 说明要调整的效果即可。

```text
用当前项目的包管理器安装 hqrender-js@1。
读取 node_modules/hqrender-js/llms.txt 或 https://hqrender.laoke.ai/llms.txt
用 viewerProfile('auto') 接入自适应 3D 查看器，加一个导出透明 PNG 的按钮。
优先加载项目里的静态 GLB，没有就加本地文件选择器和拖放入口。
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

支持 `auto`、`compact`、`balanced`、`high` 四档[设备预算](docs/VIEWER.md#choose-a-device-budget)与逐项覆盖，组件卸载时调用 `view.dispose()`；也支持[纯 HTML 无构建接入](docs/VIEWER.md)。

## 调节物理材质、清漆、折射与 4K 透明出图

```js
import { materialPreset } from 'hqrender-js';

// 1.1.0 物理光照：创建查看器时传入 { ...viewerProfile('auto'), shading: 'cook-torrance', ibl: 'ggx' }
const id = model.scene.parts[0].material;
view.setMaterial(id, materialPreset('brushedSteel', { roughness: 0.28, reflection: 0.8, clearcoat: 0.5 }));
view.setLighting({ ambient: 0.9, diffuse: 1.1, specular: 0.7, reflection: 1.2, toneMapping: 'filmic' });
const png = await view.capture({ width: 2400, height: 2400, background: 'transparent' });
```

[环境光、漫反射、高光、反射与 HDR 旋转](docs/ENVIRONMENT.md#control-the-light)可独立调节；车漆清漆、局部阴影、湿路倒影与镜片双界面折射参数详见 [1.1.0 物理光照文档](docs/PBR.md)。只换纯色背景时调用 `view.setLighting({ background: [1, 1, 1] })`，渲染器会直接复用上一帧前景。

## 实测对比：HQRender.js vs Three.js

### 1.1.0 物理光照与光学折射（GPU 帧时间）

本机 Radeon RX 6900 XT、Edge 159、4× MSAA，每档测量 72 组共 1,296 帧，取中位数（毫秒，越低越好）。[完整测试方法与原始数据](benchmarks/PBR.md)。

| 场景 | HQRender.js 1.0.1 | HQRender.js 1.1.0 | Three.js r188 |
| --- | ---: | ---: | ---: |
| 圆柱、球体、圆锥（PBR） | 0.272 | **0.328** | 0.350 |
| 35mm 镜头（双界面折射 / 透射） | 0.275 | **0.422** | 0.587 |
| 33 辆移动赛车（物理直射光） | 0.723 | 0.791 | **0.510** |

> 1.0.1 列为经典光照与透明混合玻璃；两款引擎的光照、滤波与透射管线各有差异，33 辆赛车场景 Three.js 手动实例化仍领先。1.1.0 的 GGX 环境光过滤相对误差由原实验版 16.56% 降至 **2.24%**，CPU 预处理耗时从 230.9 ms 降至 **49.0 ms**。经典模式与 1.0.1 逐像素对比 112 帧（1.344 亿像素）零差异。

### 体积、启动与经典场景实测

同一份 5.08 MB GLB 镜头模型，1.0 经典查看器 **JS 体积小 82%，每帧主线程提交耗时低 69%**；计入完整 GPU 与回读后，Three.js 旋转帧更快。

| 实测项目 | HQRender.js 1.0 | Three.js 0.188 |
| --- | ---: | ---: |
| [交互查看器 JS（压缩 + gzip）](benchmarks/README.md) | **29.1 kB**（1.1.0 为 36.4 kB） | 164.2 kB |
| [启动耗时（含 5.08 MB GLB，18 次中位数）](benchmarks/results.json) | **72.1 ms** | 94.3 ms |
| [镜头旋转主线程提交](benchmarks/FRAMES.md) | **16.7 µs** | 54.2 µs |
| [更换背景 GPU 耗时](benchmarks/FRAMES.md#gpu-time) | **0.021 ms** | 0.104 ms |
| [镜头旋转（含 GPU 工作与回读）](benchmarks/FRAMES.md) | 0.229 ms | **0.171 ms** |
| [33 辆赛车（输入独立网格）](benchmarks/GAME.md) | **0.797 ms** | 1.428 ms |
| [33 辆赛车（Three.js 手动 InstancedMesh）](benchmarks/GAME.md) | 0.797 ms | **0.572 ms** |

[![HQRender.js 与 Three.js 同机位对照，两种 HDR 光照下的玻璃天球仪，以及 33 辆赛车的城市赛道](benchmarks/screenshots/scenes.png)](benchmarks/FRAMES.md)

- **电商选配**：[玻璃球压力测试](benchmarks/SPHERES.md)覆盖 224 至 588,288 三角面与双 HDR 切换。
- **游戏循环**：[夜间赛道](benchmarks/GAME.md)每帧更新 330 个部件，自动实例化把首帧绘制从 1,489 次压到 **95 次**；[接入自有游戏循环](docs/RECIPES.md)。
- **轻量网页**：支持先预览后加载高模，[SGL 几何压缩约 19 倍](benchmarks/QUALITY.md#how-much-changes-after-geometry-compression)（贴图另计）。

## 六款 WebGL 查看器同场对比

与 [Three.js、Babylon.js、Google model-viewer、Threepipe 和 Filament Web 同场测试](benchmarks/README.md)时，HQRender.js 查看器压缩体积最小、启动中位数最低。

[![HQRender.js、Three.js、Babylon.js、Google model-viewer、Threepipe 与 Filament Web 镜头实测](benchmarks/screenshots/viewers.png)](benchmarks/README.md)

[同机位与 RoomEnvironment 对比](benchmarks/QUALITY.md) · [水瓶纹理](benchmarks/FRAMES.md#water-bottle) · [金属粗糙度球阵与阴影](benchmarks/FRAMES.md#metal-rough-spheres) · [112 帧逐像素回归](benchmarks/fidelity.json)

## 兼容范围与文档

MIT 协议 · 零运行时依赖 · 支持自包含静态 GLB/glTF、OBJ、SGL 和顶点数组（暂不支持骨骼动画）。

- **文档**：[1.1.0 物理光照与光学](docs/PBR.md) · [查看器与 React](docs/VIEWER.md) · [材质预设](docs/MATERIALS.md) · [输入与限制](docs/IO.md) · [导出 PNG/GLB/SGL](docs/OUTPUT.md) · [兼容性](docs/COMPATIBILITY.md) · [部署说明](docs/DEPLOY.md) · [路线图](ROADMAP.md)

## 在线演示、展示案例与开发者

| 类别 | 入口 |
| --- | --- |
| **在线工作台（主站）** | [hqrender.laoke.ai](https://hqrender.laoke.ai/) · [场景集成演示](https://hqrender.laoke.ai/integrations) · [单文件工作台](https://hqrender.laoke.ai/studio) · [llms.txt](https://hqrender.laoke.ai/llms.txt) |
| **开源镜像与包** | [GitHub 仓库](https://github.com/KevinKE93/hqrender-js) · [GitHub Pages 镜像](https://kevinke93.github.io/hqrender-js/) · [npm (hqrender-js)](https://www.npmjs.com/package/hqrender-js) |
| **3D 展示案例** | [WatchLab · 百达翡丽 5078R 三问腕表](https://watchlab.laoke.ai/) · [肾上腺素·狂飙](https://laoke.ai/projects/overdrive/) |
| **开发者博客与致谢** | [Laoke.ai（唠嗑 AI）](https://laoke.ai/) · [项目作品集](https://laoke.ai/projects/) · [X `@keji_laoke_ai`](https://x.com/keji_laoke_ai) · 协作者 [7heaven](https://github.com/7heaven) & AI 协作者 |
