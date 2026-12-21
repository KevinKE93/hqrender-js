# HQRender.js

**从加载商品模型到批量出图，用同一套 JavaScript 接口。** 适合电商商品展示、游戏道具和网站三维视觉。基于 WebGL 2，提供 TypeScript 声明，零运行时依赖。

**核心 13.8 kB** · **可交互 GLB 示例 27.8 kB** · gzip 后实测 · MIT

[下载离线实验室](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.4/hqrender.html) · [WatchLab 在线案例](https://watchlab.laoke.ai/) · [六组实测与截图](benchmarks/README.md) · [画质对比](benchmarks/QUALITY.md) · [英文说明](README.md) · [路线图](ROADMAP.md)

![在展厅 HDR 光照下调整镜头材质、主光阴影和拆解进度](docs/lab.png)

## 三行接入

```sh
npm install hqrender-js
```

先给画布指定 CSS 大小，例如 `<canvas id="product" style="width:100%;height:420px"></canvas>`。

```js
import { createViewer } from 'hqrender-js/viewer';
const view = createViewer(document.querySelector('#product'));
const model = await view.load('/models/product.glb');
```

默认支持自动取景、拖动旋转、双指或滚轮缩放、响应式布局和按需重绘。传入文件选择器返回的 File 也可以。切换商品时再次调用 `view.load`，自动取消上次加载。加载失败保留最近成功显示的模型。组件卸载时调用 `view.dispose()`。

不用打包工具时，可下载 [hqrender.js](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.4/hqrender.js)，从同一目录的 HTTP(S) 页面导入 `./hqrender.js`。如需后台解码，将 [decode.worker.js](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.4/decode.worker.js) 放在同一目录并设置 `worker: true`。[完整 HTML 与 React 示例](docs/VIEWER.md)

本版为 `0.1.0-alpha.4`。从旧版 GitHub 安装包迁移时，把导入路径里的 `@kevinke93/hqrender-js` 换成 `hqrender-js`，子路径保持不变。[下载固定版本](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.4/hqrender-js-0.1.0-alpha.4.tgz)

## 用在你的项目里

### 电商商品换色与多角度出图

```js
const shell = model.scene.parts[0].material;
view.setMaterial(shell, { color: [0.64, 0.27, 0.115], metalness: 0.94, roughness: 0.22 });
view.setLighting({ rotation: 28, exposure: 1.1 });
view.setQuality({ shadowMapSize: 1024 });

const shots = [];
for (const yaw of [0, 45, 90]) {
  shots.push(await view.capture({
    width: 1600, height: 1600, camera: { yaw, pitch: 12 },
    background: 'transparent', samples: 4
  }));
}
```

得到三张透明 PNG。截图会在异步编码前恢复页面原有的相机和分辨率。可导入 [HDR 环境光](docs/ENVIRONMENT.md)，用法线、粗糙度等[五类贴图](docs/MATERIALS.md)控制表面质感。开启[主光阴影](docs/API.md#key-shadows)后，仅转动相机时会复用已有阴影贴图。

### 游戏道具接入现有循环

```js
import { createStudio } from 'hqrender-js';
import { loadModel } from 'hqrender-js/io';

const item = await loadModel('/assets/item.sgl');
const studio = createStudio(gameCanvas, { camera: item.camera });
studio.setScene(item.scene);

function draw(seconds) {
  studio.setTransform(item.scene.parts[0].id, { rotation: [0, seconds * 30, 0] });
  return studio.render();
}
```

应用控制时间、输入和渲染频率。卸载时依次调用 `studio.dispose()` 和 `item.dispose()`。相邻的不透明零件若共享材质和相同的几何数组，SDK 会自动合批，并剔除视野外的物体。可通过 `render()` 的返回值查看提交次数、三角面数、剔除数和阴影绘制次数。

### 网站滚动与交互

```js
const hero = createViewer(heroCanvas, {
  lighting: { background: 'transparent' },
  controls: { wheel: false },
  interactionQuality: { maxPixels: 1_000_000, samples: 0, settleMs: 150 }
});
await hero.load('/hero.glb', { preview: '/small.sgl', worker: true });
```

小模型由应用提供。关闭滚轮缩放后，用户仍可正常滚动页面。拖动时降低像素预算，松手 150 毫秒后恢复高清。透明画布可与网页文字、按钮叠加。

[下载三种应用演示](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.4/integrations.html) · [查看接入源码](examples/hosts/hosts.js)

![商品换色、游戏道具和滚动驱动的网页转场](docs/integrations.png)

## 看清刻字、镀膜与金属反光

下图从左到右分别以 **800 × 600、1600 × 1200、3200 × 2400** 渲染，统一输出为 800 × 600，再将局部放大两倍。上排看刻字与金色细线，下排看镀膜与镜筒纹路。

[![三档分辨率下的镜头刻字和镀膜](benchmarks/screenshots/hqrender-detail.png)](benchmarks/QUALITY.md)

在这套布光下，紫色镀膜和金属高光突出，光圈叶片较暗。原尺寸的金色细线还有锯齿。以四倍宽高的缩小图作参考，将渲染宽高各提高一倍，强边缘平均亮度误差从 **5.44 降至 1.98**（满刻度 255），需要渲染四倍像素。建议交互时按屏幕大小渲染，商品主图再提高分辨率。[查看六种渲染方案的局部图与测试方法](benchmarks/QUALITY.md)

将镜头几何数据压缩约 19 倍后，四个视角中有 **0.22%～0.45%** 的前景像素在任一 RGBA 通道的偏差超过 8 级，最大偏差 76 级。用于精细零件时应复核局部轮廓。[查看压缩前后对比](benchmarks/QUALITY.md#how-much-changes-after-geometry-compression)

## 与常用开源项目实测对比

同一份 5.08 MB 的镜头 GLB，153,356 个三角面，全部通过显示、旋转、滚轮缩放和卸载检查。每个方案预热一次，轮换顺序测六次。

| 方案 | 示例代码与运行时 gzip | 启动中位数 | 适合的需求 |
| --- | ---: | ---: | --- |
| **HQRender.js** | **27.8 kB** | **73.8 ms** | 小体积接入、可编程商品展示、出图、手动帧循环 |
| Three.js | 164.2 kB | 99.3 ms | 自建场景、定制着色器和渲染流程 |
| Babylon.js | 672.8 kB | 361.4 ms | 包含动画、输入、物理等系统的完整游戏 |
| Google model-viewer | 298.3 kB | 163.4 ms | 用自定义标签快速嵌入，以及 AR 展示 |
| Threepipe | 574.8 kB | 212.3 ms | 可视化配置、插件、后期处理 |
| Google Filament Web | 2,023.3 kB | 221.4 ms | 跨平台物理渲染和原生应用 |

在 Windows、RX 6900 XT、Edge 159、本地 HTTP、800 × 600、DPR 1 下测量。从导入模块开始，计时至示例加载完成并经过两个动画帧回调。代码体积包含各自依赖，Filament 含 WASM，表中不计公共模型。各自的光照、功能范围和就绪事件不同，计时区间存在重叠。这组数据只描述本次接入方式。

算上模型后，HQRender.js 和 Three.js 示例传输量分别约为 5.11 MB 和 5.25 MB。已有 Three.js 的页面还应比较新增代码成本。CAD Exploded View Studio 面向 STEP 自动拆解和几何验证，单独测试了前端交互和 PNG 导出，未运行后端求解。[完整测评、原始数据与六张截图](benchmarks/README.md) · [CAD 和 Filament 说明](docs/TOOLS.md)

- 在**重复物体测试**中，48 × 48 个共享几何的方块从 2,304 次提交降到 1 次，批量绘制折算的单帧中位耗时由 1.875 ms 降到 0.400 ms。镜头模型仍需 49 次提交，耗时从 0.292 ms 变为 0.300 ms。[性能测试方法](docs/PERFORMANCE.md)
- **SGL 几何压缩**将镜头的 5,047,176 字节几何数组压到含元数据的 265,180 字节，约 19 倍。位置和法线有损量化，索引和 UV 无损，贴图需另行管理。实际比例取决于模型。

## 输入、输出和适用范围

| 入口 | 能力 |
| --- | --- |
| [核心 API](docs/API.md) | 接入顶点数组、索引和材质，独立控制相机、姿态、灯光、背景和画质 |
| [模型加载](docs/IO.md) | URL、File、Blob、ArrayBuffer、Uint8Array 和已有场景，支持进度、取消和 Worker |
| [模型格式](docs/FORMATS.md) | [静态 GLB](docs/GLB.md)、自包含 glTF JSON、OBJ 和 [SGL](docs/API.md#geometry-compression) |
| [输出](docs/OUTPUT.md) | PNG、JPEG、WebP、独立 Canvas、RGBA 像素、带材质的静态 GLB、SGL |

当前仅使用第一套 UV，半透明玻璃为近似效果。内嵌动画显示静态姿态，暂不支持骨骼蒙皮。OBJ 保留材质名，跳过外部 MTL。拆解轨迹由应用提供。[WatchLab](https://watchlab.laoke.ai/) 是独立的前期实验，仓库不包含该站的品牌资产。

使用 Node.js 22 或更新版本，按[开发说明](README.md#develop)运行测试。作者为 [KevinKE93](https://github.com/KevinKE93) 和 OpenAI Codex（AI 协作者）。采用 [MIT 许可](LICENSE)。
