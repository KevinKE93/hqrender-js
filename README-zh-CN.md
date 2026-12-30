# HQRender.js

**22 kB 零依赖 WebGL 2 渲染器 & 浏览器本地 3D 摄影棚。** 打开网页拖入本地 `GLB / glTF / OBJ / SGL`，调节物理材质与 HDR 布光，直接导出 **4K 透明底商品图**——全部渲染留在本地浏览器，文件不上传服务器；也可以按需引入核心模块接入 React、Vue 或自己的游戏循环。

**[立即打开在线工作台（支持拖入本地模型 · 自动演示）](https://kevinke93.github.io/hqrender-js/)** · [主域名 hqrender.laoke.ai](https://hqrender.laoke.ai/) · [35mm 镜头折射](https://kevinke93.github.io/hqrender-js/#lens) · [WatchLab 5078R 案例](https://watchlab.laoke.ai/) · [开发者博客 Laoke.ai](https://laoke.ai/) · [English](README.md)

## 1.1.0 实时渲染效果

以下均为 **HQRender.js 1.1.0** 在浏览器 WebGL 2（4× MSAA）下的真实渲染录制，点击画面可直接进入对应在线交互场景。

<table>
  <tr>
    <td width="50%" align="center">
      <a href="https://kevinke93.github.io/hqrender-js/#lens">
        <img src="benchmarks/screenshots/lens-demo.webp" alt="HQRender.js 1.1.0 35mm 镜头双界面物理折射与拆解实时渲染" width="100%" />
      </a>
      <br />
      <strong>35mm ƒ/1.8 镜头 · 双界面折射与拆解</strong><br />
      <a href="https://kevinke93.github.io/hqrender-js/#lens">在线试拆与调色散</a> · <a href="https://kevinke93.github.io/hqrender-js/assets/lens-showcase.mp4">60fps 高清视频</a>
    </td>
    <td width="50%" align="center">
      <a href="https://watchlab.laoke.ai/">
        <img src="benchmarks/screenshots/watch-demo.webp" alt="WatchLab 百达翡丽 5078R 三问腕表 HQRender.js 1.1.0 99 万三角面实时渲染与拆解" width="100%" />
      </a>
      <br />
      <strong>百达翡丽 5078R · 99 万面机芯实渲</strong><br />
      <a href="https://watchlab.laoke.ai/">在线拆解与听三问</a> · <a href="https://kevinke93.github.io/hqrender-js/assets/watch-showcase.mp4">60fps 高清视频</a>
    </td>
  </tr>
</table>

[![同一台音箱的金色、拉丝钢、陶瓷、皮革、玻璃和哑光塑料外壳](benchmarks/screenshots/finishes.png)](https://kevinke93.github.io/hqrender-js/)

同一机位与 HDR 光照，切换[六种物理材质预设](docs/MATERIALS.md#start-with-a-preset)。在[在线工作台](https://kevinke93.github.io/hqrender-js/)点 **自动演示** 可一键环绕轮播全部材质（选玻璃可透视内部电路板与铜线圈）；直接把电脑里的 `.glb / .obj / .hdr` 拖进画布，就能立刻打光并导出 4K 透明 PNG。

## 核心特点

- **极轻、零运行时依赖**：核心 **22.1 kB** gzip，1.1.0 自适应查看器 **36.4 kB** gzip（同场景 Three.js 查看器 164.2 kB），内置触控旋转、双指缩放与分辨率适配。
- **1.1.0 物理画质与光学**：按需传入 `{ shading: 'cook-torrance', ibl: 'ggx' }` 开启 [Cook–Torrance 直接高光、GGX 环境光预过滤](docs/PBR.md)、车漆清漆（Clearcoat）、Filmic 色调映射、局部动态投影、湿路倒影与前镜片双界面折射色散；默认保留经典模式 100% 向后兼容。
- **纯本地出图 + AI 编程友好**：所有模型解码与 4K 透明 PNG / 1:1 商品图 / GLB / SGL 导出都在本机浏览器完成；包内与官网提供 [llms.txt](https://kevinke93.github.io/hqrender-js/llms.txt)，一句话即可让 AI 编程助手完成接入。

## AI 一键安装与接入

在 Claude Code、Codex 或 Cursor 中打开项目，复制下面提示词即可完成接入。已有查看器的项目，附带 [SDK 速查表](https://kevinke93.github.io/hqrender-js/llms.txt) 说明需要调整的参数即可。

```text
用当前项目的包管理器安装 hqrender-js@1。
读取 node_modules/hqrender-js/llms.txt 或 https://hqrender.laoke.ai/llms.txt
用 viewerProfile('auto') 接入自适应 3D 查看器，加一个导出透明 PNG 的按钮。
优先加载项目里的静态 GLB，没有就加本地文件选择器和拖放入口。
展示加载错误，组件卸载时释放查看器。运行构建，检查模型可见、
拖拽旋转、缩放和 PNG 导出。列出改动文件和没能验证的项目。
```

## 三行代码接入 & 1.1.0 物理材质出图

```sh
npm install hqrender-js
```

```html
<canvas id="product" style="width:100%;height:420px"></canvas>
```

```js
import { createViewer, viewerProfile } from 'hqrender-js/viewer';
import { materialPreset } from 'hqrender-js';

// 开启 1.1.0 Cook–Torrance + GGX 物理光照（省略两项则保持经典模式）
const view = createViewer(document.querySelector('#product'), {
  ...viewerProfile('auto'),
  shading: 'cook-torrance',
  ibl: 'ggx'
});
const model = await view.load('/models/product.glb');

// 切换材质预设、清漆与布光，并导出 4K 透明底商品图
const id = model.scene.parts[0].material;
view.setMaterial(id, materialPreset('brushedSteel', { roughness: 0.28, reflection: 0.8, clearcoat: 0.5 }));
view.setLighting({ ambient: 0.9, diffuse: 1.1, specular: 0.7, reflection: 1.2, toneMapping: 'filmic' });
const png = await view.capture({ width: 2400, height: 2400, background: 'transparent' });
```

支持 `auto`、`compact`、`balanced`、`high` 四档[设备预算](docs/VIEWER.md#choose-a-device-budget)与[纯 HTML 无构建接入](docs/VIEWER.md)，组件卸载时调用 `view.dispose()`。只换纯色背景时调用 `view.setLighting({ background: [1, 1, 1] })`，渲染器直接复用上一帧前景。清漆、局部阴影、湿路倒影与镜片折射参数见 [1.1.0 物理光照文档](docs/PBR.md)。

## HQRender.js 1.1.0 vs Three.js r188 实测

以下均在 **Radeon RX 6900 XT、Edge 159、4× MSAA** 下同场景实测取中位数，数值越低越好；全部复现脚本与原始样本在 `benchmarks/` 开源。

| 实测项目 | HQRender.js 1.1.0 | Three.js r188 | 说明 |
| --- | ---: | ---: | --- |
| [渲染核心 / 交互查看器体积（gzip）](benchmarks/PBR.md) | **22.1 / 36.4 kB** | 164.2 kB | 体积小 **78%**，零运行时依赖 |
| [模型启动耗时（含 5.08 MB GLB）](benchmarks/README.md) | **72.1 ms** | 94.3 ms | 18 次运行中位数，区间有重叠 |
| [混合材质几何体 PBR（GPU 帧时间）](benchmarks/PBR.md) | **0.328 ms** | 0.350 ms | 44,580 面 + 2048² 静态阴影 |
| [35mm 镜头折射 / 透射（GPU 帧时间）](benchmarks/PBR.md) | **0.422 ms** | 0.587 ms | 双界面折射 vs Three.js 透射通道 |
| [更换纯色背景（GPU 帧时间）](benchmarks/FRAMES.md#gpu-time) | **0.021 ms** | 0.104 ms | HQRender 复用前景，Three.js 重绘 |
| [镜头旋转主线程提交](benchmarks/FRAMES.md) | **16.7 µs** | 54.2 µs | 主线程提交耗时低 **69%** |
| [镜头旋转完整同步帧（含 GPU 与回读）](benchmarks/FRAMES.md) | 0.229 ms | **0.171 ms** | Three.js 完整旋转帧更快 |
| [33 辆移动赛车（物理直射光 GPU）](benchmarks/PBR.md) | 0.791 ms | **0.510 ms** | Three.js 使用手动 `InstancedMesh` |

> **测量口径与透明说明**：① 启动、换背景与经典旋转数据沿用 1.0 基准路径（1.1.0 经典模式经 [112 帧 / 1.344 亿像素回归](benchmarks/fidelity.json)验证零像素差异）；② 两款引擎的 PBR 滤波、阴影与透射实现方式不同，33 辆车独立网格输入时 HQRender 自动实例化（首帧绘制 1,489 → **95** 次）快于 Three.js 独立网格（0.797 vs 1.428 ms），而 Three.js 手动实例化场景依然最快；③ 1.1.0 的 GGX 环境光预过滤平均相对误差为 **2.24%**，CPU 预处理中位数 **49.0 ms**。详见 [1.1.0 物理光照报告](benchmarks/PBR.md) · [帧耗时报告](benchmarks/FRAMES.md) · [玻璃球 60 万面测试](benchmarks/SPHERES.md) · [夜间赛道](benchmarks/GAME.md)。

[![HQRender.js 与 Three.js 同机位对照，两种 HDR 光照下的玻璃天球仪，以及 33 辆赛车的城市赛道](benchmarks/screenshots/scenes.png)](benchmarks/FRAMES.md)

## 六款 WebGL 查看器同场对比

与 [Three.js、Babylon.js、Google model-viewer、Threepipe 和 Filament Web 同场测试](benchmarks/README.md)时，HQRender.js 拥有最小的查看器体积与最低的启动中位数。

[![HQRender.js、Three.js、Babylon.js、Google model-viewer、Threepipe 与 Filament Web 镜头实测](benchmarks/screenshots/viewers.png)](benchmarks/README.md)

[同机位与 RoomEnvironment 对比](benchmarks/QUALITY.md) · [水瓶纹理](benchmarks/FRAMES.md#water-bottle) · [金属粗糙度球阵](benchmarks/FRAMES.md#metal-rough-spheres) · [SGL 19× 几何压缩](benchmarks/QUALITY.md#how-much-changes-after-geometry-compression)

## 兼容范围与文档

MIT 协议 · 零运行时依赖 · 支持自包含静态 GLB/glTF、OBJ、SGL 和顶点数组（暂不支持骨骼动画）。

- **开发者文档**：[1.1.0 物理光照与光学](docs/PBR.md) · [查看器与 React](docs/VIEWER.md) · [材质预设](docs/MATERIALS.md) · [输入与限制](docs/IO.md) · [导出 PNG/GLB/SGL](docs/OUTPUT.md) · [自有游戏循环](docs/RECIPES.md) · [兼容性](docs/COMPATIBILITY.md) · [双端部署](docs/DEPLOY.md) · [路线图](ROADMAP.md)

## 在线演示、展示案例与开发者

| 类别 | 入口 |
| --- | --- |
| **在线工作台** | [GitHub Pages（即时可用）](https://kevinke93.github.io/hqrender-js/) · [hqrender.laoke.ai（主域名）](https://hqrender.laoke.ai/) · [场景集成演示](https://kevinke93.github.io/hqrender-js/integrations.html) · [离线工作台](https://kevinke93.github.io/hqrender-js/studio.html) · [llms.txt](https://kevinke93.github.io/hqrender-js/llms.txt) |
| **开源仓库与包** | [GitHub](https://github.com/KevinKE93/hqrender-js) · [npm (`hqrender-js`)](https://www.npmjs.com/package/hqrender-js) · [v1.1.0 Release](https://github.com/KevinKE93/hqrender-js/releases/tag/v1.1.0) |
| **实战展示案例** | [WatchLab · 百达翡丽 5078R 三问腕表](https://watchlab.laoke.ai/) · [肾上腺素·狂飙](https://laoke.ai/projects/overdrive/) |
| **开发者博客与致谢** | [Laoke.ai（唠嗑 AI）](https://laoke.ai/) · [项目作品集](https://laoke.ai/projects/) · [X `@keji_laoke_ai`](https://x.com/keji_laoke_ai) · 协作者 [7heaven](https://github.com/7heaven) & AI 协作者 |
