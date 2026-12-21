# HQRender.js

面向前端开发者的 WebGL 2 渲染 SDK。适合电商商品展示、游戏道具和网页三维视觉。应用负责界面、输入和帧循环，SDK 负责绘制。

[下载离线实验室](https://github.com/KevinKE93/hqrender-js/releases/download/v0.1.0-alpha.2/hqrender.html) · [WatchLab 在线案例](https://watchlab.laoke.ai/) · [英文文档](README.md) · [API](docs/API.md) · [路线图](ROADMAP.md)

![镜头的渲染调试界面](docs/lab.png)

## 先看效果

下载 `demo/hqrender.html`，在支持 WebGL 2 的浏览器中打开。切换镜头、二十面骰和金属丝带，可以调整材质、粗糙度、曝光、灯光角度、拆解进度和背景。展开「查看当前 SDK 参数」就能看到对应代码。右上角可导出 4K PNG。

[WatchLab](https://watchlab.laoke.ai/) 是开发 HQRender.js 前的独立实验。仓库不包含该站点的品牌资产。仓库中的三个程序化样例直接使用当前 SDK。

## 接入应用

当前通过 GitHub 分发。可以直接导入仓库中的 ES 模块，或从相邻目录执行 `npm install ../hqrender-js` 后从 `@kevinke93/hqrender-js` 导入。以下代码假设画布已有 CSS 尺寸。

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

主模块没有运行时依赖，提供 TypeScript 类型声明。几何压缩通过 `src/codec.js` 单独引入。位置和法线采用有损量化，UV 和索引无损。贴图需另行加载。当前支持按接口传入三角网格，尚未内置通用 GLB 导入、骨骼动画、光线追踪或物理仿真。

## 复现

用 Node.js 22 或更新版本执行 `npm ci`、`npm test`、`npm run check:types` 和 `npm run build:demo`。运行 `npm run test:browser` 需要 Edge 或 Playwright Chromium。用 `npm run measure` 复核渲染包体积和几何压缩。详见[测试条件](docs/PERFORMANCE.md)。

作者为 [KevinKE93](https://github.com/KevinKE93) 和 OpenAI Codex（AI 协作者）。项目采用 [MIT 许可](LICENSE)。
