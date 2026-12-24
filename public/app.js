const els = {
  updatedAt: document.querySelector('#updated-at'), refresh: document.querySelector('#refresh-button'),
  navTabs: [...document.querySelectorAll('.nav-tab')], navNewsCount: document.querySelector('#nav-news-count'), navCommentaryCount: document.querySelector('#nav-commentary-count'),
  views: [...document.querySelectorAll('.view-panel')], newsFilters: document.querySelector('#news-filters'), newsSort: document.querySelector('#news-sort'), newsList: document.querySelector('#news-list'),
  commentaryFilters: document.querySelector('#commentary-filters'), commentaryList: document.querySelector('#commentary-list'), commentaryDisclaimer: document.querySelector('#commentary-disclaimer'),
  historyDate: document.querySelector('#history-date'), historyLoad: document.querySelector('#history-load-button'), historyKeyword: document.querySelector('#history-keyword'), historyCategory: document.querySelector('#history-category'),
  historyMedia: document.querySelector('#history-media'), historyLanguage: document.querySelector('#history-language'), historySummary: document.querySelector('#history-summary'), historyNewsList: document.querySelector('#history-news-list'),
  historyCommentaryList: document.querySelector('#history-commentary-list'), historyNewsCount: document.querySelector('#history-news-count'), historyCommentaryCount: document.querySelector('#history-commentary-count'),
  sourceSummary: document.querySelector('#source-summary'), sourceGrid: document.querySelector('#source-grid'), reviewCount: document.querySelector('#review-count'), reviewList: document.querySelector('#review-list'), commentaryFailureCount: document.querySelector('#commentary-failure-count'), commentaryFailureList: document.querySelector('#commentary-failure-list'), coverageGapCount: document.querySelector('#coverage-gap-count'), coverageGapList: document.querySelector('#coverage-gap-list'), heatMethod: document.querySelector('#heat-method')
};

const params = new URLSearchParams(window.location.search);
const isLocalPreview = /^(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(window.location.hostname);
const staticMode = params.get('static') === '1' || !isLocalPreview;
const staticDataUrl = new URL('./data/latest.json', document.baseURI).toString();
const staticHistoryUrl = new URL('./data/history.json', document.baseURI).toString();
const state = { payload: null, history: null, activeView: 'news', newsTheme: 'all', newsSort: 'importance', commentaryFilter: 'all', historyDate: '', loading: false, lastLoadedAt: 0 };

const categoryLabels = { domestic: '阿联酋内政', diplomacy: '阿联酋外交', foreign_china: '外媒涉华', international_hotspot: '涉阿国际热点', review: '待复核', uae_policy: '阿联酋政策', china: '中阿与涉华', international: '国际格局' };
const dateTimeFormatter = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
const shortDateFormatter = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Dubai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });

function formatDateTime(value) { const d = new Date(value || ''); return Number.isNaN(d.getTime()) ? '时间未知' : dateTimeFormatter.format(d); }
function formatShortDate(value) { const d = new Date(value || ''); return Number.isNaN(d.getTime()) ? '时间未知' : shortDateFormatter.format(d); }
function createElement(tag, className, text) { const el = document.createElement(tag); if (className) el.className = className; if (text !== undefined) el.textContent = text; return el; }
function createEmptyBox(title, detail) { const box = createElement('div', 'empty-box'); box.append(createElement('strong', '', title), createElement('span', '', detail)); return box; }

function switchView(view) {
  state.activeView = view;
  els.navTabs.forEach((tab) => tab.classList.toggle('is-active', tab.dataset.view === view));
  els.views.forEach((panel) => panel.classList.toggle('is-active', panel.id === `view-${view}`));
  if (view === 'history') renderHistory();
}

function renderNavCounts() {
  els.navNewsCount.textContent = String(state.payload?.news?.length || 0);
  els.navCommentaryCount.textContent = String((state.payload?.commentary?.length || 0) + (state.payload?.commentaryIndex?.length || 0));
}

function renderMethod() {
  const p = state.payload;
  if (!p || !els.heatMethod) return;
  const dims = (p.scoring?.dimensions || []).map((d) => `${d.label} ${d.max}`).join(' · ');
  els.heatMethod.replaceChildren();
  els.heatMethod.append(createElement('p', '', `评分：${dims}`));
  const list = createElement('ul');
  for (const rule of p.scoring?.rules || []) list.append(createElement('li', '', rule));
  els.heatMethod.append(list);
  const audit = p.sourceAudit || {};
  const meta = createElement('p', 'settings-meta', `来源库 ${audit.total || 0} 家：官方机构 ${audit.official || 0} 家，支持阿语 ${audit.arabicCapable || 0} 家，独立栏目/地图采集 ${audit.directDiscoveryConfigured || 0} 家，官方 RSS ${audit.rssConfigured || 0} 家，站点地图 ${audit.sitemapConfigured || 0} 家，评论白名单 ${audit.commentaryMedia || 0} 家。`);
  els.heatMethod.append(meta);
  const ai = p.aiSummary;
  els.heatMethod.append(createElement('p', 'settings-meta', ai?.configured ? `AI 新闻分析与评论综述：${ai.provider} · ${ai.model} · 24 小时/72 小时/7 天窗口。` : 'AI 服务：当前环境未配置 OPENAI_API_KEY，系统自动回退到规则分类。'));
  const usage = p.aiUsage;
  if (usage?.configured) {
    els.heatMethod.append(createElement('p', 'settings-meta', `本轮 AI 调用 ${usage.calls} 次（缓存命中 ${usage.cacheHits} 次），输入 ${usage.inputTokens} tokens，输出 ${usage.outputTokens} tokens，估算费用 ${Number(usage.estimatedCostUsd || 0).toFixed(6)}；今日累计 ${usage.dailyCalls || 0} 次 / ${Number(usage.dailyEstimatedCostUsd || 0).toFixed(6)}，预算上限 ${usage.dailyBudgetUsd || 0}。`));
  }
}

function renderSources() {
  const p = state.payload;
  if (!p || !els.sourceSummary || !els.sourceGrid) return;
  const sources = p.sources || [];
  const counts = p.counts || {};
  els.sourceSummary.textContent = `${counts.mediaLibrary || sources.length} 家来源库 · ${counts.mediaWithNewItems || 0} 有新增 · ${counts.mediaNoNew || 0} 无新增 · ${counts.mediaConnectionFailed || 0} 连接失败 · ${counts.mediaBodyFailed || 0} 正文失败${counts.mediaNotChecked ? ` · ${counts.mediaNotChecked} 未配置` : ''}`;
  els.sourceGrid.replaceChildren();
  const fragment = document.createDocumentFragment();
  for (const source of sources) {
    const isError = source.status === 'connection_failed' || source.status === 'body_extraction_failed';
    const card = createElement('div', `source-card source-card--${source.status === 'new_items' ? 'ok' : (isError ? 'error' : 'idle')}`);
    const dot = createElement('span', 'source-card__dot');
    const copy = createElement('span', 'source-card__copy');
    copy.append(createElement('strong', '', `${source.name}${source.official ? ' · 官方' : ''}`), createElement('small', '', source.statusLabel || source.status));
    const rate = source.extractionSuccessRate === null ? '—' : `${source.extractionSuccessRate}%`;
    card.append(dot, copy, createElement('em', '', `观测 ${source.itemsSeen} · 正文 ${rate}`));
    card.title = `语言：${source.language}；发现任务：${(source.discoveryJobs || []).join(', ') || '无'}；最新文章：${formatDateTime(source.latestArticleAt)}；最近成功：${formatDateTime(source.lastSuccessfulFetchAt)}${source.directNote ? `；说明：${source.directNote}` : ''}${source.errors?.length ? `；错误：${source.errors.join('；')}` : ''}`;
    fragment.append(card);
  }
  els.sourceGrid.append(fragment);
}

function renderReviewPool() {
  if (!els.reviewCount || !els.reviewList) return;
  const items = state.payload?.reviewPool || [];
  els.reviewCount.textContent = `${items.length} 条`;
  els.reviewList.replaceChildren();
  if (!items.length) { els.reviewList.append(createEmptyBox('当前没有需要人工复核的高价值新闻', '只有经过 AI 初判和二次复核仍无法确认分类的高价值新闻才会进入此池；正文或时间问题单独记录。')); return; }
  const fragment = document.createDocumentFragment();
  for (const item of items) {
    const row = createElement('div', 'review-item');
    const link = createElement('a', '', item.translatedTitle || item.originalTitle || '未翻译标题');
    link.href = item.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
    const meta = createElement('span', '', `${item.source || '未知来源'} · ${formatShortDate(item.publishedAt)} · ${item.reason || 'AI 复核仍不确定'}`);
    row.append(link, meta); fragment.append(row);
  }
  els.reviewList.append(fragment);
}

function renderCoverageGaps() {
  if (!els.coverageGapCount || !els.coverageGapList) return;
  const gaps = [
    ...(state.payload?.bodyFetchFailures || []).map((item) => ({ ...item, gapLabel: '正文/摘要失败' })),
    ...(state.payload?.timeUnverified || []).map((item) => ({ ...item, gapLabel: '时间待核验' })),
    ...(state.payload?.translationFailures || []).map((item) => ({ ...item, gapLabel: '译文待处理' }))
  ];
  els.coverageGapCount.textContent = `${gaps.length} 条`;
  els.coverageGapList.replaceChildren();
  if (!gaps.length) { els.coverageGapList.append(createEmptyBox('当前没有正文或时间异常', '已收录新闻的正文、摘要或发布时间均已通过核验。')); return; }
  const fragment = document.createDocumentFragment();
  for (const item of gaps.slice(0, 80)) {
    const row = createElement('div', 'review-item');
    const link = createElement('a', '', item.translatedTitle || item.originalTitle || '未命名新闻');
    link.href = item.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
    const meta = createElement('span', '', `${item.gapLabel} · ${item.source || '未知来源'} · ${formatShortDate(item.publishedAt)} · ${item.reason || ''}`);
    row.append(link, meta); fragment.append(row);
  }
  els.coverageGapList.append(fragment);
}

function renderCommentaryFailures() {
  if (!els.commentaryFailureCount || !els.commentaryFailureList) return;
  const items = state.payload?.commentaryFailures || [];
  els.commentaryFailureCount.textContent = `${items.length} 条`;
  els.commentaryFailureList.replaceChildren();
  if (!items.length) { els.commentaryFailureList.append(createEmptyBox('本轮没有落选评论综述', '所有进入评论流程的候选均通过来源、正文、主题和 AI 质量校验。')); return; }
  const fragment = document.createDocumentFragment();
  for (const item of items) {
    const row = createElement('div', 'review-item');
    const link = createElement('a', '', item.title || item.originalTitle || '未命名评论');
    link.href = item.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
    const meta = createElement('span', '', `${item.media || '未知媒体'} · ${formatShortDate(item.publishedAt)} · ${item.reason || '未通过校验'}`);
    row.append(link, meta); fragment.append(row);
  }
  els.commentaryFailureList.append(fragment);
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: 'no-store', headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function applyPayload(payload) {
  state.payload = payload;
  const categories = payload.newsThemes || [];
  if (!categories.some((category) => category.id === state.newsTheme)) state.newsTheme = 'all';
  state.lastLoadedAt = Date.now();
  els.updatedAt.textContent = `更新于 ${formatShortDate(payload.updatedAt || payload.generatedAt)} · 阿布扎比时间`;
  if (els.commentaryDisclaimer) els.commentaryDisclaimer.textContent = payload.commentaryDisclaimer || '评论与专家分析仅代表作者及发表媒体观点，不等同于阿联酋官方立场。';
  renderNavCounts();
  renderNewsFilters();
  renderNewsList();
  renderCommentaryFilters();
  renderCommentaryList();
  const optionalPanels = [['来源库运行状态', renderSources], ['人工复核', renderReviewPool], ['正文与时间异常', renderCoverageGaps], ['落选评论综述', renderCommentaryFailures], ['评分与抓取规则', renderMethod]];
  for (const [name, renderPanel] of optionalPanels) {
    try { renderPanel(); } catch (error) { console.warn(`[render] ${name} 渲染失败`, error); }
  }
  if (state.history) setupHistoryDates();
}

async function loadPayload({ force = false } = {}) {
  els.updatedAt.textContent = '正在刷新监测数据…';
  const endpoint = staticMode ? `${staticDataUrl}?t=${Date.now()}` : (force ? '/api/news?refresh=1' : '/api/news');
  applyPayload(await fetchJson(endpoint));
}

async function loadHistoryArchive() {
  const endpoint = staticMode ? `${staticHistoryUrl}?t=${Date.now()}` : '/api/history';
  state.history = await fetchJson(endpoint);
  setupHistoryDates(); renderHistory();
}

async function refreshAll({ force = true } = {}) {
  if (state.loading) return;
  state.loading = true; els.refresh.disabled = true; els.refresh.classList.add('is-loading');
  try {
    await loadPayload({ force });
    try { await loadHistoryArchive(); }
    catch (historyError) { console.warn('[history] 历史档案暂不可用', historyError); }
  } catch (error) {
    console.error('[monitor] 监测数据加载失败', error);
    if (!state.payload) {
      els.newsList.replaceChildren(createEmptyBox('无法载入监测数据', error?.message || '未知错误'));
      els.updatedAt.textContent = '载入失败';
    } else {
      els.updatedAt.textContent = '部分数据已更新';
    }
  } finally { state.loading = false; els.refresh.disabled = false; els.refresh.classList.remove('is-loading'); }
}

function getFilteredNews() {
  const items = [...(state.payload?.news || [])];
  const filtered = state.newsTheme === 'all' ? items : items.filter((item) => item.primaryCategoryId === state.newsTheme);
  return filtered.sort((a, b) => state.newsSort === 'time' ? Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0) : (b.score || 0) - (a.score || 0) || Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0));
}

function renderNewsFilters() {
  const categories = state.payload?.newsThemes || [{ id: 'all', label: '全部新闻' }];
  els.newsFilters.replaceChildren();
  const fragment = document.createDocumentFragment();
  for (const category of categories) {
    const button = createElement('button', `filter-chip${category.id === state.newsTheme ? ' is-active' : ''}`, category.label);
    button.type = 'button';
    button.addEventListener('click', () => { state.newsTheme = category.id; renderNewsFilters(); renderNewsList(); });
    fragment.append(button);
  }
  els.newsFilters.append(fragment);
}

function createSourceLinks(item) {
  const wrapper = createElement('div', 'news-links');
  const links = item.links?.length ? item.links : [{ source: item.source, url: item.url }];
  for (const link of links) { const a = createElement('a', 'source-link', `${link.source || '原文'} ↗`); a.href = link.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; wrapper.append(a); }
  return wrapper;
}

function createScorePanel(item) {
  const panel = createElement('div', 'score-panel');
  const grid = createElement('div', 'score-grid');
  for (const dimension of state.payload?.scoring?.dimensions || []) {
    const cell = createElement('div', 'score-cell');
    cell.append(createElement('span', '', dimension.label), createElement('strong', '', `${item.scoreBreakdown?.[dimension.id] ?? 0} / ${dimension.max}`));
    grid.append(cell);
  }
  panel.append(grid);
  if (item.importanceTier) panel.append(createElement('p', 'score-reason', `重要性层级：${{ critical: '重大', important: '重要', general: '一般' }[item.importanceTier] || '一般'}`));
  if (item.eventFrame) panel.append(createElement('p', 'score-reason', `事件结构：主体 ${item.eventFrame.actor}；行为 ${item.eventFrame.action}；涉及国家/地区 ${item.eventFrame.countries}；政策影响 ${item.eventFrame.policyImpact}；范围 ${item.eventFrame.scope}`));
  if (item.classificationReason) panel.append(createElement('p', 'score-reason', `分类依据：${item.classificationReason}`));
  if (item.impactSignals?.length) panel.append(createElement('p', 'score-reason', `政治外交价值信号：${item.impactSignals.join('、')}`));
  return panel;
}

function createNewsItem(item, index) {
  const row = createElement('li', 'news-item');
  const scoreBox = createElement('div', 'score-box');
  scoreBox.append(createElement('strong', '', String(item.score || 0)), createElement('small', '', `重要性 · #${index + 1}`));
  const body = createElement('div', 'news-body');
  const meta = createElement('div', 'news-meta');
  meta.append(createElement('span', 'badge', item.source || '未知来源'));
  if ((item.sourceTier || 4) === 1) meta.append(createElement('span', 'badge badge--official', item.officialLead ? '官方媒体' : '权威来源'));
  meta.append(createElement('span', 'badge', item.primaryCategoryLabel || categoryLabels[item.primaryCategoryId] || '未分类'));
  if (item.translationStatus === 'unavailable' && !/[\u3400-\u9fff]/.test(item.translatedTitle || '')) meta.append(createElement('span', 'badge', '译文待更新'));
  if (item.summaryStatus === 'title_only') meta.append(createElement('span', 'badge badge--secondary', '仅标题线索'));
  else if (item.summaryStatus === 'ai_summary_only' || item.summaryStatus === 'rss_summary_only') meta.append(createElement('span', 'badge badge--secondary', '未取全文'));
  for (const tag of item.secondaryTags || []) meta.append(createElement('span', 'badge badge--secondary', tag));
  meta.append(createElement('time', 'news-time', formatShortDate(item.publishedAt)));

  const title = createElement('a', 'news-title', item.translatedTitle || item.originalTitle || '未翻译标题');
  title.href = item.originalUrl || item.url; title.target = '_blank'; title.rel = 'noopener noreferrer';

  const expand = createElement('details', 'news-expand');
  expand.append(createElement('summary', '', '展开摘要、来源与评分'));
  const expandBody = createElement('div', 'news-expand-body');
  if (item.originalTitle) expandBody.append(createElement('p', 'news-original', `原题：${item.originalTitle}`));
  if (item.summary) expandBody.append(createElement('p', 'news-summary', item.summary));
  else expandBody.append(createElement('p', 'news-summary news-summary--failed', item.summaryStatus === 'body_fetch_failed' ? '正文获取失败或不可合法访问，暂未生成摘要；已保留该重要线索。' : (item.summaryStatus === 'title_only' ? '正文未获取，仅保留标题与来源线索，暂未生成摘要。' : '暂未生成摘要。')));
  const completenessNote = item.summaryStatus === 'title_only'
    ? '仅标题与公开来源线索，正文未获取'
    : (item.summaryStatus === 'ai_summary_only' ? '中文摘要基于标题与可信公开摘要生成，正文未获取' : (item.summaryStatus === 'rss_summary_only' ? '摘要来自可信公开摘要，正文未获取' : ''));
  if (completenessNote) expandBody.append(createElement('p', 'summary-method', `信息完整性：${completenessNote}`));
  const foot = createElement('div', 'news-foot');
  foot.append(createElement('span', 'source-count', `${item.independentSourceCount || 1} 家独立来源 · ${item.originalLanguageLabel || '语言未知'}`), createSourceLinks(item));
  expandBody.append(foot, createScorePanel(item), createElement('p', 'summary-method', item.summaryMethod || ''));
  expand.append(expandBody);
  body.append(meta, title, expand);
  row.append(scoreBox, body);
  return row;
}

function renderNewsList() {
  const items = getFilteredNews();
  els.newsList.replaceChildren();
  els.newsList.setAttribute('aria-busy', 'false');
  if (!items.length) { els.newsList.append(createEmptyBox('当前分类暂无符合标准的新闻', '系统不会为凑数降低质量；无法确认分类的内容位于待复核池。')); return; }

  const primary = items.filter((item) => item.importanceTier !== 'general');
  const general = items.filter((item) => item.importanceTier === 'general');
  const fragment = document.createDocumentFragment();
  primary.forEach((item, index) => fragment.append(createNewsItem(item, index)));
  if (general.length) {
    const group = createElement('li', 'general-news');
    const details = createElement('details');
    const summary = createElement('summary', '', `一般新闻（${general.length} 条，点击展开）`);
    details.append(summary);
    const inner = createElement('ol', 'general-news__list');
    general.forEach((item, index) => inner.append(createNewsItem(item, primary.length + index)));
    details.append(inner); group.append(details); fragment.append(group);
  }
  els.newsList.append(fragment);
}

function getFilteredCommentary() {
  const full = (state.payload?.commentary || []).map((item) => ({ ...item, reviewStatus: 'full' }));
  const indexed = (state.payload?.commentaryIndex || []).map((item) => ({ ...item, reviewStatus: 'index_only' }));
  const items = [...full, ...indexed];
  const f = state.commentaryFilter;
  if (f === 'all') return items;
  if (f === 'en' || f === 'ar') return items.filter((item) => item.originalLanguage === f);
  return items.filter((item) => (item.topics || []).includes(f));
}

function renderCommentaryFilters() {
  const filters = state.payload?.commentaryFilters || [{ id: 'all', label: '全部评论' }];
  els.commentaryFilters.replaceChildren();
  const fragment = document.createDocumentFragment();
  for (const filter of filters) {
    const button = createElement('button', `filter-chip${filter.id === state.commentaryFilter ? ' is-active' : ''}`, filter.label);
    button.type = 'button';
    button.addEventListener('click', () => { state.commentaryFilter = filter.id; renderCommentaryFilters(); renderCommentaryList(); });
    fragment.append(button);
  }
  els.commentaryFilters.append(fragment);
}

function commentaryWindowLabel(item) {
  if (item.priorityWindow === '24h') return '最近24小时';
  if (item.priorityWindow === '72h') return '72小时补漏';
  if (item.priorityWindow === '7d') return '7天窗口';
  return '时间待核';
}

function createCommentaryCard(item) {
  const isIndex = item.reviewStatus === 'index_only' || item.summaryStatus === 'index_only';
  const card = createElement('article', `commentary-card${isIndex ? ' commentary-card--index' : ''}`);
  const tags = createElement('div', 'commentary-tags');
  tags.append(createElement('span', 'badge badge--official', item.articleTypeLabel || '评论'));
  tags.append(createElement('span', 'badge', item.originalLanguageLabel || '语言未知'));
  if ((item.topics || []).includes('uae_policy')) tags.append(createElement('span', 'badge', '阿联酋政策'));
  if ((item.topics || []).includes('china')) tags.append(createElement('span', 'badge badge--secondary', '中阿/涉华'));
  if ((item.topics || []).includes('international')) tags.append(createElement('span', 'badge', '国际格局'));
  if (isIndex) tags.append(createElement('span', 'badge badge--secondary', '仅索引'));
  else if (item.extendedWindow) tags.append(createElement('span', 'badge', item.priorityWindow === '7d' ? '7天补漏' : '72小时补漏'));

  const title = createElement('h3', 'commentary-title');
  const titleLink = createElement('a', '', item.translatedTitle || item.originalTitle);
  titleLink.href = item.originalUrl || item.url; titleLink.target = '_blank'; titleLink.rel = 'noopener noreferrer';
  title.append(titleLink);
  const original = createElement('p', 'commentary-original', `原文标题：${item.originalTitle}`);
  const meta = createElement('div', 'commentary-meta');
  meta.append(createElement('span', '', `媒体：${item.media}`), createElement('span', '', `作者：${item.author || '未标注作者'}`), createElement('span', '', `发布：${formatDateTime(item.publishedAt)}`));
  const brief = createElement('p', 'commentary-brief', item.keyViewpoint || (isIndex ? '正文暂不可获取，未生成核心观点' : '暂无核心观点'));

  const expand = createElement('details', 'commentary-expand');
  expand.append(createElement('summary', '', isIndex ? '展开原文链接与索引说明' : '展开350字中文综述、论据与原文链接'));
  const expandBody = createElement('div', 'commentary-expand__body');
  if (isIndex) {
    expandBody.append(createElement('p', 'commentary-summary news-summary--failed', item.reason || '正文暂不可获取，系统不会根据标题或搜索摘要编造全文综述。'));
    if (item.bodyAvailable) expandBody.append(createElement('p', 'summary-method', '正文已获取，但 AI 全文综述暂不可用；当前仅展示评论索引。'));
  } else {
    if (item.summary) expandBody.append(createElement('p', 'commentary-summary', item.summary));
    if (item.arguments?.length) {
      const list = createElement('ol', 'argument-list');
      for (const argument of item.arguments) list.append(createElement('li', '', argument));
      expandBody.append(createElement('h4', '', '主要论据'), list);
    }
    if (item.qualityChecks) {
      const checks = item.qualityChecks;
      const passed = [checks.attributionOk && '归因', checks.encodingOk && '编码', checks.factsConsistent && '数字一致', checks.viewpointAttributionOk && '观点归属', checks.contentCoverageOk && '主题完整'].filter(Boolean).join('、');
      expandBody.append(createElement('p', 'quality-note', `质量校验：${checks.charCount} 个汉字 · ${passed || '已通过'} · 模型 ${item.summaryModel || item.summaryProvider || '未标注'}`));
    }
  }
  const actions = createElement('div', 'commentary-actions');
  const note = createElement('span', 'window-tag', isIndex ? `仅索引 · ${commentaryWindowLabel(item)}` : commentaryWindowLabel(item));
  const link = createElement('a', 'original-link', '查看原文 ↗'); link.href = item.originalUrl || item.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
  actions.append(note, link); expandBody.append(actions); expand.append(expandBody);
  card.append(tags, title, original, meta, brief, expand);
  return card;
}

function renderCommentaryList() {
  const items = getFilteredCommentary();
  els.commentaryList.replaceChildren();
  els.commentaryList.setAttribute('aria-busy', 'false');
  if (!items.length) {
    const aiInfo = state.payload?.aiSummary;
    const detail = aiInfo?.configured
      ? `已配置 ${aiInfo.provider}（${aiInfo.model}），但当前没有符合阿联酋媒体评论白名单和主题优先级的文章；${aiInfo.failedCount || 0} 条候选未生成全文综述。`
      : '当前运行环境未配置 OPENAI_API_KEY；系统不会用标题、搜索摘要或开头节选替代全文综述，正文暂不可获取的评论只会进入索引。';
    els.commentaryList.append(createEmptyBox('当前没有符合标准的评论文章', detail));
    return;
  }
  const fragment = document.createDocumentFragment();
  items.forEach((item) => fragment.append(createCommentaryCard(item)));
  els.commentaryList.append(fragment);
}

function setupHistoryDates() {
  const days = state.history?.days || [];
  if (!days.length) return;
  const dates = days.map((day) => day.date).sort();
  els.historyDate.min = dates[0]; els.historyDate.max = dates[dates.length - 1];
  if (!els.historyDate.value || !days.some((day) => day.date === els.historyDate.value)) els.historyDate.value = dates[dates.length - 1];
  state.historyDate = els.historyDate.value;

  const categories = [
    ['domestic', '阿联酋内政'], ['diplomacy', '阿联酋外交'], ['foreign_china', '外媒涉华'], ['international_hotspot', '涉阿国际热点'],
    ['uae_policy', '评论·阿联酋政策'], ['china', '评论·中阿与涉华'], ['international', '评论·国际格局']
  ];
  const currentCategory = els.historyCategory.value || 'all';
  els.historyCategory.replaceChildren(createElement('option', '', '全部主题'));
  els.historyCategory.firstChild.value = 'all';
  for (const [value, label] of categories) { const opt = createElement('option', '', label); opt.value = value; els.historyCategory.append(opt); }
  els.historyCategory.value = [...els.historyCategory.options].some((o) => o.value === currentCategory) ? currentCategory : 'all';

  const media = [...new Set(days.flatMap((day) => [...(day.news || []).map((item) => item.source), ...(day.commentary || []).map((item) => item.media)]).filter(Boolean))].sort();
  const currentMedia = els.historyMedia.value || 'all';
  els.historyMedia.replaceChildren(createElement('option', '', '全部媒体')); els.historyMedia.firstChild.value = 'all';
  for (const name of media) { const opt = createElement('option', '', name); opt.value = name; els.historyMedia.append(opt); }
  els.historyMedia.value = media.includes(currentMedia) ? currentMedia : 'all';
}

function inferLanguage(item, kind) {
  if (item.originalLanguage) return item.originalLanguage;
  const label = item.originalLanguageLabel || '';
  if (label.includes('阿拉伯')) return 'ar';
  if (label.includes('中文')) return 'zh';
  if (label.includes('英语')) return 'en';
  const text = item.originalTitle || '';
  if (/[\u0600-\u06ff]/.test(text)) return 'ar';
  if (/[\u3400-\u9fff]/.test(text)) return 'zh';
  return kind === 'commentary' ? 'en' : 'en';
}

function normalizeSearchValue(value = '') {
  return String(value || '').normalize('NFKC').toLowerCase()
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/[ةۀ]/g, 'ه').replace(/[ىی]/g, 'ي').replace(/ک/g, 'ك')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .replace(/\s+/g, ' ').trim();
}

function historyTextMatch(item, keyword) {
  if (!keyword) return true;
  const haystack = normalizeSearchValue(`${item.translatedTitle || ''} ${item.originalTitle || ''} ${item.summary || ''}`);
  return haystack.includes(normalizeSearchValue(keyword));
}

function createArchiveNewsItem(item, index) {
  const row = createElement('li', 'archive-item');
  const meta = createElement('div', 'archive-item__meta');
  meta.append(createElement('span', '', `#${index + 1}`), createElement('span', '', `评分 ${item.score || 0}`), createElement('span', '', item.primaryCategoryLabel || categoryLabels[item.primaryCategoryId] || ''), createElement('span', '', item.source || ''), createElement('span', '', formatShortDate(item.publishedAt)));
  const link = createElement('a', 'archive-item__title', item.translatedTitle); link.href = item.originalUrl || item.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
  row.append(meta, link);
  if (item.summary) row.append(createElement('p', 'archive-item__summary', item.summary));
  return row;
}

function createArchiveCommentaryItem(item) {
  const row = createElement('li', 'archive-item');
  const meta = createElement('div', 'archive-item__meta');
  meta.append(createElement('span', '', item.media || ''), createElement('span', '', item.author || ''), createElement('span', '', item.articleTypeLabel || '评论'), createElement('span', '', formatShortDate(item.publishedAt)));
  const link = createElement('a', 'archive-item__title', item.translatedTitle); link.href = item.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
  row.append(meta, link);
  if (item.keyViewpoint) row.append(createElement('p', 'archive-item__summary', `核心观点：${item.keyViewpoint}`));
  return row;
}

function renderHistory() {
  if (!state.history) return;
  const days = state.history.days || [];
  const selected = els.historyDate.value || state.historyDate || days[0]?.date;
  const day = days.find((entry) => entry.date === selected) || days[0];
  if (!day) return;
  const keyword = els.historyKeyword.value.trim();
  const category = els.historyCategory.value;
  const media = els.historyMedia.value;
  const language = els.historyLanguage.value;

  const filterItem = (item, kind) => {
    if (!historyTextMatch(item, keyword)) return false;
    if (category !== 'all') {
      if (kind === 'news' && item.primaryCategoryId !== category) return false;
      if (kind === 'commentary' && !(item.topics || []).includes(category) && item.priorityTopic !== category) return false;
    }
    const itemMedia = kind === 'news' ? item.source : item.media;
    if (media !== 'all' && itemMedia !== media) return false;
    if (language !== 'all' && inferLanguage(item, kind) !== language) return false;
    return true;
  };
  const news = (day.news || []).filter((item) => filterItem(item, 'news'));
  const commentary = (day.commentary || []).filter((item) => filterItem(item, 'commentary'));
  els.historySummary.textContent = `${day.date} · 筛选后新闻 ${news.length} 条 · 评论 ${commentary.length} 篇${day.legacy ? ' · 旧版历史记录' : ''}`;
  els.historyNewsList.replaceChildren(); els.historyCommentaryList.replaceChildren();
  if (day.legacy) els.historyNewsList.append(createElement('li', 'legacy-note', '该日期来自升级前历史档案，已保留原记录并映射到新分类；旧版未保存新闻摘要和评论综述。'));
  news.forEach((item, index) => els.historyNewsList.append(createArchiveNewsItem(item, index)));
  commentary.forEach((item) => els.historyCommentaryList.append(createArchiveCommentaryItem(item)));
  if (!news.length) els.historyNewsList.append(createEmptyBox('没有符合条件的新闻', '调整日期或筛选条件。'));
  if (!commentary.length) els.historyCommentaryList.append(createEmptyBox('没有符合条件的评论', '调整日期或筛选条件。'));
  els.historyNewsCount.textContent = `${news.length} 条`; els.historyCommentaryCount.textContent = `${commentary.length} 篇`;
}

els.navTabs.forEach((tab) => tab.addEventListener('click', () => switchView(tab.dataset.view)));
els.newsSort.addEventListener('change', () => { state.newsSort = els.newsSort.value; renderNewsList(); });
els.refresh.addEventListener('click', () => refreshAll({ force: true }));
for (const input of [els.historyDate, els.historyKeyword, els.historyCategory, els.historyMedia, els.historyLanguage]) input.addEventListener(input === els.historyKeyword ? 'input' : 'change', renderHistory);
els.historyLoad.addEventListener('click', renderHistory);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - state.lastLoadedAt > 10 * 60 * 1000) refreshAll({ force: true }); });
setInterval(() => { if (document.visibilityState === 'visible') refreshAll({ force: true }); }, 10 * 60 * 1000);
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => { /* 离线缓存不可用时不影响在线访问 */ }));
}
refreshAll({ force: true });
