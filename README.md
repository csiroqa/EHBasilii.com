# EHBasilii Orchestration

个人博客，基于 [Hugo](https://gohugo.io/) 静态站点生成器与 [FixIt](https://github.com/hugo-fixit/FixIt) 主题构建。

## 技术栈

| 层级 | 技术 |
|---|---|
| 站点引擎 | Hugo (Go templates, SCSS pipeline) |
| 主题 | FixIt（深度定制） |
| 字体 | 全栈自托管 WOFF2，含 Gentium Book Plus（正文）、Iosevka Fixed Slab（等宽）、Source Serif 4（CJK 降级）、Source Han Serif/Sans SC（CJK 正文与标题）|
| 字型优化 | [subsets.py](scripts/subsets.py) 分别从 SC 和 JP 字面提取中文与日文字形，宋体通过 `unicode-range` 分块加载。中文简繁选字遵循原稿。 |
| 站徽图标 | 几何印单一母版 → favicon.svg / .ico / PNG / Safari 剪影全套（[build_mark.py](scripts/mark/build_mark.py)）：按目标尺寸光学配重，16 px 降为「外圆＋九宫栏」简形 |
| 样式 | SCSS 覆写主题默认变量，CSS `light-dark()` 实现双色板 |
| 图表 | Mermaid (ESM, CDN 加载)，`look: handDrawn` 手绘风格，多层 SVG（亮色/暗色/中性）+ Panzoom 缩放平移 + 主题切换同步 |
| 连字 | Hyphenopoly.js，对英文、法文、拉丁文、古希腊文启用 |
| 排版 | 旧风格数字 (`oldstyle-nums`)、常见连字 (`common-ligatures`)、悬挂标点（CJK）、`text-wrap: pretty`、`widows/orphans` 控制 |
| 语法高亮 | 自定义书卷调色板（赭石关键字、竹青字符串、霁蓝数字、花青标识符、藤黄类型） |
| 国际化 | 6 种语言：中文、English、français、Latīnum、Ἑλλάς、日本語 |
| 部署 | GitHub → Cloudflare Pages（Rocket Loader 注入，生产环境自动压缩）|
| 构建 | `public/` 和 `resources/` 由 `.gitignore` 忽略，托管端构建 |

## 本地构建

本次验证使用 Hugo Extended 0.167.0、Dart Sass 1.102.0 和 Python 3.12。先初始化 FixIt 子模块，再安装字体工具。

```sh
git submodule update --init --recursive
python -m pip install -r scripts/requirements-fonts.txt
python scripts/build.py
```

构建前会校验已提交的字体，无需安装原始 TTC。更新文章后若提示子集过期，运行 `python scripts/subsets.py --fonts <字体目录>`，再重新构建。字体目录默认取 `SOURCE_HAN_DIR` 或 `C:/Windows/Fonts`，需提供 SourceHanSerif 与 SourceHanSans 的 Regular、Bold 四个 TTC。将 `data/fonts.json` 与生成的 WOFF2 一同提交。直接调用 Hugo 会跳过此检查。

在每个新克隆中运行一次 `git config --local core.hooksPath .githooks` 启用提交钩子。使用 Python 3.11 或更高版本。在类 Unix 系统上如有需要，先运行 `chmod +x .githooks/pre-commit`。钩子只读取暂存的文章、翻译与配置，自动暂存变化的思源字体及清单。若修改了生成器，需一同暂存。缺少所需原始字体或生成文件有冲突时会中止提交。西文字体仍由 `--western` 和 `--gentium` 单独维护。

图表使用 FixIt 自带的 `js/lib/mermaid.ts`，版本及外观由 `hugo.toml` 和 `assets/scss/_diagrams.scss` 控制。英、法、拉丁及古希腊文文章按语言检测浏览器断词能力，必要时加载本地 Hyphenopoly 字典。

### 性能检查

`python scripts/build.py` 统计各语言首页直接引用的本地 JS、CSS 和中日文首组宋体的文件大小，超出预算时提示。搜索库首次打开搜索时加载。单篇独有的汉字达到 100 个时，生成该文章专用的补充字库。

新增图标或更新 FixIt 后，先用 Hugo 构建，再运行 `python scripts/icons.py public` 和 `python scripts/build.py`。将生成的 `assets/lib/fontawesome-free/all.min.css` 和 `static/fonts/icons/` 一起提交。Font Awesome Free 的授权信息保留在 CSS 文件头。

## 设计理念：书香（Bookish）

本站的视觉设计根植于**中国传统书卷美学**与**西方经典版面设计**，不依附主流设计系统（Material、Bootstrap 等），目标是模拟在纸上阅读的体验。

### 色彩 — 四时之色

- **明色幅**以宣纸（`#faf8f1`）为底、松烟墨（`#292a26`）为字，页眉印章和章题菱形使用朱砂（`#983f32`）。
- **暗色幅**以砚石（`#1c1e1d`）为底、烛纸（`#e6e1d5`）为字，印章改用暖陶色（`#dc997c`）。

### 字体系统

正文使用 Gentium Book Plus，一款专为长篇阅读设计的文艺复兴风格衬线字体。代码使用 Iosevka Fixed Slab，窄体等宽且带有 slab serif。CJK 内容回退至 Source Han Serif/Sans。英文与 CJK 正文基线与灰度经过反复调试以取得视觉协调。

### 站徽 — 几何印

站点标识是一幅圆规直尺式的几何构造：外圆之内，九宫格上叠四方胜、五小胜与内层编织。母版 [favicon-master.svg](scripts/mark/favicon-master.svg) 画在 A4 版面上，图形仅占中央 64.13 mm 见方，所有发布图标由 [build_mark.py](scripts/mark/build_mark.py) 从这一处裁切生成。

同一幅线稿在不同尺寸下不可通吃：原稿线宽（约占图形 0.41 %）缩到 16 px 只剩 0.07 px，会糊成灰雾。因此按目标尺寸光学配重——180 px 保留全部细节，32/48 px 去内层编织，16 px 只留外圆与九宫栏；描边粗细以「目标设备像素」而非固定毫米数给定。

底色上，**标签页图标一律透明**：不透明的宣纸底在暗色标签栏上会变成一张刺眼的白贴纸，这正是透明的原因。只有「自有表面」或「没有底色可借」的地方才保留实底：`apple-touch-icon` 用宣纸底（iOS 会把透明合成到黑），`favicon.ico` 的 48/256 帧用**拓本**（砚石底宣纸线）供 Windows 任务栏与固定标签使用。

墨色随配色方案切换，且**以站点主题为准**（不是只看操作系统）：`favicon.svg`／`favicon-32x32.png`／`favicon-16x16.png`／`favicon.ico` 各成对产出，页内脚本按 `data-theme-mode` 与 `fixit:switch-theme` 事件把每个 `<link rel="icon">` 归拢到对应的一份。之所以要这一层：Chromium 实测**直接取 `favicon.ico`**，`<link media>` 与文档内 `prefers-color-scheme` 都可能不生效（WebKit 侧另见 [bug 309949](https://wiki.webkit.org/show_bug.cgi?id=309949)），因此 `.ico` 也必须成对，标签页内层媒体的查询只作无 JS 时的兜底。

角色分工：**EB 字母徽（`avatar.svg`）为作者身份，几何印为站点本身。**


### 朱丝栏（代码块）

代码块左侧有一条 **3px 竖线**（朱丝栏的现代演绎），源于中国传统手抄本的栏线装饰。语法高亮色板也取自国画颜料命名。

### 表格 — 学术风格

表头底部以主题色画线，斑马纹极淡（仅 1.6%–2.5% 透明度），表身 `::first-child` 使用次级文字色，减少阅读干扰。

### Mermaid — 褪去科技感

Mermaid 图表使用 `handDrawn`（roughjs）渲染引擎，配色与全站一致：节点为纸色底、主色描边；边标签使用斜体和书眉风格字号；连线和箭头使用瓦灰色，不抢视线。

### 排版细节

- 正文 `20px`，CJK 略缩至 `18.7px`（基于中宫密度校准）
- 行高固定 `1.8`，字间距 `0.03em`
- 自动断词（hyphenation）仅对非 CJK 语言启用
- `publisher` / `author` 端的 Schema.org 结构化数据
