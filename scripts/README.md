# scripts/：构建之外的维护脚本

给接手维护的人或 AI 看，不会发布到网站上。这里的脚本不参与 `npm run build`，也不进 `deploy.yml`。

| 脚本 | 命令 | 做什么 |
|---|---|---|
| `check-site.mjs` | `npm run check`（先 `npm run build`） | 体检 `dist/`：站内死链、失效锚点、`katex-error`、源文件公式里的 `\_`；加 `-- --external` 再查站外链接 |

## check-site.mjs

- 读的是构建产物 `dist/`，所以查到的是读者真正看到的页面；`/admin/` 不查。唯一读源文件的是「公式里的 `\_`」，扫 `src/content/` 下全部 `.md`。
- 有问题时退出码 1。在 GitHub Actions 里（`GITHUB_ACTIONS=true`）每个问题额外输出一行 `::error title=<类型>::<位置>：<详情>`，并把汇总表写进运行页的 Summary。
- 站外链接返回 401、403、429、5xx 或超时记为「站外链接存疑」：输出 `::warning`，不影响退出码。doi.org 跳转的出版社网站常拒绝自动访问，不这样处理每周都会误报失败。
- 每周五由 `.github/workflows/check.yml` 带 `--external` 运行。AI 环境的网络白名单不含日志下载地址，读结果用 `gh api repos/chanc313/chanc313.github.io/check-runs/<id>/annotations`。
- 站外链接：同时最多 4 个请求，先 HEAD 再 GET，20 秒超时。有的网站拒绝自动访问，会误报，汇报前人工判断。

### 加一项检查

新增「构建不报错但页面坏了」的检查时加在这里（`AGENTS.md`「每周体检与审稿」）：

1. 在「汇报」之前加一段，发现问题时 `problems.push({ kind, where, detail })`。`kind` 是问题类型（也是注解标题），`where` 写网址或 `文件:行号`。
2. 在文件开头的检查清单里补一行说明。
3. 更新根目录 README「每周体检与审稿」表里「做什么」一栏。

不要把这个脚本加进 `deploy.yml`：内容直接提交到 `main`，检查失败会拦下发布，改发布流程要先问博客主人。
