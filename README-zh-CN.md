# HQRender.js

**三行 JavaScript，让商品模型拥有棚拍质感。** 导入 GLB 就能看到镜片镀膜、金属高光和对焦环上的滚花，无需手动布光或下载 HDR 环境贴图。

[![同一镜头与机位，左侧为 HQRender.js 内置棚灯，右侧为 Three.js 双平行光加半球光](benchmarks/screenshots/lens-pair.png)](benchmarks/QUALITY.md)

同一份 15.3 万三角面的镜头模型，与本次 Three.js 查看器相比，**示例脚本小 83%，启动耗时中位数低 26%**。

| 实测项目 | HQRender.js | Three.js |
| --- | ---: | ---: |
| 交互查看器 JS，经压缩和 gzip | **27.8 kB** | 164.2 kB |
| 启动耗时，六轮中位数 | **73.8 ms** | 99.3 ms |
| 1600 × 1200 旋转渲染，每帧耗时 | 0.313 ms | **0.175 ms** |

Edge 159 · RX 6900 XT · 本地 HTTP。脚本体积不含 5.08 MB 模型。启动计时包含模型加载，画布为 800 × 600。旋转耗时按批量绘制折算。[查看玻璃与滚花局部图，含 Three.js 环境反射对照](benchmarks/QUALITY.md) · [六种方案实测](benchmarks/README.md)

[下载镜头实验室](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.5/hqrender.html) · [在线手表案例](https://watchlab.laoke.ai/) · [电商、游戏、网站演示](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.5/integrations.html) · [English](README.md)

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
- **游戏**可将 gzip 后 **13.8 kB** 的[渲染核心](docs/API.md)接入已有帧循环。[实测 2,304 个共享几何的方块只需一次绘制提交](docs/PERFORMANCE.md)。
- **网站**可[先加载预览](docs/VIEWER.md)，拖动时降低分辨率，松手后恢复高清。镜头几何数据经 SGL [压缩约 19 倍](benchmarks/QUALITY.md#how-much-changes-after-geometry-compression)。

**WebGL 2 · TypeScript 声明 · 零运行时依赖 · MIT**。当前为 Alpha 版，支持自包含静态 GLB/glTF、OBJ、SGL 和顶点数组。玻璃为近似效果，暂不支持骨骼动画。[输入](docs/IO.md) · [输出](docs/OUTPUT.md) · [React 与 HTML](docs/VIEWER.md) · [路线图](ROADMAP.md)

作者为 [KevinKE93](https://github.com/KevinKE93) 和 OpenAI Codex（AI 协作者）。
