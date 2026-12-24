// 发布前校验真实生成结果，防止空数据、未翻译标题、越界摘要、错误评论来源或未校验综述进入 Pages。
import { readFile } from 'node:fs/promises';
import { SOURCE_LIBRARY, COMMENTARY_MEDIA_IDS } from '../lib/sources.mjs';

const input = process.argv[2] || 'public/data/latest.json';
const payload = JSON.parse(await readFile(input, 'utf8'));
const errors = [];
const warnings = [];
const allowedCategories = new Set(['domestic', 'diplomacy', 'foreign_china', 'international_hotspot']);
const cjkCount = (text) => [...String(text || '')].filter((char) => /[\u3400-\u9fff]/.test(char)).length;
const hasChinese = (text) => cjkCount(text) > 0;

if (!Array.isArray(payload.news) || payload.news.length === 0) errors.push('每日新闻为空，拒绝覆盖已部署版本');
if (!Array.isArray(payload.sources) || payload.sources.length < 30) errors.push('真实媒体来源库不足 30 家');
if (!Array.isArray(payload.commentary)) errors.push('commentary 字段缺失');
if (!Array.isArray(payload.commentaryIndex)) warnings.push('commentaryIndex 字段缺失，使用旧版数据结构');

const leadUrls = new Set();
const categoryCounts = { domestic: 0, diplomacy: 0, foreign_china: 0, international_hotspot: 0 };
for (const item of payload.news || []) {
  const label = item.translatedTitle || item.originalTitle || item.id || '未命名新闻';
  if (!allowedCategories.has(item.primaryCategoryId)) errors.push(`新闻分类非法：${label} -> ${item.primaryCategoryId}`);
  else categoryCounts[item.primaryCategoryId] += 1;
  if (!hasChinese(item.translatedTitle)) errors.push(`标题未翻译：${label}`);
  if (!Number.isFinite(item.score) || item.score < 0 || item.score > 100) errors.push(`重要性评分越界：${label}`);
  if (!item.originalUrl || !/^https?:\/\//.test(item.originalUrl)) errors.push(`原文链接无效：${label}`);
  if (leadUrls.has(item.originalUrl)) errors.push(`主链接重复：${item.originalUrl}`);
  leadUrls.add(item.originalUrl);
  if (!item.summary) {
    const titleOnlySubstantive = (item.score || 0) >= 52 || ((item.score || 0) >= 48 && /(?:invest|investment|energy|oil|gas|lng|port|trade|tariff|sanction|agreement|memorandum|law|decree|legislation|budget|policy|strategy|security|attack|ceasefire|parliament|election|council|sovereign|投资|能源|石油|天然气|港口|贸易|关税|制裁|协议|法律|法令|预算|政策|战略|安全|袭击|停火|议会|选举|委员会)/i.test(`${item.translatedTitle || ''} ${item.originalTitle || ''}`));
    const allowedNoSummary = (item.summaryStatus === 'body_fetch_failed' && item.officialLead)
      || (item.summaryStatus === 'title_only' && (item.officialLead || titleOnlySubstantive));
    if (!allowedNoSummary) errors.push(`非官方或一般新闻缺少摘要：${label}`);
  } else {
    const length = [...item.summary].length;
    if (length < 80 || length > 150) errors.push(`新闻摘要长度 ${length} 不在 80-150 字：${label}`);
  }
  if (item.primaryCategoryId === 'foreign_china' && /(?:xinhua|china daily|cgtn|global times|people'?s daily|cctv|scmp|新华社|中国日报|环球时报|央视)/i.test(`${item.source} ${item.originalUrl}`)) {
    errors.push(`涉华栏目混入中国媒体：${label}`);
  }
}

const sourceNameToId = new Map(SOURCE_LIBRARY.map((source) => [source.name, source.id]));
for (const item of payload.commentary || []) {
  const label = item.translatedTitle || item.originalTitle || item.id || '未命名评论';
  const mediaId = sourceNameToId.get(item.media);
  if (!mediaId || !COMMENTARY_MEDIA_IDS.has(mediaId)) errors.push(`评论来源不在阿联酋白名单：${item.media}（${label}）`);
  if (!hasChinese(item.translatedTitle)) errors.push(`评论标题未翻译：${label}`);
  if (!item.originalTitle) errors.push(`评论缺少原文标题：${label}`);
  if (!item.author) errors.push(`评论缺少作者字段：${label}`);
  if (!item.originalUrl || !/^https?:\/\//.test(item.originalUrl)) errors.push(`评论原文链接无效：${label}`);
  if (item.reviewStatus && item.reviewStatus !== 'full') errors.push(`全文评论 reviewStatus 非法：${label}`);
  const count = cjkCount(item.summary);
  if (count < 320 || count > 380) errors.push(`评论综述 ${count} 个汉字，不在 320-380 范围：${label}`);
  if (!item.qualityChecks?.passed) errors.push(`评论综述缺少已通过的质量校验：${label}`);
  if (!Array.isArray(item.arguments) || item.arguments.length < 2) errors.push(`评论论据少于 2 条：${label}`);
  if (!Array.isArray(item.topics) || item.topics.length === 0) errors.push(`评论缺少主题：${label}`);
}

for (const item of payload.commentaryIndex || []) {
  const label = item.translatedTitle || item.originalTitle || item.id || '未命名评论索引';
  const mediaId = sourceNameToId.get(item.media);
  if (!mediaId || !COMMENTARY_MEDIA_IDS.has(mediaId)) errors.push(`评论索引来源不在阿联酋白名单：${item.media}（${label}）`);
  if (!hasChinese(item.translatedTitle)) errors.push(`评论索引标题未翻译：${label}`);
  if (!item.originalTitle) errors.push(`评论索引缺少原文标题：${label}`);
  if (!item.author) errors.push(`评论索引缺少作者字段：${label}`);
  if (!item.originalUrl || !/^https?:\/\//.test(item.originalUrl)) errors.push(`评论索引原文链接无效：${label}`);
  if (!Array.isArray(item.topics) || item.topics.length === 0) errors.push(`评论索引缺少主题：${label}`);
  if (item.reviewStatus && item.reviewStatus !== 'index_only') errors.push(`评论索引 reviewStatus 非法：${label}`);
  if (item.summary) errors.push(`评论索引不应包含虚构或已生成综述：${label}`);
}

for (const item of payload.reviewPool || []) {
  if (item.kind && item.kind !== 'manual_review') errors.push(`人工复核池混入非人工复核类型：${item.kind}`);
  if (/(?:正文获取失败|正文不足|发布时间缺失|无法解析|时间待核验)/.test(item.reason || '')) errors.push(`人工复核池混入正文/时间问题：${item.reason}`);
}

if (payload.counts?.news !== (payload.news || []).length) errors.push('counts.news 与实际新闻数量不一致');
if (payload.counts?.commentary !== (payload.commentary || []).length) errors.push('counts.commentary 与实际评论数量不一致');
if (payload.counts?.commentaryIndex !== undefined && payload.counts.commentaryIndex !== (payload.commentaryIndex || []).length) errors.push('counts.commentaryIndex 与实际评论索引数量不一致');
if (payload.counts?.commentaryTotal !== undefined && payload.counts.commentaryTotal !== ((payload.commentary || []).length + (payload.commentaryIndex || []).length)) errors.push('counts.commentaryTotal 与实际评论总量不一致');
if (payload.aiSummary?.configured && (!payload.aiUsage || payload.aiUsage.configured !== true)) warnings.push('AI 已配置但缺少 aiUsage 统计');
if (payload.aiSummary?.configured && payload.aiUsage?.successfulCalls === 0) warnings.push('AI 已配置但本轮没有成功的 OpenAI 调用（可能全部命中缓存或调用失败）');
const activeJobs = (payload.feedJobs || []).filter((job) => job.ok).length;
if (activeJobs === 0) errors.push('所有发现任务均失败');
const notChecked = (payload.sources || []).filter((source) => source.status === 'not_checked').length;
if (notChecked > 0) warnings.push(`${notChecked} 家来源未匹配到任何发现任务`);
const failedSources = (payload.sources || []).filter((source) => source.status === 'connection_failed').length;
if (failedSources > 0) warnings.push(`${failedSources} 家来源连接失败，已按单源降级处理`);
const report = {
  ok: errors.length === 0,
  input,
  generatedAt: payload.generatedAt,
  build: payload.build,
  news: (payload.news || []).length,
  commentary: (payload.commentary || []).length,
  commentaryIndex: (payload.commentaryIndex || []).length,
  reviewPool: (payload.reviewPool || []).length,
  bodyFetchFailures: (payload.bodyFetchFailures || []).length,
  timeUnverified: (payload.timeUnverified || []).length,
  translationFailures: (payload.translationFailures || []).length,
  excluded: (payload.excludedItems || []).length,
  categoryCounts,
  mediaLibrary: (payload.sources || []).length,
  activeDiscoveryJobs: activeJobs,
  totalDiscoveryJobs: (payload.feedJobs || []).length,
  ai: payload.aiReport || null,
  aiUsage: payload.aiUsage ? {
    configured: payload.aiUsage.configured, provider: payload.aiUsage.provider, model: payload.aiUsage.model,
    calls: payload.aiUsage.calls, successfulCalls: payload.aiUsage.successfulCalls, failedCalls: payload.aiUsage.failedCalls,
    cacheHits: payload.aiUsage.cacheHits, inputTokens: payload.aiUsage.inputTokens, outputTokens: payload.aiUsage.outputTokens,
    estimatedCostUsd: payload.aiUsage.estimatedCostUsd, dailyCalls: payload.aiUsage.dailyCalls,
    dailyEstimatedCostUsd: payload.aiUsage.dailyEstimatedCostUsd, dailyBudgetUsd: payload.aiUsage.dailyBudgetUsd
  } : null,
  warnings,
  errors
};
console.log(JSON.stringify(report, null, 2));
if (errors.length) process.exit(1);
