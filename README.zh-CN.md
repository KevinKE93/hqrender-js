# HQRender.js

HQ 代表 High Quality。面向前端开发者的高画质 JavaScript 3D 渲染 SDK，基于 WebGL 2。适合电商商品展示、游戏道具和网页三维视觉。应用负责界面、输入和帧循环，SDK 负责绘制。

[下载 SDK](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.2/kevinke93-hqrender-js-0.1.0-alpha.2.tgz) · [下载离线实验室](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.2/hqrender.html) · [WatchLab 在线案例](https://watchlab.laoke.ai/) · [英文文档](README.md) · [API](docs/API.md) · [路线图](ROADMAP.md)

![镜头的渲染调试界面](docs/lab.png)

## 先看效果

下载 [hqrender.html](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.2/hqrender.html)，用支持 WebGL 2 的浏览器打开。点击「打开 GLB」即可加载本机的静态模型，全程离线。切换镜头、二十面骰和金属丝带，可以调整材质、粗糙度、曝光、灯光角度、拆解进度和背景。展开「查看当前 SDK 参数」就能看到对应代码。右上角可导出 4K PNG。

[WatchLab](https://watchlab.laoke.ai/) 是开发 HQRender.js 前的独立实验。仓库不包含该站点的品牌资产。仓库中的三个程序化样例直接使用当前 SDK。

## 三种应用接入方式

[下载独立演示](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.2/integrations.html) · [查看接入源码](examples/hosts/hosts.js)

商品换色只重绘一次，游戏道具由应用的帧循环驱动，网站视觉用滚动进度控制透明画布。每个画布离开可视区域后会暂停绘制。

![电商、游戏和网页转场](docs/integrations.png)

## 接入应用

当前预发布版通过 GitHub 分发，尚未发布到 npm 注册表。使用打包工具的项目可直接安装以下版本。

```sh
npm install https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.2/kevinke93-hqrender-js-0.1.0-alpha.2.tgz
```

```js
import { createStudio } from '@kevinke93/hqrender-js';
import { decodeGLB } from '@kevinke93/hqrender-js/glb';

const asset = await decodeGLB(await file.arrayBuffer());
const view = createStudio(canvas, { camera: asset.camera });
view.setScene(asset.scene);
view.render();
// 卸载时依次调用 view.dispose() 和 asset.dispose()。
```

其中 `file` 是选择的 GLB 文件，`canvas` 是设好 CSS 尺寸的画布。参阅 [GLB 适配范围](docs/GLB.md)。也可以在仓库根目录用本地 HTTP 开发服务器运行以下源码示例。

```js
import { createStudio } from './src/index.js';
import { createLens } from './examples/lens.js';

const lens = createLens();
const view = createStudio(document.querySelector('canvas'), {
  camera: lens.camera(0),
  lighting: { background: 'transparent' }
});
view.setScene(lens.scene);
view.setMaterial('barrel', { color: [0.64, 0.27, 0.115], roughness: 0.2 });
view.setLighting({ rotation: 36, key: 1.1, reflection: 0.9 });
view.render();
```

- 商品页在切换颜色和视角后调用 `render()`。需要响应尺寸变化时先调用 `resize()`。
- 游戏在已有更新循环里调用 `setTransform()` 和 `render()`，不用创建第二个帧循环。
- 网站可以用透明背景叠加 DOM 内容，将滚动进度映射为相机或零件姿态。
- 卸载时调用 `dispose()`，并移除宿主应用自己的事件和定时器。

主模块没有运行时依赖，提供 TypeScript 类型声明。几何压缩通过 `src/codec.js` 单独引入。位置和法线采用有损量化，UV 和索引无损。贴图需另行加载。GLB 加载模块单独引入，支持静态三角网格、节点变换和内嵌 PNG/JPEG 基础色贴图。动画仅显示静态姿态，半透明材质使用玻璃近似。尚未支持骨骼蒙皮、光线追踪或物理仿真。

## 复现

用 Node.js 22 或更新版本执行 `npm ci`、`npm test`、`npm run check:types` 和 `npm run build:demo`。运行 `npm run test:browser` 需要 Edge 或 Playwright Chromium。另安装 Playwright Firefox 和 WebKit 后可运行 `npm run test:engines`。用 `npm run measure` 复核渲染包体积和几何压缩。详见[测试条件](docs/PERFORMANCE.md)。

作者为 [KevinKE93](https://github.com/KevinKE93) 和 OpenAI Codex（AI 协作者）。项目采用 [MIT 许可](LICENSE)。
