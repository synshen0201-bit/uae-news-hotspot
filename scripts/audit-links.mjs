// 对已生成的真实新闻与评论原文链接做轻量可达性审计（只读取前 2KB，不保存正文）。
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, ...rest] = arg.replace(/^--/, '').split('=');
  return [key, rest.join('=')];
}));
const input = args.input || path.join(root, 'public', 'data', 'latest.json');
const outFile = args.output || path.join(root, 'public', 'data', 'link-audit.json');
const UA = 'Mozilla/5.0 (compatible; UAEMonitor/1.0; +public-news-research)';
const HOST_GAP_MS = 320;
const CONCURRENCY = 3;
const lastRequest = new Map();
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function loadPayload() {
  if (/^https?:\/\//.test(input)) {
    const response = await fetch(input, { headers: { 'User-Agent': UA, Accept: 'application/json', 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`读取远程数据失败：HTTP ${response.status}`);
    return response.json();
  }
  return JSON.parse(await readFile(input, 'utf8'));
}

const payload = await loadPayload();
const targets = [];
const addTarget = (type, url, context) => {
  if (!url || !/^https?:\/\//.test(url)) return;
  targets.push({ type, url, ...context });
};
for (const item of payload.news || []) {
  addTarget('news', item.originalUrl || item.url, { title: item.translatedTitle || item.originalTitle, source: item.source, category: item.primaryCategoryId });
  for (const link of item.links || []) {
    if (link.url && link.url !== (item.originalUrl || item.url)) addTarget('news_secondary', link.url, { title: item.translatedTitle || item.originalTitle, source: link.source || item.source, category: item.primaryCategoryId });
  }
}
for (const item of payload.commentary || []) {
  addTarget('commentary', item.originalUrl || item.url, { title: item.translatedTitle || item.originalTitle, source: item.media, category: (item.topics || []).join(',') });
}
const seen = new Set();
const uniqueTargets = targets.filter((target) => {
  const key = target.url.replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
});

async function politeDelay(url) {
  let host = '';
  try { host = new URL(url).hostname; } catch { return; }
  const wait = Math.max(0, HOST_GAP_MS - (Date.now() - (lastRequest.get(host) || 0)));
  if (wait) await delay(wait);
  lastRequest.set(host, Date.now());
}

async function auditTarget(target) {
  const checkedAt = new Date().toISOString();
  try {
    await politeDelay(target.url);
    const response = await fetch(target.url, {
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
        'Accept-Language': 'en-US,en;q=0.8,ar;q=0.7,zh-CN;q=0.5',
        Range: 'bytes=0-2047'
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(15_000)
    });
    const contentType = response.headers.get('content-type') || '';
    await response.body?.cancel().catch(() => {});
    const category = response.ok ? 'reachable' : ([401, 403, 429].includes(response.status) ? 'blocked' : 'broken');
    return { ...target, checkedAt, ok: response.ok, category, status: response.status, finalUrl: response.url, contentType, error: response.ok ? null : `HTTP ${response.status}` };
  } catch (error) {
    return { ...target, checkedAt, ok: false, category: 'broken', status: null, finalUrl: null, contentType: null, error: error?.name === 'TimeoutError' ? '请求超时' : (error?.message || '请求失败') };
  }
}

let cursor = 0;
const results = new Array(uniqueTargets.length);
await Promise.all(Array.from({ length: Math.min(CONCURRENCY, uniqueTargets.length) }, async () => {
  while (cursor < uniqueTargets.length) {
    const index = cursor;
    cursor += 1;
    results[index] = await auditTarget(uniqueTargets[index]);
  }
}));

const summary = {
  input,
  checkedAt: new Date().toISOString(),
  totalUniqueLinks: results.length,
  reachable: results.filter((item) => item.category === 'reachable').length,
  blocked: results.filter((item) => item.category === 'blocked').length,
  broken: results.filter((item) => item.category === 'broken').length,
  newsLeadLinks: results.filter((item) => item.type === 'news').length,
  commentaryLinks: results.filter((item) => item.type === 'commentary').length
};
await mkdir(path.dirname(outFile), { recursive: true });
await writeFile(outFile, JSON.stringify({ summary, results }, null, 2), 'utf8');
console.log(JSON.stringify(summary, null, 2));
