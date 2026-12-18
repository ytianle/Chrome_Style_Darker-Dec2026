# Style Darker — Smart Adaptive Dark Mode (Chrome Extension)

一个基于 **Manifest V3** 的智能暗黑模式 Chrome 扩展程序：
- **优先启用网站原生暗黑模式**：自动识别支持 `prefers-color-scheme: dark`、`light-dark()`、`color-scheme` 或内置暗色主题钩子（如 `[data-theme="dark"]`、`[data-bs-theme="dark"]`、`html.dark` 等）的网站，即使你的系统处于浅色模式，也能直接激活网站原生的暗黑外观；对本身已是暗色设计的网站则保持原貌、不做二次变色。
- **无原生暗黑时自动优化生成**：对于仅提供浅色页面的网站，自动解析页面样式表（含跨域样式表与 CSS 变量）、内联样式与对比度，智能生成高可读性、护眼且保留图片/视频原色的暗黑模式。

---

## 核心特性 / Features

1. **双阶段智能检测与切换 (`Smart Auto`)**
   - **Stage 1 — 原生暗黑检测与激活**：
     - 在 `MAIN` 世界 `document_start` 时机拦截并适配 `window.matchMedia('(prefers-color-scheme: dark)')`，让通过 JS 检测主题的框架（Next.js、Tailwind、React 等）在页面渲染前即进入暗色状态。
     - 自动提取并展开 `@media (prefers-color-scheme: dark)` 与 `@import ... (prefers-color-scheme: dark)` 规则，注入 `:root { color-scheme: dark }` 与 `<meta name="color-scheme" content="dark">`，使 `light-dark()` 函数、原生滚动条和表单控件切换为暗色。
     - 若页面样式表中明确定义了标准原生暗黑选择器（如 `html.dark`、`[data-theme="dark"]`、`[data-bs-theme="dark"]`、`[data-color-mode="dark"]` 等），扩展会安全试探并验证页面亮度；确认暗化后直接采用网站原生暗黑样式。
     - 通过采样页面根元素、主体容器与视口网格点的有效背景亮度（`measurePageLuminance`），避免对本就暗色的网站重复叠加样式。
   - **Stage 2 — 自动优化暗黑引擎 (`Auto-Optimizer`)**：
     - **Adaptive CSS 引擎（默认）**：遍历可访问样式表、Constructable Stylesheets（`adoptedStyleSheets`）以及经后台 Service Worker 跨域拉取的外部 CSS，识别 `--*` CSS 自定义属性角色（背景 / 前景 / 边框 / 阴影 / SVG）与各色值格式（Hex、`rgb/rgba`、`hsl/hsla`、`oklch/oklab`、CSS 命名色），按语义映射至暗色系并保留卡片层级感与彩色强调按钮/徽章。
     - **Smart Filter 引擎（备选）**：使用平衡反相滤镜并对 `img`、`video`、`picture`、`canvas`、`iframe` 与非渐变背景图反向校正，适合 Canvas/图表密集型老旧站点。
     - **防白屏闪烁（Preflight）与动态对比度修复（Contrast Guard）**：在页面首屏加载阶段防止刺眼白屏，通过 `MutationObserver` 监听 SPA 动态路由、Shadow DOM 与内联样式变化，并在必要时自动修正低对比度文本（依据 WCAG 对比度算法）。

2. **四档站点运行模式 & 实时调色面板**
   - `Smart Auto`（智能自动）：优先启用原生暗黑，否则自动优化生成暗黑模式（默认）。
   - `Native Only`（仅原生）：仅激活站点自带原生暗黑模式，不对无暗黑模式的网站做人工重绘。
   - `Optimize`（强制优化）：跳过原生主题，使用你的自定义暗色预设与调色参数（适合修复只暗了一半的站点）。
   - `Off`（关闭）：保持网站原始浅色样式。
   - 提供 4 种预设主题（**Obsidian 黑曜石**、**Midnight 午夜蓝**、**Charcoal 暖炭护眼**、**OLED 纯粹黑**）及亮度、对比度、护眼暖色、图片亮度滑块，支持**当前网站独立规则**或**全局默认**，并提供右键菜单快捷开关。

3. **零构建步骤、可直接加载**
   - 纯原生 JavaScript + Manifest V3，无需打包编译即可直接作为未打包扩展加载到 Chrome。

---

## 目录结构 / Project Structure

```text
Chrome_Style_Darker-Dec2026/
├── manifest.json                   # Chrome Extension Manifest V3 配置
├── package.json                    # 测试脚本配置（零运行时依赖）
├── icons/                          # 扩展图标 (16 / 32 / 48 / 128 px)
├── src/
│   ├── shared/
│   │   ├── constants.js            # 模式、预设主题、原生暗黑钩子及消息常量
│   │   └── color-engine.js         # 色值解析 (Hex/RGB/HSL/OKLCH/OKLAB)、亮度/对比度计算与语义暗化
│   ├── background/
│   │   └── service-worker.js       # 配置同步、MAIN 世界脚本动态注册、跨域 CSS 拉取与 LRU 缓存、徽章/右键菜单
│   ├── content/
│   │   ├── early-inject.js         # MAIN 世界 document_start 注入：matchMedia 模拟与动态事件同步
│   │   ├── native-detector.js      # 原生暗黑媒体查询提取、原生钩子匹配与视口亮度分析
│   │   ├── css-transformer.js      # 自适应 CSS 规则重绘、CSS 变量推断、内联样式管理与 Contrast Guard
│   │   └── main.js                 # ISOLATED 世界主控器：生命周期调度、Shadow DOM 支持与变化监听
│   └── popup/
│       ├── popup.html              # 扩展弹窗界面
│       ├── popup.css               # 弹窗样式
│       └── popup.js                # 状态展示、模式切换、预设与站点规则管理（自动适配中/英文）
└── tests/
    ├── color-engine.test.js        # 色彩解析与语义转换单元测试
    ├── native-detector.test.js     # 媒体查询重写、钩子匹配与亮度评估单元测试
    └── css-transformer.test.js     # CSS 变量角色推断与样式转换单元测试
```

---

## 安装与使用 / Installation

1. 克隆或下载本项目到本地：
   ```bash
   git clone <repo-url>
   cd Chrome_Style_Darker-Dec2026
   ```
2. 打开 Chrome 浏览器，在地址栏输入 `chrome://extensions/` 并回车。
3. 开启右上角的 **开发者模式（Developer mode）**。
4. 点击 **加载已解压的扩展程序（Load unpacked）**，选择本项目根目录 `Chrome_Style_Darker-Dec2026`。
5. 将 **Style Darker** 固定到工具栏即可使用：
   - 图标角标显示 **`NAT`** 表示当前网站正在使用**原生暗黑模式**。
   - 图标角标显示 **`OPT`** 表示当前网站已由**自动优化引擎**生成暗黑模式。
   - 点击扩展图标可切换当前站点模式、调整预设主题或亮度/暖色等参数；也可在网页空白处右键选择 **Style Darker: Toggle Dark Mode on This Site** 快速开关。

> **注**：`chrome://`、`chrome-extension://` 及 Chrome Web Store 等浏览器受保护页面受浏览器安全策略限制，无法注入样式。

---

## 运行测试 / Running Tests

本仓库使用 Node.js 内置测试运行器（`node --test`，无需额外安装 npm 包）：

```bash
npm test
```

测试覆盖核心色彩解析（含 `oklch` / `oklab` / `hsl` / `hex`）、WCAG 对比度修复、媒体查询重写与原生暗黑钩子匹配、CSS 变量推断与样式规则重绘逻辑。
