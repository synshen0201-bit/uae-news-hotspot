// 独立来源发现解析器：解析媒体栏目页与公开站点地图，仅提取公开链接和元数据。
import { cleanText, normalizeDate } from '../server.mjs';

const TRACKING_PARAMS = /^(?:utm_|fbclid|gclid|mc_cid|mc_eid|_ga|ref|source)$/i;
const NON_ARTICLE_SEGMENTS = /(?:^|\/)(?:tag|tags|author|authors|search|category|categories|section|sections|topics|topic|events?|login|register|subscribe|newsletter|privacy|terms|cookie|cookies|contact|about|video|videos|photo|photos|gallery|podcast|podcasts|rss|feed|sitemap|amp)(?:\/|$)/i;
const FILE_EXTENSION = /\.(?:jpg|jpeg|png|gif|webp|svg|pdf|zip|rar|mp3|mp4|css|js|json|xml)(?:$|\?)/i;
const OFFICIAL_NEWS_PATH_PATTERN = /(?:^|\/)(?:news|press|press-releases?|announcements?|statements?|releases?|media-center|media_centre|government-affairs|community|stories|articles?)(?:\/|$)/i;
const OFFICIAL_EXCLUDE_PATTERN = /(?:^|[-_/])(?:events?|services?|open-data|data-request|policies|policy|privacy|accessibility|geospatial|download|social-media|media-library|photos?|videos?|infographics?|careers?|jobs?|tenders?|procurement|contact|about|faq|site-?map)(?:$|[-_/])/i;
const OFFICIAL_ACTION_PATTERN = /(?:announces?|launches?|issues?|approves?|decree|law|policy|statement|agreement|reforms?|appoints?|establishes|inaugurates|signs?|أصدر|أعلن|قرار|مرسوم|بيان|اتفاق|قانون|يعتمد|إطلاق|发布|宣布|批准|法令|政策|声明|协议|签署)/i;

function hasExcludedOfficialSegment(pathname) {
  const segments = String(pathname).split('/').filter(Boolean).map((segment) => segment.toLowerCase());
  return segments.some((segment) => segment.length <= 36 && OFFICIAL_EXCLUDE_PATTERN.test(segment));
}

function isOfficialNewsCandidate(url, title, source) {
  if (!source.officialPortal) return true;
  let pathname = url;
  try { pathname = decodeURIComponent(new URL(url).pathname); } catch { return false; }
  if (hasExcludedOfficialSegment(pathname)) return false;
  const articleSegments = pathname.split('/').filter((segment) => segment.length >= 18 && /[a-z\u0600-\u06FF]{6,}/i.test(segment));
  if (!articleSegments.length) return false;
  if (source.id === 'abu-dhabi-media-office' || source.id === 'dubai-media-office') return true;
  if (OFFICIAL_NEWS_PATH_PATTERN.test(pathname)) return true;
  // 官方门户首页仅在标题明确包含政策、法令、声明等行为词时接受。
  return OFFICIAL_ACTION_PATTERN.test(title);
}

function normalizeArticleUrl(rawUrl, baseUrl) {
  try {
    const resolved = new URL(rawUrl, baseUrl);
    if (!/^https?:$/.test(resolved.protocol)) return null;
    resolved.hash = '';
    for (const key of [...resolved.searchParams.keys()]) {
      if (TRACKING_PARAMS.test(key)) resolved.searchParams.delete(key);
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

function isSameSite(url, source) {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    const target = source.domain.toLowerCase().replace(/^www\./, '');
    return host === target || host.endsWith(`.${target}`) || target.endsWith(`.${host}`);
  } catch {
    return false;
  }
}

function articlePathScore(url) {
  try {
    const pathname = decodeURIComponent(new URL(url).pathname);
    if (NON_ARTICLE_SEGMENTS.test(pathname) || FILE_EXTENSION.test(pathname)) return -1;
    const segments = pathname.split('/').filter(Boolean);
    if (!segments.length) return -1;
    const hasDate = /(?:20\d{2})[\/-]\d{1,2}[\/-]\d{1,2}/.test(pathname);
    const hasNumericId = /\d{4,}/.test(pathname);
    const slugSegments = segments.filter((segment) => /[a-z\u0600-\u06FF]{3,}/i.test(segment) && segment.length >= 8);
    if (hasDate) return 4;
    if (slugSegments.length >= 2) return 3;
    if (slugSegments.length === 1 && (hasNumericId || pathname.split('/').filter(Boolean).length >= 2)) return 3;
    if (hasNumericId && segments.length >= 1 && pathname.length >= 8) return 2;
    return -1;
  } catch {
    return -1;
  }
}

function inferDateFromUrl(url) {
  const match = String(url).match(/(20\d{2})[\/-](\d{1,2})[\/-](\d{1,2})/);
  if (!match) return null;
  return normalizeDate(`${match[1]}-${match[2]}-${match[3]}`);
}

function titleFromUrl(url) {
  try {
    const pathname = decodeURIComponent(new URL(url).pathname);
    const slug = pathname.split('/').filter(Boolean).at(-1) || '';
    return cleanText(slug.replace(/\.(?:html?|php|aspx?)$/i, '').replace(/[-_]+/g, ' ')).slice(0, 180);
  } catch {
    return '';
  }
}

function inferDateFromContext(html, index, length) {
  const start = Math.max(0, index - 700);
  const end = Math.min(html.length, index + length + 700);
  const context = html.slice(start, end);
  const timeMatch = context.match(/<time\b[^>]*\bdatetime=["']([^"']+)["']/i) || context.match(/\b(?:data-published|data-date|data-time)=["']([^"']+)["']/i);
  if (timeMatch) {
    const parsed = normalizeDate(timeMatch[1]);
    if (parsed) return parsed;
  }
  return null;
}

// 解析栏目页中的公开文章链接，不从搜索页或登录页抓取内容。
export function parseListingItems(html, source, fetchedAt = new Date().toISOString(), options = {}) {
  const baseUrl = options.baseUrl || source.newsUrl || source.home;
  const maxItems = options.maxItems || (source.officialPortal ? 10 : 14);
  const items = [];
  const seen = new Set();
  for (const match of String(html || '').matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const attrs = match[1] || '';
    const hrefMatch = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i) || attrs.match(/\bhref\s*=\s*([^\s>]+)/i);
    if (!hrefMatch) continue;
    const url = normalizeArticleUrl(hrefMatch[1], baseUrl);
    if (!url || !isSameSite(url, source)) continue;
    const key = url.replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();
    if (seen.has(key)) continue;

    let title = cleanText(match[2]);
    if (title.length < 18) {
      const titleAttr = attrs.match(/\btitle\s*=\s*["']([^"']+)["']/i);
      title = cleanText(titleAttr?.[1] || '');
    }
    if (title.length < 18 || title.length > 220) continue;
    const score = articlePathScore(url);
    if (score < 0) continue;
    if (source.officialPortal && !isOfficialNewsCandidate(url, title, source)) continue;

    seen.add(key);
    items.push({
      id: `${source.id}:${url}`,
      title,
      url,
      source: source.name,
      sourceId: source.id,
      mediaId: source.id,
      language: String(source.language || '').includes('ar') && /[\u0600-\u06FF]/.test(title) ? 'ar' : 'en',
      description: '',
      publishedAt: inferDateFromUrl(url) || inferDateFromContext(String(html || ''), match.index || 0, match[0].length),
      fetchedAt,
      discoveryMethod: source.officialPortal ? '官方门户公开链接' : '媒体栏目页公开链接',
      titleFromUrl: false
    });
    if (items.length >= maxItems) break;
  }
  return items;
}

function xmlTag(block, tagName) {
  const match = block.match(new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i'));
  return cleanText(match?.[1] || '');
}

// 解析站点地图或站点地图索引；索引最多返回 3 个候选子地图，由调用方继续读取。
export function parseSitemapDocument(xml, source, fetchedAt = new Date().toISOString()) {
  const text = String(xml || '');
  if (/<sitemapindex\b/i.test(text)) {
    const children = [];
    for (const match of text.matchAll(/<sitemap\b[^>]*>([\s\S]*?)<\/sitemap>/gi)) {
      const block = match[1];
      const rawLoc = block.match(/<loc>([\s\S]*?)<\/loc>/i)?.[1] || '';
      const url = normalizeArticleUrl(cleanText(rawLoc), source.sitemapUrl || source.home);
      if (!url || !isSameSite(url, source)) continue;
      children.push({ url, lastmod: normalizeDate(xmlTag(block, 'lastmod')) });
    }
    children.sort((a, b) => Date.parse(b.lastmod || 0) - Date.parse(a.lastmod || 0));
    return { children: children.slice(0, 3), items: [] };
  }

  const items = [];
  const maxItems = 14;
  const seen = new Set();
  for (const match of text.matchAll(/<url\b[^>]*>([\s\S]*?)<\/url>/gi)) {
    const block = match[1];
    const rawLoc = block.match(/<loc>([\s\S]*?)<\/loc>/i)?.[1] || '';
    const url = normalizeArticleUrl(cleanText(rawLoc), source.sitemapUrl || source.home);
    if (!url || !isSameSite(url, source)) continue;
    if (articlePathScore(url) < 0) continue;
    const candidateTitle = titleFromUrl(url);
    if (source.officialPortal && !isOfficialNewsCandidate(url, candidateTitle, source)) continue;
    const publishedAt = normalizeDate(xmlTag(block, 'news:publication_date') || xmlTag(block, 'lastmod') || xmlTag(block, 'pubDate'));
    const key = url.replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      id: `${source.id}:${url}`,
      title: candidateTitle || url,
      url,
      source: source.name,
      sourceId: source.id,
      mediaId: source.id,
      language: source.language === 'ar' ? 'ar' : 'en',
      description: '',
      publishedAt,
      fetchedAt,
      discoveryMethod: '公开站点地图',
      titleFromUrl: true
    });
    if (items.length >= maxItems) break;
  }
  items.sort((a, b) => Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0));
  return { children: [], items: items.slice(0, 12) };
}
