# HQRender.js

HQ 代表 High Quality。面向前端开发者的高画质 JavaScript 3D 渲染 SDK，适合电商商品展示、游戏道具和网页三维视觉。基于 WebGL 2，零运行时依赖，提供 TypeScript 类型声明。

[下载 SDK](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.3/kevinke93-hqrender-js-0.1.0-alpha.3.tgz) · [下载离线实验室](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.3/hqrender.html) · [WatchLab 在线案例](https://watchlab.laoke.ai/) · [英文文档](README.md) · [路线图](ROADMAP.md)

![镜头的渲染调试界面](docs/lab.png)

## 快速接入

当前版本为 **0.1.0-alpha.3**。通过 GitHub Releases 分发，尚未发布到 npm 注册表。

```sh
npm install https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.3/kevinke93-hqrender-js-0.1.0-alpha.3.tgz
```

给画布指定 CSS 宽高，例如 `width:100%; height:420px`。以下 `file` 是文件选择器返回的 File，也可以换成 `'/models/product.glb'`。

```js
import { createViewer } from '@kevinke93/hqrender-js/viewer';

const view = createViewer(canvas, { samples: 4 });
const model = await view.load(file);
view.setLighting({ rotation: 28, exposure: 1.1 });
view.setMaterial(model.scene.parts[0].material, { roughness: 0.24 });
const png = await view.capture({ width: 1600, background: 'transparent' });
// 页面组件卸载时调用 view.dispose()
```

不使用打包工具时，下载 [hqrender.js](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.3/hqrender.js)，在 HTTP(S) 页面里用 `import { createViewer } from './hqrender.js'`。如需后台解码，将 [decode.worker.js](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.3/decode.worker.js) 放在同一目录，并设置 `worker: true`。[完整 HTML 示例和 React 组件](docs/VIEWER.md)展示了文件选择、导出和卸载。

## 开发者可以控制什么

| 需求 | 接口 | 用法 |
| --- | --- | --- |
| 商品展示 | [createViewer](docs/VIEWER.md) | 默认拖动旋转、缩放、自动取景和按需重绘。`controls: false` 可关闭内置交互。 |
| 游戏或自定义界面 | [createStudio](docs/API.md) | 直接传入顶点数组和索引，由应用控制相机、姿态、帧循环和像素预算。 |
| 输入 | [loadModel](docs/IO.md) | URL、File、Blob、ArrayBuffer、Uint8Array 或已有场景。支持按字节报告进度、取消加载、Worker 解码和先显示小模型。 |
| 材质和灯光 | [setMaterial、setLighting](docs/MATERIALS.md) | 12 种表面效果，支持基础色、法线、金属度与粗糙度、环境遮蔽、自发光贴图。曝光、主光、补光、轮廓光、反射和背景可独立调节。 |
| 图片与像素 | [capture、pixels](docs/OUTPUT.md) | PNG、JPEG、WebP、独立 Canvas 和 RGBA 数据。导出可单独指定相机、尺寸、采样、背景和编码质量。 |
| 导出 3D | [encodeGLB](docs/OUTPUT.md#export-the-edited-model) | 将当前姿态、材质和内嵌贴图写成静态 GLB，支持单位换算和隐藏零件选项。 |
| 几何压缩 | [encodeScene、decodeScene](docs/API.md#geometry-compression) | SGL 对位置和法线做有损量化，保留索引、UV 和材质参数，贴图需另行管理。 |

### 同一件商品导出多个角度

```js
const shots = [];
for (const yaw of [0, 45, 90]) {
  shots.push(await view.capture({
    width: 1600, height: 1600, camera: { yaw, pitch: 12 },
    background: 'transparent', samples: 4
  }));
}
```

`shots` 中是三个 PNG Blob。SDK 会在异步编码前恢复原来的画布、相机和画质。模型替换成功后会释放旧贴图，导出期间请保持源模型可用。若用户快速切换商品，新的 `load` 会取消上一次加载，失败时保留最近成功显示的模型。

## 先看效果

用支持 WebGL 2 的浏览器打开 [hqrender.html](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.3/hqrender.html)，点击「打开模型」即可在本机预览文件，全程离线。也可以用内置镜头、二十面骰和金属丝带调试材质、曝光、灯光角度和拆解进度。展开「查看当前 SDK 参数」可直接查看对应代码。右上角可导出 4K 图片、方形 PNG、GLB 或 SGL。

[WatchLab](https://watchlab.laoke.ai/) 是开发 HQRender.js 前的独立实验。仓库不包含该站点的品牌资产，内置的三个程序化样例直接使用当前 SDK。

[下载三种应用演示](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.3/integrations.html) · [查看接入源码](examples/hosts/hosts.js)

商品换色只重绘一次，游戏道具由应用的帧循环驱动，网站视觉用滚动进度控制透明画布。各画布离开可视区域后暂停绘制。

![电商、游戏和网页转场](docs/integrations.png)

## 适用范围和性能

- [GLB](docs/GLB.md) 和 [glTF JSON](docs/FORMATS.md) 支持自包含静态网格。使用第一套 UV，半透明材质用玻璃效果近似。内嵌动画只显示静态姿态，暂不支持骨骼蒙皮。OBJ 保留材质名称，跳过外部 MTL 文件。
- 核心模块压缩后约 9 kB，包含加载、控制和渲染的 Viewer 入口约 23 kB。Worker 单独加载。15.3 万三角面的示例镜头从 5,047,176 字节几何数据压缩到约 265 kB。压缩比随模型而变，不计贴图、声音和动画代码。
- 目前已在 Windows 上对 Edge、Playwright Firefox 和 WebKit 做自动化验证。原生 Safari、移动设备和集成显卡仍需实机测试。详见[测试条件](docs/PERFORMANCE.md)。

## 复现

使用 Node.js 22 或更新版本，依次运行 `npm ci`、`npm test`、`npm run check:types` 和 `npm run build:demo`。运行 `npm run test:browser` 需要 Edge 或 Playwright Chromium。`npm run test:package` 会生成浏览器模块并在独立项目中检查安装包、类型声明和入门示例。安装 Playwright Firefox 和 WebKit 后执行 `npm run test:engines`。用 `npm run measure` 复核体积和几何压缩。

作者为 [KevinKE93](https://github.com/KevinKE93) 和 OpenAI Codex（AI 协作者）。项目采用 [MIT 许可](LICENSE)。
