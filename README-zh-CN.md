# HQRender.js

**三行 JavaScript，让商品模型拥有棚拍质感。** 用这个轻量级 WebGL 2 渲染器加载 GLB，就能看到镜片镀膜、金属高光和对焦环上的滚花，无需手动布光或下载 HDR 环境贴图。

[![同一镜头与机位，左侧为 HQRender.js 内置棚灯，右侧为 Three.js 双平行光加半球光](benchmarks/screenshots/lens-pair.png)](benchmarks/QUALITY.md)

## HQRender.js 和 Three.js 加载同一个 GLB 商品模型

在这组镜头测试中，HQRender.js 查看器的 **JS 体积小 83%，启动耗时低 42%**。旋转时，更新相机和提交绘制命令的**主线程耗时低 75%**。计入 GPU 工作后，Three.js 的单帧绘制更快。

| 同一份模型，153,356 个三角面 | HQRender.js | Three.js |
| --- | ---: | ---: |
| 交互查看器 JS，经压缩和 gzip | **28.3 kB** | 164.2 kB |
| 800 × 600 启动，含模型加载 | **86.1 ms** | 148.1 ms |
| 1600 × 1200 每帧主线程提交 | **12.5 µs** | 50.0 µs |
| 1600 × 1200 每帧绘制，含 GPU | 0.238 ms | **0.167 ms** |

**比 alpha.5 降低 20% 绘制耗时**，[100 帧共 1.2 亿个像素逐通道一致](benchmarks/FRAMES.md)。数据为 Edge 159、RX 6900 XT、本地 HTTP 下的中位数。启动测了六轮，耗时区间有重叠。JS 体积不含 5.08 MB 模型，绘制耗时不含浏览器上屏。

[下载镜头实验室](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.6/hqrender.html) · [在线手表案例](https://watchlab.laoke.ai/) · [电商、游戏、网站演示](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.6/integrations.html) · [English](README.md)

## 三行接入

```sh
npm install hqrender-js
```

```html
<canvas id="product" style="width:100%;height:420px"></canvas>
```

```js
import { createViewer } from 'hqrender-js/viewer';
const view = createViewer(document.querySelector('#product'));
const model = await view.load('/models/product.glb');
```

支持自动取景、拖动旋转、双指缩放和按需重绘。组件卸载时调用 `view.dispose()`。

## 换材质，出透明底商品图

```js
view.setMaterial(model.scene.parts[0].material, {
  color: [0.64, 0.27, 0.115], metalness: 0.94, roughness: 0.22
});
view.setLighting({ rotation: 28, exposure: 1.1 });
const png = await view.capture({ width: 2400, height: 2400, background: 'transparent' });
```

- **电商**可调整相机、材质、阴影和 HDR 光照，[批量导出多角度商品图](docs/RECIPES.md)。
- **游戏**可将 gzip 后 **14.3 kB** 的[渲染核心](docs/API.md)接入已有帧循环。[实测 2,304 个共享几何的方块只需一次绘制提交](docs/PERFORMANCE.md)。
- **网站**可[先加载预览](docs/VIEWER.md)，拖动时降低分辨率，松手后恢复高清。镜头几何数据经 SGL [压缩约 19 倍](benchmarks/QUALITY.md#how-much-changes-after-geometry-compression)。

## 六款 WebGL 查看器渲染同一个镜头

与 [Three.js、Babylon.js、Google model-viewer、Threepipe 和 Filament Web 同场测试](benchmarks/README.md)时，HQRender.js 的**查看器压缩后体积最小，启动耗时中位数最低**。各方案保留各自的光照和取景，放大可查看镀膜反光和对焦环纹理。

[![HQRender.js、Three.js、Babylon.js、Google model-viewer、Threepipe 与 Google Filament Web 的 GLB 镜头对照](benchmarks/screenshots/viewers.png)](benchmarks/README.md)

- **玻璃与金属** · 固定机位，比较[内置棚灯、Three.js 直接光和 RoomEnvironment 的反射与滚花细节](benchmarks/QUALITY.md)。
- **材质、HDR 和阴影** · 用 [Khronos 公开模型](benchmarks/ASSETS.md)里的[水瓶](benchmarks/FRAMES.md#water-bottle)和[金属粗糙度球阵](benchmarks/FRAMES.md#metal-rough-spheres)分别测试素模、原始材质、HDR 光照和投影，逐档对照截图和帧时间。
- **重复物体** · 绘制 2,304 个方块时，[自动合批](benchmarks/FRAMES.md#repeated-geometry)的吞吐量是 Three.js 逐个绘制的 **7.8 倍**。手动使用 Three.js `InstancedMesh` 还能更快。

**WebGL 2 · TypeScript 声明 · 零运行时依赖 · MIT**。当前为 Alpha 版，支持自包含静态 GLB/glTF、OBJ、SGL 和顶点数组。玻璃为近似效果，暂不支持骨骼动画。[输入](docs/IO.md) · [输出](docs/OUTPUT.md) · [React 与 HTML](docs/VIEWER.md) · [路线图](ROADMAP.md)

作者为 [KevinKE93](https://github.com/KevinKE93) 和 OpenAI Codex（AI 协作者）。
