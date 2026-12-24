// 公开来源可访问性审计：逐家记录首页、新闻/评论栏目、RSS、站点地图的真实响应，不修改来源清单。
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOURCE_LIBRARY } from '../lib/sources.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outFile = path.join(root, 'public', 'data', 'source-audit.json');
const UA = 'Mozilla/5.0 (compatible; UAEMonitor/1.0; +public-news-research)';
const HOST_GAP_MS = 300;
const lastRequest = new Map();

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function politeDelay(url) {
  let host = '';
  try { host = new URL(url).hostname; } catch { return; }
  const wait = Math.max(0, HOST_GAP_MS - (Date.now() - (lastRequest.get(host) || 0)));
  if (wait) await delay(wait);
  lastRequest.set(host, Date.now());
}

async function check(url, kind) {
  const checkedAt = new Date().toISOString();
  try {
    await politeDelay(url);
    const response = await fetch(url, {
      headers: {
        'User-Agent': UA,
        Accept: kind === 'rss' ? 'application/rss+xml,application/atom+xml,application/xml,text/xml,*/*;q=0.1'
          : kind === 'sitemap' ? 'application/xml,text/xml,*/*;q=0.1'
            : 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
        'Accept-Language': 'en-US,en;q=0.8,ar;q=0.7'
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(12_000)
    });
    const contentType = response.headers.get('content-type') || '';
    const text = await response.text().catch(() => '');
    let typeValid = true;
    if (kind === 'rss') typeValid = /<(?:rss|feed)\b/i.test(text);
    else if (kind === 'sitemap') typeValid = /<(?:urlset|sitemapindex)\b/i.test(text);
    else if (kind === 'home' || kind === 'news' || kind === 'opinion') typeValid = /<html\b/i.test(text);
    return { kind, url, checkedAt, ok: response.ok && typeValid, status: response.status, finalUrl: response.url, contentType, bytes: Buffer.byteLength(text, 'utf8'), typeValid, error: response.ok ? (typeValid ? null : '返回内容类型不符合预期') : `HTTP ${response.status}` };
  } catch (error) {
    return { kind, url, checkedAt, ok: false, status: null, finalUrl: null, contentType: null, bytes: 0, typeValid: false, error: error?.name === 'TimeoutError' ? '请求超时' : (error?.message || '请求失败') };
  }
}

const results = [];
for (const source of SOURCE_LIBRARY) {
  const checks = [];
  checks.push(await check(source.home, 'home'));
  if (source.newsUrl && source.newsUrl !== source.home) checks.push(await check(source.newsUrl, 'news'));
  if (source.opinionUrl) checks.push(await check(source.opinionUrl, 'opinion'));
  if (source.rss) checks.push(await check(source.rss, 'rss'));
  if (source.sitemapUrl) checks.push(await check(source.sitemapUrl, 'sitemap'));
  results.push({ id: source.id, name: source.name, domain: source.domain, official: Boolean(source.official), language: source.language, checks });
  const okCount = checks.filter((item) => item.ok).length;
  console.log(`${source.name}: ${okCount}/${checks.length} 可达`);
}

const allChecks = results.flatMap((source) => source.checks);
const summary = {
  sources: results.length,
  totalChecks: allChecks.length,
  okChecks: allChecks.filter((item) => item.ok).length,
  failedChecks: allChecks.filter((item) => !item.ok).length,
  homeReachable: results.filter((source) => source.checks.find((item) => item.kind === 'home')?.ok).length,
  homeBlockedOrFailed: results.filter((source) => !source.checks.find((item) => item.kind === 'home')?.ok).length,
  rssValid: allChecks.filter((item) => item.kind === 'rss' && item.ok).length,
  rssTotal: allChecks.filter((item) => item.kind === 'rss').length,
  sitemapValid: allChecks.filter((item) => item.kind === 'sitemap' && item.ok).length,
  sitemapTotal: allChecks.filter((item) => item.kind === 'sitemap').length
};
const output = { checkedAt: new Date().toISOString(), userAgent: UA, summary, sources: results };
await mkdir(path.dirname(outFile), { recursive: true });
await writeFile(outFile, JSON.stringify(output, null, 2), 'utf8');
console.log(JSON.stringify(summary, null, 2));
