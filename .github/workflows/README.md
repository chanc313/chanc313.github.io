# .github/workflows/：GitHub Actions

给接手维护的人或 AI 看，不会发布到网站上（GitHub Actions 只运行 `.yml` 文件）。注意不要把说明放在 `.github/README.md`：GitHub 会优先把那个文件当作仓库首页的介绍，盖掉根目录的 README。

| 工作流 | 触发 | 做什么 | 发布吗 |
|---|---|---|---|
| `deploy.yml`（Deploy to GitHub Pages） | 推送 `main`；针对 `main` 的 PR；手动 | `npm ci` → `npm run build` → 上传 `dist/` → 发布到 GitHub Pages | PR 只构建不发布 |
| `check.yml`（Weekly check） | 每周五 01:17 UTC（北京时间 09:17）；手动 | `npm ci` → `npm run build` → `npm run check -- --external` | 不发布，只读仓库 |

## 要点

- 后台、写作页、AI 都直接提交到 `main`，每次提交都触发一次发布。构建失败时网站停留在上一个版本，不会出现坏页面。
- `deploy.yml` 的 `concurrency`：发布排队、不互相取消；PR 按分支分组，不占发布队列。
- 仓库 Settings → Pages → Source 必须是 GitHub Actions，否则 `deploy` 任务失败。
- Node 版本两个工作流都是 22，与根目录 README「本地运行」一致；改版本时三处一起改。
- 手动触发体检：`gh api -X POST repos/chanc313/chanc313.github.io/actions/workflows/check.yml/dispatches -f ref=main`。结果的读法见 [`scripts/README.md`](../../scripts/README.md)。
- 目前的 AI 维护环境不能写 check-runs，也下载不了运行日志，只能读注解和运行状态。
