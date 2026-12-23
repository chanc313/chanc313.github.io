# src/：网站代码

给接手维护的人或 AI 看的代码地图，不会发布到网站上。规则与约束以仓库根目录的 `AGENTS.md` 为准，这里只说明各文件在哪、怎么连在一起、改某件事该动哪里。内容目录另见 [`content/README.md`](content/README.md)。

## 一个页面是怎么生成的

以 `/theory/ros/notes/2026-10-18/` 为例：

```
src/content/theory/ros/notes/2026-10-18/index.md     内容（Markdown + frontmatter）
        │  content.config.ts 的 bundles() 读取，id = ros/notes/2026-10-18，按 schema 校验字段
        ▼
utils.ts getTree('theory')                            整理目录树：查结构、去掉草稿、排阅读顺序
        │  treePaths() 给每个节点生成一条路由
        ▼
pages/theory/[...slug].astro                          栏目内容页：只负责路由和栏目特有的插槽
        ▼
layouts/NodeLayout.astro                              按页面类型分流
        ├─ 文章 / 有正文的目录 → layouts/EntryLayout.astro（标题、日期、正文、上一篇下一篇）
        └─ 没正文的目录       → components/EntryIndex.astro（年份目录）
           两者都在目录里时带 components/FolderNav.astro（目录侧栏）
        ▼
layouts/BaseLayout.astro                              全站外壳：<head>、页头、页脚、深色模式
```

正文 Markdown 在 Astro 渲染时经过 `plugins/markdown.mjs` 的插件清单（公式、对话分段），代码高亮由 `astro.config.mjs` 的 `shikiConfig` 负责。

## 根目录文件

| 文件 | 作用 | 谁读它 |
|---|---|---|
| `columns.ts` | 栏目登记表 `COLUMNS`（id、名称、网址、简介、`pinnedNav`） | 导航、首页、标签、RSS、资源发布、结构检查、写作页 |
| `consts.ts` | 站名、简介、作者、GitHub 链接、仓库名 `REPO`、首页介绍 `HOME_INTRO` | 页头页脚、首页、RSS、写作页 |
| `content.config.ts` | 内容集合与字段定义（`entry`、`posts` 的 `ai`/`note`、`pages`） | Astro 内容层；改字段时同步后台和写作页，见 `AGENTS.md`「内容格式」 |
| `utils.ts` | 目录树 `getTree()` / `treePaths()`、条目汇总 `getEntries()` / `getAllEntries()`、网址 `entryUrl()`、年份分组、标签统计、日期格式 | 几乎所有页面和布局 |

## 子目录

| 目录 | 放什么 | 注意 |
|---|---|---|
| `pages/` | 路由：文件路径即网址 | 这里不能放 `README.md`：Astro 会把它生成 `/README/` 页面 |
| `layouts/` | 页面骨架，从外到内 `BaseLayout` → `ColumnLayout` / `NodeLayout` → `EntryLayout`；`PageLayout` 给独立页面 | 栏目差异通过 `NodeLayout` 的 `meta`、`intro` 插槽补，不在布局里写栏目判断 |
| `components/` | 页头页脚、年份目录、目录侧栏、深色切换、后台和写作入口 | 样式写在组件底部 `<style>`，自动限定作用域 |
| `styles/` | `tokens.css`（颜色、字体、尺寸，唯一定义处）、`global.css`（全站通用与 `.prose` 正文排版）、`math.css`（KaTeX） | 新颜色在 `tokens.css` 的浅色和两段深色规则里都要加 |
| `plugins/` | Markdown 插件清单 `markdown.mjs` 与自定义插件 | 构建与写作页预览共用同一清单，只改清单一处 |
| `scripts/` | 浏览器端 TypeScript：`writer.ts`（写作页全部交互）、`login.ts`（读后台令牌） | 只被写作页和 `WriteLink` 引用，博客其他页面不加载 |
| `integrations/` | 构建扩展：`structure-check.mjs`（启动时结构检查）、`page-bundles.mjs`（页面私有资源的检查、开发时提供、构建后复制） | 都在 `astro.config.mjs` 注册，文件开头有完整说明 |
| `content/` | 全部内容 | 见 [`content/README.md`](content/README.md) |

### pages/ 的路由

| 文件 | 网址 | 用到的布局或组件 |
|---|---|---|
| `index.astro` | `/` | `BaseLayout` + `EntryIndex`（`getAllEntries()`） |
| `posts/index.astro`、`projects/index.astro` | `/posts/`、`/projects/` | `ColumnLayout`（`indexItems(roots)`，一个目录算一项） |
| `theory/index.astro` | `/theory/` | 自己排版：话题扁平列表 + 「未归入话题」 |
| `<栏目>/[...slug].astro` | `/<栏目>/<路径>/` | `NodeLayout`（`posts` 额外填 `meta`、`intro` 插槽） |
| `[page].astro` | `/<独立页面>/` | `PageLayout`（集合 `pages`） |
| `tags/index.astro`、`tags/[tag].astro` | `/tags/`、`/tags/<标签>/` | `BaseLayout` + `EntryIndex` |
| `rss.xml.js` | `/rss.xml` | `getAllEntries()` |
| `write.astro` | `/write/` | `BaseLayout`（`noindex`）+ `scripts/writer.ts` |
| `404.astro` | 找不到页面时 | `BaseLayout` |

旧网址跳转不在这里，在 `astro.config.mjs` 的 `redirects`。

### components/ 的引用关系

| 组件 | 被谁用 | 做什么 |
|---|---|---|
| `Header.astro` | `BaseLayout` | 站名、「标签」「关于」、栏目导航；`columnOverride` 把栏目名换成所在目录名 |
| `Footer.astro` | `BaseLayout` | 版权、RSS、GitHub |
| `ThemeToggle.astro` | `Header` | 深浅色切换，记在 localStorage |
| `AdminLink.astro` | `Header` | 临时后台入口，有令牌才显示；重做入口时整个删除 |
| `WriteLink.astro` | `ColumnLayout`、`theory/index`、`NodeLayout`、`FolderNav` | 「+」写作入口，有令牌才显示 |
| `EntryIndex.astro` | 首页、栏目首页、标签页、没正文的目录页 | 按年份分组的目录 |
| `FolderNav.astro` | `NodeLayout` | 目录侧栏外框：宽屏悬停展开或常驻（`pinned`），手机为折叠目录 |
| `FolderTree.astro` | `FolderNav`、自身（递归） | 侧栏里的一层目录树 |
| `Outline.astro` | `FolderNav`、`FolderTree` | 当前页的二、三级标题 |

## 改某件事该动哪里

| 想改的 | 动这些文件 |
|---|---|
| 颜色、字体、字号、正文宽度 | `styles/tokens.css` |
| 正文排版（段落、列表、表格、引用、代码块） | `styles/global.css` 的 `.prose`；对话发言 `.turn` 与它共用规则 |
| 页头导航里的独立页面链接 | `components/Header.astro` 的 `pages` 数组 |
| 站名、简介、首页介绍 | `consts.ts` |
| 新增栏目 | 五处，见 `AGENTS.md`「栏目」；漏改会被 `integrations/structure-check.mjs` 拦下 |
| 新增 frontmatter 字段 | `content.config.ts` + `public/admin/config.yml` + `pages/write.astro` 表单 + `scripts/writer.ts` 的 `buildMarkdown()` + 根目录 README「每篇内容可填的信息」 |
| 目录里的排序、草稿规则 | `utils.ts` 的 `readingOrder()`、`getTree()` |
| 新的 Markdown 语法或插件 | `plugins/` 里写插件，加进 `plugins/markdown.mjs` |
| 侧栏宽屏断点（68rem） | `components/FolderNav.astro` 和 `styles/global.css` 的 `.with-sidebar`，两处一起改 |
| 写作页的工具栏按钮 | `pages/write.astro` 的 `data-tool` 按钮 + `scripts/writer.ts` 的 `TOOLS` |

## 容易踩的坑

- 客户端脚本只写在组件的 `<script>` 里，不引第三方库，博客页面不加载任何第三方 JavaScript（原因见 `AGENTS.md`「技术约束」）。
- `EntryLayout`、`PageLayout`、写作页各自 `import '../styles/math.css'`。新增渲染正文的布局时也要引入，否则公式没有样式。
- `getTree()` 在结构不对时直接抛错，这是有意的：宁可构建失败，也不让页面静默消失。不要改成跳过。
