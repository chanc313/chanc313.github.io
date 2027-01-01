// 网站体检：检查构建产物 dist/ 里的问题。先 npm run build，再 npm run check。
//
// 为什么需要：构建成功不代表页面没问题。下面几类错误 Astro 都不报错，读者点开才发现：
//   1. 站内死链：链接到不存在的页面或文件（改名、移动页面后最常见）
//   2. 失效的锚点：链接到页面里不存在的小标题（#…），小标题改了字就会失效
//   3. 公式错误：KaTeX 排不出的公式显示为红字（markdown.mjs 设了 throwOnError: false，构建不会失败）
//   4. 公式里的 \_：后台富文本编辑器曾把下标的 _ 转义成 \_，公式不报错但显示错（见 AGENTS.md「内容管理后台」）
//   5. 站外死链：加 --external 时才检查，需要能访问外网（GitHub Actions 可以，部分沙盒环境不行）
//
// 发现问题时退出码为 1。在 GitHub Actions 里运行时，每个问题同时输出为一条注解（::error），
// 并把汇总写进运行页面的 Summary。
// 站外链接返回 401、403、429、5xx 或超时，多半是对方网站拒绝自动访问或临时故障（doi.org 跳转到的
// 出版社网站常这样），只记为「存疑」（::warning），不算失败，以免每周体检都因误报变红。

import { readdirSync, readFileSync, existsSync, statSync, appendFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const DIST = 'dist';
const CONTENT = 'src/content';
const SITE = 'https://chanc313.github.io';
const checkExternal = process.argv.includes('--external');
const inCI = process.env.GITHUB_ACTIONS === 'true';

/** 递归列出目录下的全部文件 */
function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
}

/** dist 里的文件路径 → 它在网站上的网址，如 dist/theory/index.html → /theory/ */
function urlOf(file) {
  const p = '/' + relative(DIST, file).split('\\').join('/');
  return p.endsWith('/index.html') ? p.slice(0, -'index.html'.length) : p;
}

/** 网址路径 → dist 里对应的文件；不存在返回 null */
function fileOf(pathname) {
  const p = join(DIST, decodeURIComponent(pathname));
  if (existsSync(p) && statSync(p).isFile()) return p;
  if (existsSync(join(p, 'index.html'))) return join(p, 'index.html');
  return null;
}

if (!existsSync(DIST)) {
  console.error('找不到 dist/，请先运行 npm run build');
  process.exit(1);
}

// 后台（/admin/）是 Sveltia CMS 的入口页，不是博客页面，不检查
const pages = walk(DIST).filter((f) => f.endsWith('.html') && !f.startsWith(join(DIST, 'admin')));
const html = new Map(pages.map((f) => [f, readFileSync(f, 'utf8')]));

/** 每个页面里的 id，用来检查锚点；只在用到时读取 */
const idCache = new Map();
function idsOf(file) {
  if (!idCache.has(file)) {
    const text = html.get(file) ?? readFileSync(file, 'utf8');
    idCache.set(file, new Set([...text.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  }
  return idCache.get(file);
}

/** warn 为 true 的是「存疑」：列出来请人判断，但不让体检失败 */
/** @type {{ kind: string, where: string, detail: string, warn?: boolean }[]} */
const problems = [];
/** 站外链接 → 出现在哪些页面 */
const external = new Map();

// ---- 1、2：站内链接与锚点；同时收集站外链接 ----
for (const [file, text] of html) {
  const here = urlOf(file);
  // 代码块里的示例（如 <audio src="./bgm.mp3">）只是文字，不是链接；
  // canonical 指向页面自身，404 页的 canonical（/404/）在 GitHub Pages 上本来就不存在
  const body = text.replace(/<pre[\s\S]*?<\/pre>/g, '').replace(/<link rel="canonical"[^>]*>/g, '');
  const refs = [...body.matchAll(/\s(?:href|src)="([^"]*)"/g)].map((m) => m[1]);
  for (const m of body.matchAll(/\ssrcset="([^"]*)"/g)) {
    refs.push(...m[1].split(',').map((s) => s.trim().split(/\s+/)[0]).filter(Boolean));
  }
  for (const raw of refs) {
    const ref = raw.replaceAll('&amp;', '&');
    if (/^(mailto|tel|javascript|data):/.test(ref)) continue;
    let url;
    try {
      url = new URL(ref, SITE + here);
    } catch {
      problems.push({ kind: '无法解析的链接', where: here, detail: ref });
      continue;
    }
    if (url.origin !== SITE) {
      if (/^https?:$/.test(url.protocol)) {
        const key = url.href.split('#')[0];
        if (!external.has(key)) external.set(key, new Set());
        external.get(key).add(here);
      }
      continue;
    }
    const target = fileOf(url.pathname);
    if (!target) {
      problems.push({ kind: '站内死链', where: here, detail: decodeURIComponent(url.pathname) });
      continue;
    }
    if (url.hash.length > 1 && target.endsWith('.html')) {
      const id = decodeURIComponent(url.hash.slice(1));
      if (!idsOf(target).has(id)) {
        problems.push({ kind: '锚点不存在', where: here, detail: `${decodeURIComponent(url.pathname)}#${id}` });
      }
    }
  }
}

// ---- 3：KaTeX 排版失败的公式 ----
for (const [file, text] of html) {
  for (const m of text.matchAll(/class="katex-error"[^>]*title="([^"]*)"/g)) {
    problems.push({ kind: '公式错误', where: urlOf(file), detail: m[1].replaceAll('&#x27;', "'") });
  }
}

// ---- 4：源文件公式里的 \_ ----
for (const file of walk(CONTENT).filter((f) => /\.mdx?$/.test(f))) {
  const src = readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, ''); // 跳过代码块
  // 行间公式 $$…$$ 与行内公式 $…$
  for (const m of src.matchAll(/\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g)) {
    const math = m[1] ?? m[2];
    if (math.includes('\\_')) {
      const line = src.slice(0, m.index).split('\n').length;
      problems.push({ kind: '公式里有 \\_', where: `${file}:${line}`, detail: math.trim().slice(0, 60) });
    }
  }
}

// ---- 5：站外链接（可选） ----
if (checkExternal) {
  const urls = [...external.keys()];
  const results = [];
  // 同时最多 4 个请求，避免被对方网站限流
  for (let i = 0; i < urls.length; i += 4) {
    results.push(...(await Promise.all(urls.slice(i, i + 4).map(probe))));
  }
  for (const [url, status] of results) {
    if (status === 'ok') continue;
    // 404、410、域名不存在等才是确定的失效；拒绝访问、限流、服务器错误、超时只算存疑
    const doubtful = /^HTTP (401|403|429|5\d\d)$/.test(status) || status === 'TimeoutError';
    problems.push({
      kind: doubtful ? '站外链接存疑' : '站外链接失效',
      where: [...external.get(url)].join('、'),
      detail: `${url}（${status}）`,
      warn: doubtful,
    });
  }
}

/** 访问一个站外链接：先 HEAD，失败再 GET（有些网站不支持 HEAD） */
async function probe(url) {
  const headers = { 'user-agent': 'Mozilla/5.0 (compatible; blog-link-check)' };
  let last = '';
  for (const method of ['HEAD', 'GET']) {
    try {
      const res = await fetch(url, { method, headers, redirect: 'follow', signal: AbortSignal.timeout(20000) });
      if (res.ok) return [url, 'ok'];
      last = `HTTP ${res.status}`;
    } catch (e) {
      last = e.cause?.code ?? e.name;
    }
  }
  return [url, last];
}

// ---- 汇报 ----
console.log(`检查了 ${html.size} 个页面，${external.size} 个站外链接${checkExternal ? '' : '（未访问，加 --external 检查）'}`);
if (problems.length === 0) {
  console.log('没有发现问题');
} else {
  console.log(`发现 ${problems.length} 个问题（其中存疑 ${problems.filter((p) => p.warn).length} 个）：`);
  for (const p of problems) {
    console.log(`  [${p.kind}] ${p.where}：${p.detail}`);
    if (inCI) console.log(`::${p.warn ? 'warning' : 'error'} title=${p.kind}::${p.where}：${p.detail}`);
  }
}
if (inCI && process.env.GITHUB_STEP_SUMMARY) {
  const rows = problems.map((p) => `| ${p.kind} | ${p.where} | ${p.detail.replaceAll('|', '\\|')} |`);
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    problems.length === 0
      ? `## 网站体检\n\n${html.size} 个页面、${external.size} 个站外链接，没有发现问题。\n`
      : `## 网站体检：${problems.length} 个问题\n\n| 类型 | 位置 | 详情 |\n|---|---|---|\n${rows.join('\n')}\n`,
  );
}
process.exit(problems.some((p) => !p.warn) ? 1 : 0);
