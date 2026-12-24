const els = {
  updatedAt: document.querySelector('#updated-at'),
  refresh: document.querySelector('#refresh-button'),
  navTabs: [...document.querySelectorAll('.nav-tab')],
  navNewsCount: document.querySelector('#nav-news-count'),
  navCommentaryCount: document.querySelector('#nav-commentary-count'),
  views: [...document.querySelectorAll('.view-panel')],
  newsFilters: document.querySelector('#news-filters'),
  newsSort: document.querySelector('#news-sort'),
  newsList: document.querySelector('#news-list'),
  commentaryFilters: document.querySelector('#commentary-filters'),
  commentaryList: document.querySelector('#commentary-list'),
  commentaryDisclaimer: document.querySelector('#commentary-disclaimer'),
  historyDate: document.querySelector('#history-date'),
  historyLoad: document.querySelector('#history-load-button'),
  historySummary: document.querySelector('#history-summary'),
  historyNewsList: document.querySelector('#history-news-list'),
  historyCommentaryList: document.querySelector('#history-commentary-list'),
  historyNewsCount: document.querySelector('#history-news-count'),
  historyCommentaryCount: document.querySelector('#history-commentary-count'),
  sourceSummary: document.querySelector('#source-summary'),
  sourceGrid: document.querySelector('#source-grid')
};

const params = new URLSearchParams(window.location.search);
const isLocalPreview = /^(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(window.location.hostname);
const staticMode = params.get('static') === '1' || !isLocalPreview;
const staticDataUrl = new URL('./data/latest.json', document.baseURI).toString();
const staticHistoryUrl = new URL('./data/history.json', document.baseURI).toString();

const state = {
  payload: null,
  history: null,
  activeView: 'news',
  newsTheme: 'all',
  newsSort: 'importance',
  commentaryFilter: 'all',
  historyDate: '',
  loading: false,
  lastLoadedAt: 0
};

const themeLabels = { politics: '内政治理', diplomacy: '外交关系', economy: '经济能源', technology: '科技数字', security: '安全冲突', society: '社会民生', china: '涉华动态', international: '国际热点' };
const dateTimeFormatter = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
const shortDateFormatter = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Dubai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });

function formatDateTime(value) {
  const date = new Date(value || '');
  return Number.isNaN(date.getTime()) ? '时间未知' : dateTimeFormatter.format(date);
}

function formatShortDate(value) {
  const date = new Date(value || '');
  return Number.isNaN(date.getTime()) ? '时间未知' : shortDateFormatter.format(date);
}

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function createLoadingBox(title, detail) {
  const box = createElement('li', 'loading-box');
  box.append(createElement('strong', '', title), createElement('span', '', detail));
  return box;
}

function createEmptyBox(title, detail) {
  const box = createElement('li', 'empty-box');
  box.append(createElement('strong', '', title), createElement('span', '', detail));
  return box;
}

function switchView(view) {
  state.activeView = view;
  els.navTabs.forEach((tab) => tab.classList.toggle('is-active', tab.dataset.view === view));
  els.views.forEach((panel) => panel.classList.toggle('is-active', panel.id === `view-${view}`));
  if (view === 'history') renderHistory();
}

function renderNavCounts() {
  els.navNewsCount.textContent = String(state.payload?.news?.length || 0);
  els.navCommentaryCount.textContent = String(state.payload?.commentary?.length || 0);
}

function renderMethodNote() {
  if (state.payload?.commentaryDisclaimer) els.commentaryDisclaimer.textContent = state.payload.commentaryDisclaimer;
}

function renderSources() {
  const sources = state.payload?.sources || [];
  const ok = sources.filter((source) => source.ok).length;
  const failed = sources.filter((source) => source.ok === false).length;
  els.sourceSummary.textContent = failed ? `${ok} 正常 · ${failed} 降级` : `${ok} 个来源正常`;
  els.sourceGrid.replaceChildren();
  const fragment = document.createDocumentFragment();
  for (const source of sources) {
    const card = createElement('div', `source-card ${source.ok ? 'source-card--ok' : 'source-card--error'}`);
    card.append(
      createElement('span', 'source-card__dot'),
      createElement('span', '', source.name),
      createElement('small', '', source.ok ? `${source.discovery} · ${source.itemCount}` : (source.stale ? `缓存 ${source.itemCount}` : '不可用'))
    );
    if (!source.ok) card.title = source.error || '来源不可用';
    fragment.append(card);
  }
  els.sourceGrid.append(fragment);
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: 'no-store', headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function loadPayload({ force = false, silent = false } = {}) {
  if (!silent || !state.payload) els.updatedAt.textContent = '正在刷新监测数据…';
  const endpoint = staticMode
    ? `${staticDataUrl}?t=${Date.now()}`
    : (force ? '/api/news?refresh=1' : '/api/news');
  const payload = await fetchJson(endpoint);
  state.payload = payload;
  state.lastLoadedAt = Date.now();
  els.updatedAt.textContent = `更新于 ${formatShortDate(payload.updatedAt || payload.generatedAt)} · 阿布扎比时间`;
  renderNavCounts();
  renderMethodNote();
  renderSources();
  renderNewsFilters();
  renderNewsList();
  renderCommentaryFilters();
  renderCommentaryList();
  if (state.history) setupHistoryDates();
}

async function loadHistoryArchive() {
  const endpoint = staticMode ? `${staticHistoryUrl}?t=${Date.now()}` : '/api/history';
  const archive = await fetchJson(endpoint);
  state.history = archive;
  setupHistoryDates();
  renderHistory();
}

async function refreshAll({ force = true, silent = false } = {}) {
  if (state.loading) return;
  state.loading = true;
  els.refresh.disabled = true;
  els.refresh.classList.add('is-loading');
  try {
    await loadPayload({ force, silent });
    await loadHistoryArchive();
  } catch (error) {
    if (!state.payload) {
      els.newsList.replaceChildren(createEmptyBox('无法载入监测数据', error?.message || '未知错误'));
      els.updatedAt.textContent = '载入失败';
    }
  } finally {
    state.loading = false;
    els.refresh.disabled = false;
    els.refresh.classList.remove('is-loading');
  }
}

function getFilteredNews() {
  const items = [...(state.payload?.news || [])];
  const filtered = state.newsTheme === 'all' ? items : items.filter((item) => (item.themes || []).includes(state.newsTheme));
  return filtered.sort((a, b) => state.newsSort === 'time'
    ? Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0)
    : (b.score || 0) - (a.score || 0) || Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0));
}

function renderNewsFilters() {
  const themes = state.payload?.newsThemes || [{ id: 'all', label: '全部主题' }];
  els.newsFilters.replaceChildren();
  const fragment = document.createDocumentFragment();
  for (const theme of themes) {
    const button = createElement('button', `filter-chip${theme.id === state.newsTheme ? ' is-active' : ''}`, theme.label);
    button.type = 'button';
    button.addEventListener('click', () => {
      state.newsTheme = theme.id;
      renderNewsFilters();
      renderNewsList();
    });
    fragment.append(button);
  }
  els.newsFilters.append(fragment);
}

function createSourceLinks(item) {
  const wrapper = createElement('div', 'news-links');
  const links = item.links?.length ? item.links : [{ source: item.source, url: item.url }];
  for (const link of links.slice(0, 8)) {
    const anchor = createElement('a', 'source-link');
    anchor.href = link.url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.textContent = `${link.source || '原文'} ↗`;
    wrapper.append(anchor);
  }
  return wrapper;
}

function createScoreDetails(item) {
  const details = createElement('details', 'score-details');
  details.append(createElement('summary', '', '查看评分构成'));
  const grid = createElement('div', 'score-grid');
  const dimensions = state.payload?.scoring?.dimensions || [];
  for (const dimension of dimensions) {
    const cell = createElement('div', 'score-cell');
    cell.append(
      createElement('span', '', dimension.label),
      createElement('strong', '', `${item.scoreBreakdown?.[dimension.id] ?? 0} / ${dimension.max}`)
    );
    grid.append(cell);
  }
  details.append(grid);
  return details;
}

function createNewsItem(item, index) {
  const row = createElement('li', 'news-item');
  const scoreBox = createElement('div', 'score-box');
  scoreBox.append(createElement('strong', '', String(item.score || 0)), createElement('small', '', `重要性 · #${index + 1}`));

  const body = createElement('div', 'news-body');
  const meta = createElement('div', 'news-meta');
  if (item.officialLead) meta.append(createElement('span', 'badge badge--official', '官方媒体'));
  else if ((item.sourceTier || 4) <= 2) meta.append(createElement('span', 'badge', '权威来源'));
  if (item.themes?.includes('china')) meta.append(createElement('span', 'badge badge--china', '涉华'));
  for (const theme of (item.themes || []).filter((value) => value !== 'china').slice(0, 3)) {
    meta.append(createElement('span', 'badge', themeLabels[theme] || theme));
  }
  meta.append(createElement('time', 'news-time', formatShortDate(item.publishedAt)));

  const title = createElement('a', 'news-title', item.translatedTitle);
  title.href = item.originalUrl || item.url;
  title.target = '_blank';
  title.rel = 'noopener noreferrer';
  const original = createElement('p', 'news-original', `原题：${item.originalTitle}`);
  const summary = createElement('p', 'news-summary', item.summary);

  const foot = createElement('div', 'news-foot');
  const count = createElement('span', 'source-count', `${item.independentSourceCount || 1} 家独立来源 · ${item.originalLanguageLabel || '英语'}`);
  foot.append(count, createSourceLinks(item));
  body.append(meta, title, original, summary, foot, createScoreDetails(item));
  row.append(scoreBox, body);
  return row;
}

function renderNewsList() {
  const items = getFilteredNews();
  els.newsList.replaceChildren();
  els.newsList.setAttribute('aria-busy', 'false');
  if (!items.length) {
    els.newsList.append(createEmptyBox('当前主题暂无符合标准的新闻', '系统优先保留最近 24 小时、具有实际新闻价值的条目，不为凑数降低质量。'));
    return;
  }
  const fragment = document.createDocumentFragment();
  items.forEach((item, index) => fragment.append(createNewsItem(item, index)));
  els.newsList.append(fragment);
}

function getFilteredCommentary() {
  const items = [...(state.payload?.commentary || [])];
  if (state.commentaryFilter === 'all') return items;
  if (state.commentaryFilter === 'en' || state.commentaryFilter === 'ar') {
    return items.filter((item) => item.originalLanguage === state.commentaryFilter);
  }
  return items.filter((item) => (item.topics || []).includes(state.commentaryFilter));
}

function renderCommentaryFilters() {
  const filters = state.payload?.commentaryFilters || [{ id: 'all', label: '全部评论' }];
  els.commentaryFilters.replaceChildren();
  const fragment = document.createDocumentFragment();
  for (const filter of filters) {
    const button = createElement('button', `filter-chip${filter.id === state.commentaryFilter ? ' is-active' : ''}`, filter.label);
    button.type = 'button';
    button.addEventListener('click', () => {
      state.commentaryFilter = filter.id;
      renderCommentaryFilters();
      renderCommentaryList();
    });
    fragment.append(button);
  }
  els.commentaryFilters.append(fragment);
}

function createCommentaryCard(item) {
  const card = createElement('article', 'commentary-card');
  const tags = createElement('div', 'commentary-tags');
  tags.append(createElement('span', 'badge badge--official', item.articleTypeLabel || '评论'));
  tags.append(createElement('span', 'badge', item.originalLanguageLabel || '英语'));
  if ((item.topics || []).includes('china')) tags.append(createElement('span', 'badge badge--china', '涉华评论'));
  if ((item.topics || []).includes('international')) tags.append(createElement('span', 'badge', '国际热点'));
  if (item.extendedWindow) tags.append(createElement('span', 'badge', '72 小时扩展'));

  const title = createElement('h3', 'commentary-title', item.translatedTitle);
  const original = createElement('p', 'commentary-original', `原文标题：${item.originalTitle}`);
  const meta = createElement('div', 'commentary-meta');
  meta.append(
    createElement('span', '', `媒体：${item.media}`),
    createElement('span', '', `作者：${item.author || '未标注作者'}`),
    createElement('span', '', `发布：${formatDateTime(item.publishedAt)}`)
  );
  const summary = createElement('p', 'commentary-summary', item.summary);
  const viewpoint = createElement('div', 'viewpoint-box');
  viewpoint.append(createElement('h4', '', '原文核心观点'), createElement('p', '', item.keyViewpoint || ''));
  if (item.arguments?.length) {
    const list = createElement('ul', 'argument-list');
    for (const argument of item.arguments) list.append(createElement('li', '', argument));
    viewpoint.append(list);
  }
  const actions = createElement('div', 'commentary-actions');
  const note = createElement('span', 'window-tag', item.extendedWindow ? '超过 24 小时，存在新实质性分析内容' : '最近 24 小时评论');
  const link = createElement('a', 'original-link', '查看原文 ↗');
  link.href = item.originalUrl || item.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  actions.append(note, link);
  card.append(tags, title, original, meta, summary, viewpoint, actions);
  return card;
}

function renderCommentaryList() {
  const items = getFilteredCommentary();
  els.commentaryList.replaceChildren();
  els.commentaryList.setAttribute('aria-busy', 'false');
  if (!items.length) {
    els.commentaryList.append(createEmptyBox('当前筛选下暂无合格评论文章', '仅纳入能够获取正文、作者和明确评论栏目的文章，不用普通新闻代替评论。'));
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
  els.historyDate.min = dates[0];
  els.historyDate.max = dates[dates.length - 1];
  if (!els.historyDate.value || !days.some((day) => day.date === els.historyDate.value)) {
    els.historyDate.value = dates[dates.length - 1];
  }
  state.historyDate = els.historyDate.value;
}

function createArchiveNewsItem(item, index) {
  const row = createElement('li', 'archive-item');
  const meta = createElement('div', 'archive-item__meta');
  meta.append(
    createElement('span', '', `#${index + 1}`),
    createElement('span', '', `评分 ${item.score || 0}`),
    createElement('span', '', item.source || ''),
    createElement('span', '', formatShortDate(item.publishedAt))
  );
  const link = createElement('a', 'archive-item__title', item.translatedTitle);
  link.href = item.originalUrl || item.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  row.append(meta, link);
  if (item.summary) row.append(createElement('p', 'archive-item__summary', item.summary));
  return row;
}

function createArchiveCommentaryItem(item) {
  const row = createElement('li', 'archive-item');
  const meta = createElement('div', 'archive-item__meta');
  meta.append(
    createElement('span', '', item.media || ''),
    createElement('span', '', item.author || ''),
    createElement('span', '', item.articleTypeLabel || '评论'),
    createElement('span', '', formatShortDate(item.publishedAt))
  );
  const link = createElement('a', 'archive-item__title', item.translatedTitle);
  link.href = item.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  row.append(meta, link);
  if (item.summary) row.append(createElement('p', 'archive-item__summary', item.summary));
  return row;
}

function renderHistory() {
  if (!state.history) return;
  const days = state.history.days || [];
  if (!days.length) {
    els.historySummary.textContent = '尚无历史记录。';
    els.historyNewsList.replaceChildren();
    els.historyCommentaryList.replaceChildren();
    return;
  }
  const selected = els.historyDate.value || state.historyDate || days[0].date;
  const day = days.find((entry) => entry.date === selected) || days[0];
  state.historyDate = day.date;
  els.historySummary.textContent = `${day.date} · 新闻 ${day.news?.length || 0} 条 · 评论 ${day.commentary?.length || 0} 篇${day.legacy ? ' · 升级前历史记录' : ''}`;
  els.historyNewsList.replaceChildren();
  els.historyCommentaryList.replaceChildren();

  if (day.legacy) {
    const note = createElement('li', 'legacy-note', '该日期来自旧版历史档案，保留原有标题、来源、链接和热度分；旧版未保存新闻摘要与评论分析。');
    els.historyNewsList.append(note);
  }
  (day.news || []).forEach((item, index) => els.historyNewsList.append(createArchiveNewsItem(item, index)));
  (day.commentary || []).forEach((item) => els.historyCommentaryList.append(createArchiveCommentaryItem(item)));
  if (!day.commentary?.length) els.historyCommentaryList.append(createEmptyBox('当日暂无评论归档', '评论模块从新版启用日开始保存。'));
  els.historyNewsCount.textContent = `${day.news?.length || 0} 条`;
  els.historyCommentaryCount.textContent = `${day.commentary?.length || 0} 篇`;
}

els.navTabs.forEach((tab) => tab.addEventListener('click', () => switchView(tab.dataset.view)));
els.newsSort.addEventListener('change', () => { state.newsSort = els.newsSort.value; renderNewsList(); });
els.historyDate.addEventListener('change', renderHistory);
els.historyLoad.addEventListener('click', renderHistory);
els.refresh.addEventListener('click', () => refreshAll({ force: true }));

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Date.now() - state.lastLoadedAt > 10 * 60 * 1000) refreshAll({ force: true, silent: true });
});
setInterval(() => { if (document.visibilityState === 'visible') refreshAll({ force: true, silent: true }); }, 10 * 60 * 1000);

refreshAll({ force: true });
