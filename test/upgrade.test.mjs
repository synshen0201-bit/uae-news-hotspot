import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeArabic, normalizeArabicSearch, stripArabicDiacritics } from '../lib/arabic.mjs';
import { normalizeDate, isUaeRelated, isChinaRelatedText, parseRssItems } from '../server.mjs';
import {
  analyzeEventFrame, assignMonitorCategory, dedupeMonitorNews, dedupeAnalyzedNews, eventKeysMatch, isAdvancingCommentary,
  buildChineseNewsSummary, cleanArticleTitle, isLowValue, isOfficialRetentionStory, isRetainableTitleOnlyStory, scoreStory, selectOpinionSentences, stripArticleBoilerplate, validateAiSummary,
  applyAiNewsAnalysis, getAiConfig, getAiRunStatsSnapshot, normalizeAiNewsCategory, probeAiService, resetAiRunState
} from '../lib/monitor.mjs';
import { COMMENTARY_MEDIA_IDS, SOURCE_LIBRARY } from '../lib/sources.mjs';
import { ARABIC_KEYWORD_GROUPS, MONITOR_FEEDS } from '../lib/feeds.mjs';
import { parseListingItems, parseSitemapDocument } from '../lib/direct-discovery.mjs';

test('阿语归一化处理字母变体、附加符号、延长线和数字，但不改展示原文', () => {
  assert.equal(normalizeArabic('الإِمَارَاتُ العَرَبِيَّةُ المُتَّحِدَة'), 'الامارات العربيه المتحده');
  assert.equal(normalizeArabic('٢٠٢٦/١٢/٢٤'), '2026/12/24');
  assert.equal(normalizeArabicSearch('مُحَمَّد بِن زَايِد آل نَهْيَان'), 'محمد بن زايد');
  assert.equal(normalizeArabicSearch('عبد الله بن زايد'), 'عبدالله بن زايد');
  assert.equal(stripArabicDiacritics('الـخَليج'), 'الخليج');
});

test('阿语日期、12 小时制与无时区日期按阿布扎比 UTC+4 解析', () => {
  assert.equal(normalizeDate('٢٤ ديسمبر ٢٠٢٦ - ٦:٣٠ م'), '2026-12-24T14:30:00.000Z');
  assert.equal(normalizeDate('الأحد، ٢٠ سبتمبر ٢٠٢٦ ١٢:٣٠'), '2026-09-20T08:30:00.000Z');
  assert.equal(normalizeDate('٢٥ ديسمبر ٢٠٢٦ ١٢:٠٥ ص'), '2026-12-24T20:05:00.000Z');
  assert.equal(normalizeDate('Sun, 20 Sep 2026 12:30:00 GMT'), '2026-09-20T12:30:00.000Z');
});

test('带附加符号的阿语标题仍能识别阿联酋与中国主题', () => {
  assert.equal(isUaeRelated('الإِمَارَاتُ تُعْلِنُ مَبَادَرَةً جَدِيدَةً'), true);
  assert.equal(isUaeRelated('السُّعُودِيَّةُ تَسْتَضِيفُ قِمَّةً'), false);
  assert.equal(isChinaRelatedText('العلاقات الصينية الإماراتية'), true);
});

test('阿语关键词体系覆盖内政、外交、涉华、国际热点四组必备词', () => {
  for (const term of ['رئيس الدولة', 'مجلس الوزراء', 'مرسوم', 'قانون', 'تشريع', 'تعيينات', 'السياسة الداخلية', 'الأمن الوطني']) assert.ok(ARABIC_KEYWORD_GROUPS.domestic.includes(term));
  for (const term of ['وزارة الخارجية', 'عبدالله بن زايد', 'العلاقات الثنائية', 'زيارة رسمية', 'مباحثات', 'بيان', 'شراكة استراتيجية', 'السياسة الخارجية']) assert.ok(ARABIC_KEYWORD_GROUPS.diplomacy.includes(term));
  for (const term of ['الصين', 'بكين', 'شي جين بينغ', 'العلاقات الصينية الإماراتية', 'العلاقات الصينية العربية', 'الحزام والطريق']) assert.ok(ARABIC_KEYWORD_GROUPS.china.includes(term));
  for (const term of ['أمن الخليج', 'مضيق هرمز', 'الشرق الأوسط', 'إيران', 'أمن الطاقة', 'الأمن الإقليمي', 'العلاقات الدولية']) assert.ok(ARABIC_KEYWORD_GROUPS.hotspot.includes(term));
});

test('中美外交新闻即使描述提及阿联酋也不得进入阿联酋外交', () => {
  const result = assignMonitorCategory({
    originalTitle: 'US and China agree to extend trade truce',
    translatedTitle: '中美同意延长贸易休战',
    description: 'The UAE is monitoring the impact on global markets.',
    themes: ['china'], collections: ['china']
  });
  assert.equal(result.categoryId, 'foreign_china');
  assert.equal(result.eventFrame.countries.includes('美国'), true);
});

test('伊朗国内军事新闻不得仅因中东地缘归入阿联酋外交', () => {
  const result = assignMonitorCategory({
    originalTitle: 'Iran military conducts missile exercise',
    translatedTitle: '伊朗军方举行导弹演习',
    description: '', themes: ['security'], collections: ['hotspot']
  });
  assert.equal(result.categoryId, 'review');
});

test('阿联酋外交部声明归入阿联酋外交', () => {
  const result = assignMonitorCategory({
    originalTitle: 'UAE Ministry of Foreign Affairs issues statement on regional escalation',
    translatedTitle: '阿联酋外交部就地区局势升级发表声明',
    description: '', themes: ['diplomacy'], collections: ['uae']
  });
  assert.equal(result.categoryId, 'diplomacy');
});

test('中阿双边外交归入阿联酋外交并添加涉华辅助标签', () => {
  const result = assignMonitorCategory({
    originalTitle: 'UAE and China sign strategic partnership agreement',
    translatedTitle: '阿联酋与中国签署战略伙伴协议',
    description: '', themes: ['diplomacy'], collections: ['china']
  });
  assert.equal(result.categoryId, 'diplomacy');
  assert.ok(result.secondaryTags.includes('涉华'));
});

test('阿联酋国内战略提到中国时归内政，不误入外媒涉华', () => {
  const result = assignMonitorCategory({
    originalTitle: 'UAE launches national AI strategy to compete with China',
    translatedTitle: '阿联酋启动国家人工智能战略以与中国竞争',
    description: '', themes: ['technology', 'china'], collections: ['china']
  });
  assert.equal(result.categoryId, 'domestic');
  assert.ok(result.secondaryTags.includes('涉华'));
});

test('普通海外投资和战略领域海外投资分流处理', () => {
  const lng = assignMonitorCategory({ originalTitle: 'ADNOC to invest in India LNG project', translatedTitle: 'ADNOC投资印度液化天然气项目', description: '', themes: ['economy'], collections: ['uae'] });
  assert.equal(lng.categoryId, 'international_hotspot');
  assert.ok(lng.secondaryTags.includes('阿联酋海外战略投资'));
  const realEstate = assignMonitorCategory({ originalTitle: 'ADNOC acquires stake in India real estate developer', translatedTitle: 'ADNOC收购印度房地产开发商股份', description: '', themes: ['economy'], collections: ['uae'] });
  assert.equal(realEstate.categoryId, 'review');
});

test('通用芯片出口管制与霍尔木兹航运事件按主体和实质联系分流', () => {
  const chips = assignMonitorCategory({ originalTitle: 'US imposes new semiconductor export controls', translatedTitle: '美国实施新的半导体出口管制', description: '', themes: ['technology'], collections: [] });
  assert.equal(chips.categoryId, 'review');
  const hormuz = assignMonitorCategory({ originalTitle: 'Tanker attacked near Strait of Hormuz, oil prices rise', translatedTitle: '霍尔木兹海峡附近油轮遇袭，油价上涨', description: '', themes: ['security'], collections: ['hotspot'] });
  assert.equal(hormuz.categoryId, 'international_hotspot');
});

test('分类结果输出事件主体、行为、涉及国家和政策影响结构', () => {
  const frame = analyzeEventFrame({ originalTitle: 'UAE and China sign strategic partnership agreement', translatedTitle: '阿联酋与中国签署战略伙伴协议', description: '', themes: ['diplomacy'], collections: ['china'] });
  assert.equal(frame.eventFrame.actor, '阿联酋、中国');
  assert.match(frame.eventFrame.action, /外交|双边/);
  assert.match(frame.eventFrame.countries, /阿联酋/);
  assert.ok(frame.eventFrame.policyImpact.length > 0);
});

test('评论白名单仅含阿联酋官方媒体与本地主流媒体', () => {
  for (const id of ['wam', 'gulfnews', 'albayan', 'alittihad', 'skynewsarabia', '24ae']) assert.equal(COMMENTARY_MEDIA_IDS.has(id), true);
  for (const id of ['arabnews', 'aljazeera', 'asharq', 'mofa', 'sharjah-gov']) assert.equal(COMMENTARY_MEDIA_IDS.has(id), false);
});

test('评论全文筛除生活文化内容，保留政治外交与经济政策分析', () => {
  assert.equal(isAdvancingCommentary({ originalTitle: 'UAE foreign policy and regional security' }, 'The article analyses UAE foreign policy, diplomacy, regional security, energy and international relations. It argues the government strategy needs cooperation.'), true);
  assert.equal(isAdvancingCommentary({ originalTitle: 'A winter travel diary' }, 'My holiday memories, favorite food, fashion, culture and language in a beautiful city.'), false);
});

test('阿语评论核心观点跳过开头个人经历背景', () => {
  const body = 'كنت في طريقي إلى المدينة في رحلة شخصية طويلة. يجب على الحكومة تبني سياسة خارجية متوازنة لأن الأمن الإقليمي يتطلب تعاونا دوليا. أرى أن الاستثمار في الطاقة ضرورة استراتيجية. ويجب تعزيز العلاقات الدولية لحماية المصالح الوطنية.';
  const sentences = selectOpinionSentences(body);
  assert.ok(sentences.length >= 2);
  assert.equal(sentences.some((sentence) => sentence.includes('كنت في طريقي')), false);
});

test('来源库覆盖 40+ 家来源、官方机构与真实 RSS/站点地图配置', () => {
  assert.ok(SOURCE_LIBRARY.length >= 40);
  assert.ok(SOURCE_LIBRARY.filter((source) => source.official).length >= 10);
  assert.ok(SOURCE_LIBRARY.filter((source) => String(source.language).includes('ar')).length >= 20);
  assert.ok(SOURCE_LIBRARY.filter((source) => source.direct).length >= 20);
  assert.equal(new Set(SOURCE_LIBRARY.map((source) => source.id)).size, SOURCE_LIBRARY.length);
  assert.equal(new Set(SOURCE_LIBRARY.map((source) => source.domain)).size, SOURCE_LIBRARY.length);
  for (const source of SOURCE_LIBRARY) {
    for (const key of ['home', 'newsUrl', 'opinionUrl', 'rss', 'sitemapUrl']) {
      if (source[key]) assert.doesNotThrow(() => new URL(source[key]), `${source.id}.${key}`);
    }
    assert.ok(source.extractionRules && source.dateParsingRules);
  }
  assert.equal(SOURCE_LIBRARY.find((source) => source.id === 'skynewsarabia').rss, 'https://www.skynewsarabia.com/rss.xml');
  assert.equal(SOURCE_LIBRARY.find((source) => source.id === 'alwatan').rss, 'https://alwatan.ae/feed');
  assert.ok(MONITOR_FEEDS.some((feed) => feed.discovery === '官方 RSS'));
});

test('栏目页与站点地图解析器只提取同域文章链接并跳过导航', () => {
  const source = { id: '24ae', name: '24.ae', domain: '24.ae', newsUrl: 'https://24.ae/', language: 'ar' };
  const html = `<a href="/2026-12-24/123456/عنوان-خبر-مهم-جدا">عنوان خبر مهم جدا عن الإمارات</a><a href="/tag/uae">وسم</a><a href="https://example.com/2026/12/24/story">خارجي</a>`;
  const items = parseListingItems(html, source, '2026-12-24T10:00:00Z');
  assert.equal(items.length, 1);
  assert.match(items[0].url, /24\.ae/);
  assert.ok(items[0].publishedAt);
  const xml = '<urlset><url><loc>https://24.ae/2026-12-24/123456/test-article</loc><lastmod>2026-12-24T08:00:00Z</lastmod></url></urlset>';
  const parsed = parseSitemapDocument(xml, source, '2026-12-24T10:00:00Z');
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].publishedAt, '2026-12-24T08:00:00.000Z');
});

test('跨语言同事件聚合保留多来源链接，通讯社重复转载不计独立报道', () => {
  const wireA = { id: '1', title: 'UAE and China sign trade agreement', originalTitle: 'UAE and China sign trade agreement', translatedTitle: '阿联酋与中国签署贸易协议', description: '', url: 'https://reuters.com/a', source: 'Reuters', mediaId: 'reuters', sourceTier: 1, isWire: true, language: 'en', collections: ['uae', 'china'], themes: ['diplomacy'], publishedAt: '2026-12-24T08:00:00Z' };
  const wireB = { ...wireA, id: '2', title: 'UAE and China sign trade agreement', url: 'https://apnews.com/a', source: 'Associated Press', mediaId: 'ap' };
  const mergedWires = dedupeMonitorNews([wireA, wireB]);
  assert.equal(mergedWires.length, 1);
  assert.equal(mergedWires[0].links.length, 2);
  assert.equal(mergedWires[0].independentSourceCount, 1);
  const independent = { ...wireA, id: '3', title: 'China, UAE conclude trade pact in Abu Dhabi', translatedTitle: '中国与阿联酋在阿布扎比达成贸易协定', url: 'https://gulfnews.com/a', source: 'Gulf News', mediaId: 'gulfnews', sourceTier: 2, isWire: false, language: 'en' };
  const mergedIndependent = dedupeMonitorNews([wireA, independent]);
  assert.equal(mergedIndependent.length, 1);
  assert.ok(mergedIndependent[0].independentSourceCount >= 2);
  const distinctWireStory = { ...wireA, id: '4', title: 'Trump signs China chip export control bill into law', originalTitle: 'Trump signs China chip export control bill into law', translatedTitle: '特朗普签署中国芯片出口管制法案', url: 'https://apnews.com/chips', source: 'Associated Press', mediaId: 'ap', isWire: true };
  const distinctWirePeer = { ...wireA, id: '5', title: 'Trump signs bill restricting China chip exports into law', originalTitle: 'Trump signs bill restricting China chip exports into law', translatedTitle: '特朗普签署限制中国芯片出口的法案', url: 'https://reuters.com/chips', source: 'Reuters', mediaId: 'reuters', isWire: true };
  const mergedDistinctWires = dedupeMonitorNews([distinctWireStory, distinctWirePeer]);
  assert.equal(mergedDistinctWires.length, 1);
  assert.equal(mergedDistinctWires[0].independentSourceCount, 2);
});

test('重要官方单源新闻保留且礼节性内容政治影响降权', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const official = {
    title: 'UAE Ministry of Foreign Affairs issues statement on Gulf security', originalTitle: 'UAE Ministry of Foreign Affairs issues statement on Gulf security',
    translatedTitle: '阿联酋外交部就海湾安全发表声明', description: 'The UAE Foreign Ministry issued an official statement on regional security and diplomatic efforts.',
    sourceTier: 1, officialMedia: true, independentSourceCount: 1, collections: ['uae'], themes: ['diplomacy', 'security'], primaryCategoryId: 'diplomacy', publishedAt: '2026-12-24T10:00:00Z'
  };
  const scored = scoreStory(official, now);
  assert.equal(scored.breakdown.independentCoverage, 0);
  assert.equal(isOfficialRetentionStory({ ...official, scoreBreakdown: scored.breakdown }), true);
  const ceremonial = { ...official, title: 'UAE President attends cultural event and congratulates winners', originalTitle: 'UAE President attends cultural event and congratulates winners', translatedTitle: '阿联酋总统出席文化活动并祝贺获奖者', description: 'A cultural event and reception.', themes: [] };
  const ceremonialScore = scoreStory(ceremonial, now);
  assert.ok(ceremonialScore.breakdown.politicalImpact < scored.breakdown.politicalImpact);
});

function validSummarySample() {
  const base = '文章指出阿联酋政府推进外交政策并强调地区安全与能源合作的重要性。';
  return base.repeat(11) + '作者认为地区稳定需要持续对话。';
}

test('AI 全文综述质量校验通过合规样例，并拒绝未支持数字、阿语残留、缺归因和越界字数', () => {
  const payload = {
    title_zh: '阿联酋媒体评论地区外交与安全', summary_zh: validSummarySample(),
    key_viewpoint_zh: '作者认为地区稳定需要持续外交对话与能源合作。',
    arguments_zh: ['文章强调阿联酋外交政策重视地区安全与多边合作。', '作者指出能源合作是维护海湾稳定的重要基础。'],
    topic_tags: ['uae_policy', 'international']
  };
  const source = 'The article says the UAE government promotes foreign policy, regional security and energy cooperation. An official statement said talks continue.';
  const valid = validateAiSummary(payload, source);
  assert.equal(valid.valid, true);
  assert.ok(valid.charCount >= 320 && valid.charCount <= 380);

  const badNumber = validateAiSummary({ ...payload, summary_zh: payload.summary_zh.replace('地区安全', '99%地区安全') }, source);
  assert.equal(badNumber.factsConsistent, false);
  assert.equal(badNumber.valid, false);

  const arabicLeak = validateAiSummary({ ...payload, summary_zh: payload.summary_zh.replace('文章指出', 'الصين指出') }, source);
  assert.equal(arabicLeak.translationOk, false);
  assert.equal(arabicLeak.valid, false);

  const noAttribution = validateAiSummary({ ...payload, summary_zh: payload.summary_zh.replaceAll('文章指出', '相关情况显示').replace('作者认为', '整体来看') }, source);
  assert.equal(noAttribution.attributionOk, false);

  const tooShort = validateAiSummary({ ...payload, summary_zh: '文章指出阿联酋政府推进外交政策。作者认为需要合作。' }, source);
  assert.equal(tooShort.valid, false);
  assert.ok(tooShort.charCount < 320);

  const wrongOfficial = validateAiSummary({ ...payload, key_viewpoint_zh: '阿联酋官方认为地区稳定需要持续对话。' }, 'The article says the UAE promotes foreign policy but does not state an official position.');
  assert.equal(wrongOfficial.viewpointAttributionOk, false);
});

test('低价值娱乐促销与普通商业资讯被过滤，政策新闻可覆盖', () => {
  assert.equal(isLowValue('Dubai shopping festival announces discount vouchers', ''), true);
  assert.equal(isLowValue('UAE Cabinet approves new national housing policy', ''), false);
});


test('网页阅读时长后缀与 App 下载推广语不进入标题和摘要', () => {
  assert.equal(cleanArticleTitle('Mohammed bin Rashid issues law on University in Dubai 2 m read'), 'Mohammed bin Rashid issues law on University in Dubai');
  const cleaned = stripArticleBoilerplate('正常正文内容。免费更快地获得更新：立即下载海湾新闻应用程序 - 只需单击此处。');
  assert.equal(cleaned.includes('立即下载'), false);
  assert.equal(cleaned.includes('正常正文内容'), true);
});

test('阿语普通词“来源/交换”与机构名不会误判为阿联酋企业或领导人主体', () => {
  const mers = {
    originalTitle: 'الصين تنفي وجود رابط بين إصابات «ميرس».. والصحة العالمية تواصل التحقيق',
    translatedTitle: '中国否认MERS感染之间存在联系……世界卫生组织继续调查',
    description: 'تواصل منظمة الصحة العالمية تحقيقاتها لكشف مصدر 3 إصابات مؤكدة بمتلازمة ميرس في الصين، بعد عدم رصد أي ارتباط وبائي واضح بينها حتى الآن.',
    themes: ['china', 'society'], collections: ['china']
  };
  const mersFrame = analyzeEventFrame(mers);
  assert.equal(mersFrame.uaeEntity, false);
  assert.equal(mersFrame.eventFrame.actor.includes('阿联酋'), false);

  const program = {
    originalTitle: 'EHRDC collaborates with Mohammed bin Rashid Establishment for SME Development on the Founders of Tomorrow program',
    translatedTitle: 'EHRDC 与穆罕默德·本·拉希德中小企业发展机构合作开展明日创始人计划',
    description: 'Dubai, UAE, the Emirati Human Resources Development Council in Dubai collaborated with the Mohammed bin Rashid Establishment for SME Development on the program.',
    themes: ['politics', 'society'], collections: ['uae']
  };
  const programFrame = analyzeEventFrame(program);
  assert.equal(programFrame.uaeActor, false);
  assert.notEqual(programFrame.eventFrame.action, '外交活动');
  assert.equal(assignMonitorCategory(program).categoryId, 'review');
});

test('消费电子泄露稿被过滤，礼节性探访评分低于重大政策', () => {
  assert.equal(isLowValue('مروحة داخل الكاميرا.. «هواوي» تستعد لطرح إصدار جديد من Mate 90 Pro Max', ''), true);
  const now = Date.parse('2026-12-24T12:00:00Z');
  const policy = { title: 'UAE Cabinet approves new national housing policy and law', translatedTitle: '阿联酋内阁批准新的国家住房政策和法律', originalTitle: '', description: 'UAE Cabinet approved a new law and national strategy.', themes: ['politics'], sourceTier: 2, publishedAt: '2026-12-24T10:00:00Z' };
  const courtesy = { title: 'UAE President visits Sharjah Ruler after surgery abroad', translatedTitle: '阿联酋总统在国外接受手术后探访沙迦统治者', originalTitle: '', description: 'The president visited the Sharjah Ruler after surgery and wished him good health.', themes: ['politics'], sourceTier: 2, publishedAt: '2026-12-24T10:00:00Z' };
  const policyScore = scoreStory(policy, now);
  const courtesyScore = scoreStory(courtesy, now);
  assert.ok(policyScore.breakdown.politicalImpact >= 20);
  assert.ok(courtesyScore.breakdown.politicalImpact <= 4);
  assert.ok(policyScore.score > courtesyScore.score + 10);
});


test('专业监测硬过滤排除礼节性探访、体育盘点、创作者许可与健康科普，但保留重大袭击谴责', () => {
  assert.equal(isLowValue('UAE President visits Sharjah Ruler after surgery abroad', 'The president checked on his health and recovery.'), true);
  assert.equal(isLowValue('2026 年阿联酋体育丰收...历史性成就和创纪录数字塑造未来', ''), true);
  assert.equal(isLowValue('阿联酋宣布社交活动报道许可和新规则', ''), true);
  assert.equal(isLowValue('在中国记录了 3 例感染病例后……您需要了解的有关 MERS 病毒的一切', ''), true);
  assert.equal(isLowValue('UAE condemns hostile Iranian attack and offers condolences to victims', ''), false);
  assert.equal(isLowValue('35 مشروعاً تنموياً قدمها الأطفال في النسخة الـ8 لـ«تاجر الفريج الصغير»', ''), true);
  assert.equal(isLowValue('رائحة أقدام كريهة توقف عرض فيلم «المنتقمون» في سينما الصين', ''), true);
  assert.equal(isLowValue('تحت رعاية رئيس الدولة.. معرضا «آيدكس» و«نافدكس» 2027 يعقدان فعالياتهما في أبوظبي', ''), false);
  assert.equal(isLowValue('Sheikh Mohammed bin Rashid visits Sharjah Ruler at Al Badee Palace', ''), true);
  assert.equal(isLowValue('UAE President visits China for official talks', ''), false);
});

test('官方门户解析排除活动、服务与政策说明页，只保留真实新闻稿', () => {
  const rak = { id: 'rak-gov', name: 'Ras Al Khaimah Government', domain: 'rak.ae', newsUrl: 'https://rak.ae/wps/portal/rak/media-center/news', officialPortal: true, language: 'en' };
  const html = `
    <a href="/wps/portal/rak/media-center/news/ras-al-khaimah-launches-new-investment-policy-for-manufacturing">Ras Al Khaimah launches new investment policy for manufacturing</a>
    <a href="/wps/portal/rak/media-center/events/trend-gallery-2019">Trend Gallery 2019</a>
    <a href="/wps/portal/rak/media-center/rak-addressing">Address and Spatial Guidance Platform</a>`;
  const items = parseListingItems(html, rak, '2026-12-24T10:00:00Z');
  assert.equal(items.length, 1);
  assert.match(items[0].url, /investment-policy/);

  const mofa = { id: 'mofa', name: 'UAE MOFA', domain: 'mofa.gov.ae', newsUrl: 'https://www.mofa.gov.ae/en/Media-Center/News', officialPortal: true, language: 'en' };
  const policyHtml = `<a href="/ar-AE/Social-Media-Policy">Social Media Policy</a><a href="/en/Media-Center/News/uae-issues-statement-on-regional-diplomatic-efforts">UAE issues statement on regional diplomatic efforts</a>`;
  const mofaItems = parseListingItems(policyHtml, mofa, '2026-12-24T10:00:00Z');
  assert.equal(mofaItems.length, 1);
  assert.match(mofaItems[0].url, /statement-on-regional/);
});

test('中美贸易休战延长的英文与阿语报道合并为同一事件', () => {
  const english = { id: '1', title: 'US and China agree to extend trade truce for another six months', originalTitle: 'US and China agree to extend trade truce for another six months', translatedTitle: '中美同意将贸易休战再延长六个月', description: '', url: 'https://theguardian.com/a', source: 'The Guardian', mediaId: 'guardian', sourceTier: 2, isWire: false, language: 'en', collections: ['china'], themes: ['china'], publishedAt: '2026-12-24T08:00:00Z' };
  const arabic = { id: '2', title: 'الصين والولايات المتحدة تتفقان على تمديد الهدنة التجارية', originalTitle: 'الصين والولايات المتحدة تتفقان على تمديد الهدنة التجارية', translatedTitle: '中美贸易休战期延长至7月10日', description: '', url: 'https://www.albayan.ae/123', source: 'Al Bayan', mediaId: 'albayan', sourceTier: 2, isWire: false, language: 'ar', collections: ['china'], themes: ['china'], publishedAt: '2026-12-24T09:00:00Z' };
  const merged = dedupeMonitorNews([english, arabic]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].links.length, 2);
});


test('阿布扎比城市规划委员会英阿报道按同一事件聚合', () => {
  const english = { id: '1', title: 'UAE President establishes Abu Dhabi Urban Planning Council, appoints Crown Prince as chairman', originalTitle: 'UAE President establishes Abu Dhabi Urban Planning Council, appoints Crown Prince as chairman', translatedTitle: '阿联酋总统成立阿布扎比城市规划委员会，任命王储为主席', description: '', url: 'https://khaleejtimes.com/a', source: 'Khaleej Times', mediaId: 'khaleej', sourceTier: 2, language: 'en', collections: ['uae'], publishedAt: '2026-12-24T10:00:00Z' };
  const arabic = { id: '2', title: 'بصفته حاكماً لإمارة أبوظبي.. رئيس الدولة يُصدر مرسوماً أميرياً بإنشاء مجلس أبوظبي للتخطيط العمراني', originalTitle: 'بصفته حاكماً لإمارة أبوظبي.. رئيس الدولة يُصدر مرسوماً أميرياً بإنشاء مجلس أبوظبي للتخطيط العمراني', translatedTitle: '阿联酋总统发布埃米尔法令，成立阿布扎比城市规划委员会', description: '', url: 'https://mediaoffice.abudhabi/a', source: 'Abu Dhabi Media Office', mediaId: 'abu-dhabi-media-office', sourceTier: 1, language: 'ar', collections: ['uae'], publishedAt: '2026-12-24T11:00:00Z' };
  const merged = dedupeMonitorNews([english, arabic]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].links.length, 2);
  assert.ok(merged[0].independentSourceCount >= 2);
});


test('不同涉华科技与市场稿件不会被过度聚合', () => {
  const rareEarth = { id: 'a', title: 'China reportedly considering rare earth export ban after US curbs on AI chips', originalTitle: 'China reportedly considering rare earth export ban after US curbs on AI chips', translatedTitle: '据报道，在美国限制人工智能芯片后，中国考虑禁止稀土出口', description: '', url: 'https://theguardian.com/rare-earth', source: 'The Guardian', mediaId: 'guardian', sourceTier: 2, language: 'en', collections: ['china'], publishedAt: '2026-12-23T17:14:53Z' };
  const chipBill = { id: 'b', title: 'Trump to sign China AI chip crackdown bill despite retaliation threat', originalTitle: 'Trump to sign China AI chip crackdown bill despite retaliation threat', translatedTitle: '特朗普不顾报复威胁签署中国人工智能芯片打击法案', description: '', url: 'https://reuters.com/chip-bill', source: 'Reuters', mediaId: 'reuters', sourceTier: 1, isWire: true, language: 'en', collections: ['china'], publishedAt: '2026-12-24T10:27:00Z' };
  assert.equal(dedupeMonitorNews([rareEarth, chipBill]).length, 2);

  const truce = { id: 'c', title: 'US and China agree to extend trade truce for another six months', originalTitle: 'US and China agree to extend trade truce for another six months', translatedTitle: '中美同意将贸易休战再延长六个月', description: '', url: 'https://theguardian.com/truce', source: 'The Guardian', mediaId: 'guardian', sourceTier: 2, language: 'en', collections: ['china'], publishedAt: '2026-12-23T22:48:12Z' };
  const market = { id: 'd', title: 'Wall Street ends higher on trade optimism and megacap gains', originalTitle: 'Wall Street ends higher on trade optimism and megacap gains', translatedTitle: '由于贸易乐观和大型股上涨，华尔街在平安夜收高', description: 'Stocks rose as an extension of the US-China trade truce lifted sentiment.', url: 'https://reuters.com/stocks', source: 'Reuters', mediaId: 'reuters', sourceTier: 1, isWire: true, language: 'en', collections: ['china'], publishedAt: '2026-12-24T12:00:00Z' };
  assert.equal(dedupeMonitorNews([truce, market]).length, 2);
});


function withAiTestEnv() {
  const keys = ['OPENAI_API_KEY', 'AI_API_KEY', 'OPENAI_BASE_URL', 'AI_BASE_URL', 'AI_MODEL', 'GITHUB_TOKEN', 'UAE_MONITOR_DISABLE_AI', 'UAE_MONITOR_AI_TEST_MODE'];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  const restore = () => { for (const key of keys) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; } };
  return { restore };
}

test('OpenAI 专用配置忽略 GITHUB_TOKEN，彻底停用 GitHub Models', () => {
  const env = withAiTestEnv();
  try {
    delete process.env.OPENAI_API_KEY; delete process.env.AI_API_KEY; delete process.env.AI_BASE_URL; delete process.env.AI_MODEL; delete process.env.UAE_MONITOR_DISABLE_AI;
    process.env.GITHUB_TOKEN = 'ghs_should_not_be_used';
    assert.equal(getAiConfig(), null);
    process.env.OPENAI_API_KEY = 'sk-test-unit-key';
    const config = getAiConfig();
    assert.equal(config.provider, 'OpenAI API');
    assert.equal(config.baseUrl, 'https://api.openai.com/v1');
    assert.equal(config.model, 'gpt-4.1-mini');
    assert.equal(config.token, 'sk-test-unit-key');
  } finally { env.restore(); }
});

test('OpenAI 探测只调用官方 API，验证模型访问和最小 Chat Completions 且不泄露密钥', async () => {
  const env = withAiTestEnv();
  const originalFetch = globalThis.fetch;
  const calls = [];
  try {
    process.env.OPENAI_API_KEY = 'sk-secret-probe-key';
    delete process.env.AI_BASE_URL; delete process.env.AI_MODEL; delete process.env.UAE_MONITOR_DISABLE_AI;
    globalThis.fetch = async (url, options = {}) => {
      const target = String(url);
      calls.push(target);
      if (target.includes('/models/')) return new Response(JSON.stringify({ id: 'gpt-4.1-mini' }), { status: 200, headers: { 'content-type': 'application/json' } });
      if (target.includes('/chat/completions')) {
        const body = JSON.parse(options.body);
        assert.equal(body.model, 'gpt-4.1-mini');
        assert.equal(options.headers.Authorization, 'Bearer sk-secret-probe-key');
        return new Response(JSON.stringify({ model: 'gpt-4.1-mini', choices: [{ message: { content: '{"ok":true}' } }], usage: { prompt_tokens: 12, completion_tokens: 4 } }), { status: 200, headers: { 'content-type': 'application/json', 'x-ratelimit-remaining-requests': '99' } });
      }
      throw new Error('unexpected URL ' + target);
    };
    const result = await probeAiService();
    assert.equal(result.ok, true);
    assert.equal(result.provider, 'OpenAI API');
    assert.equal(result.model, 'gpt-4.1-mini');
    assert.equal(result.modelAccess.ok, true);
    assert.equal(result.chatCompletion.ok, true);
    assert.equal(result.chatCompletion.usage.prompt_tokens, 12);
    assert.ok(result.chatCompletion.estimatedCostUsd > 0);
    assert.equal(calls.length, 2);
    assert.ok(calls.every((url) => url.startsWith('https://api.openai.com/v1/')));
    assert.equal(JSON.stringify(result).includes('sk-secret-probe-key'), false);
  } finally { globalThis.fetch = originalFetch; env.restore(); }
});

test('AI 新闻批量分类可纠正规则分类、生成中文摘要并排除无关内容', async () => {
  const env = withAiTestEnv();
  const originalFetch = globalThis.fetch;
  let chatCalls = 0;
  try {
    process.env.OPENAI_API_KEY = 'sk-test-batch-key';
    process.env.UAE_MONITOR_AI_TEST_MODE = '1';
    delete process.env.AI_BASE_URL; delete process.env.AI_MODEL; delete process.env.GITHUB_TOKEN; delete process.env.UAE_MONITOR_DISABLE_AI;
    const summary = '文章指出中美两国将就贸易安排继续磋商，双方在关税与市场准入等问题上保持沟通，并强调通过对话管控分歧，避免局势进一步升级，同时关注全球供应链和地区经济稳定。文章分析认为，持续沟通有助于降低误判风险，并为相关企业提供更稳定的预期。';
    globalThis.fetch = async (url) => {
      assert.match(String(url), /api\.openai\.com\/v1\/chat\/completions/);
      chatCalls += 1;
      return new Response(JSON.stringify({
        model: 'gpt-4.1-mini',
        usage: { prompt_tokens: 120, completion_tokens: 90 },
        choices: [{ message: { content: JSON.stringify({ items: [
          { id: 'n0', relevance: 'relevant', category: 'foreign_china', event_key: 'us_china_trade_consultations', secondary_tags: [], political_impact: 24, topic_relevance: 22, title_zh: '中美就贸易安排进行新一轮磋商', summary_zh: summary, confidence: 0.92, needs_second_review: false, reason: '主体为中国和美国，阿联酋不是直接外交参与方' },
          { id: 'n1', relevance: 'irrelevant', category: 'irrelevant', secondary_tags: [], political_impact: 2, topic_relevance: 1, title_zh: '迪拜购物节推出促销活动', summary_zh: '', confidence: 0.95, needs_second_review: false, reason: '普通商业促销' }
        ] }) } }]
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const now = Date.parse('2026-12-24T12:00:00Z');
    const description = 'The United States and China agreed to continue trade consultations, keep communication open on tariffs and market access, and manage differences through dialogue while watching global supply chains.';
    const base = { description, source: 'Reuters', mediaId: 'reuters', sourceTier: 1, language: 'en', collections: ['china'], themes: ['china'], publishedAt: new Date(now).toISOString() };
    const stories = [
      { ...base, id: 'ai-1', title: 'US and China hold new round of trade talks', originalTitle: 'US and China hold new round of trade talks', translatedTitle: '美中举行新一轮贸易会谈', url: 'https://example.com/trade' },
      { ...base, id: 'ai-2', title: 'Dubai Shopping Festival launches promotions', originalTitle: 'Dubai Shopping Festival launches promotions', translatedTitle: '迪拜购物节推出促销活动', url: 'https://example.com/shopping', collections: ['uae'], themes: ['economy'] }
    ];
    await resetAiRunState(getAiConfig());
    const result = await applyAiNewsAnalysis(stories, now);
    assert.equal(chatCalls, 1);
    assert.equal(result.accepted.length, 1);
    assert.equal(result.accepted[0].primaryCategoryId, 'foreign_china');
    assert.equal(result.accepted[0].classificationProvider, 'OpenAI 初判');
    assert.equal(result.accepted[0].eventKey, 'us_china_trade_consultations');
    assert.equal(result.accepted[0].classificationConfidence, 0.92);
    assert.ok(result.accepted[0].aiSummaryZh.length >= 80 && result.accepted[0].aiSummaryZh.length <= 150);
    assert.equal(result.excluded.length, 1);
    assert.equal(result.excluded[0].aiRelevance, 'irrelevant');
    const stats = getAiRunStatsSnapshot();
    assert.equal(stats.calls, 1);
    assert.equal(stats.successfulCalls, 1);
    assert.equal(stats.dailyCalls, 1);
    assert.ok(stats.dailyEstimatedCostUsd > 0);
    assert.equal(normalizeAiNewsCategory('foreign_china'), 'foreign_china');
    assert.equal(normalizeAiNewsCategory('irrelevant'), 'irrelevant');
  } finally { globalThis.fetch = originalFetch; env.restore(); }
});


test('AI 分类不确定时自动触发二次复核并采用最终判断', async () => {
  const env = withAiTestEnv();
  const originalFetch = globalThis.fetch;
  let chatCalls = 0;
  try {
    process.env.OPENAI_API_KEY = 'sk-test-review-key';
    process.env.UAE_MONITOR_AI_TEST_MODE = '1';
    delete process.env.AI_BASE_URL; delete process.env.AI_MODEL; delete process.env.GITHUB_TOKEN; delete process.env.UAE_MONITOR_DISABLE_AI;
    globalThis.fetch = async (url, options = {}) => {
      chatCalls += 1;
      const body = JSON.parse(options.body);
      const prompt = JSON.stringify(body.messages || []);
      const isSecond = prompt.includes('first_pass');
      const items = isSecond
        ? [{ id: 'r0', relevance: 'relevant', category: 'diplomacy', secondary_tags: [], political_impact: 25, topic_relevance: 22, title_zh: '阿联酋外交部就地区局势发表声明', summary_zh: '', confidence: 0.91, needs_second_review: false, reason: '阿联酋外交部是直接外交主体' }]
        : [{ id: 'n0', relevance: 'relevant', category: 'review', secondary_tags: [], political_impact: 18, topic_relevance: 15, title_zh: '阿联酋外交部就地区局势发表声明', summary_zh: '', confidence: 0.58, needs_second_review: true, reason: '需要复核外交主体' }];
      return new Response(JSON.stringify({ model: 'gpt-4.1-mini', usage: { prompt_tokens: 80, completion_tokens: 40 }, choices: [{ message: { content: JSON.stringify({ items }) } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const now = Date.parse('2026-12-24T12:00:00Z');
    const story = { id: 'review-1', title: 'UAE Foreign Ministry issues statement on regional tensions', originalTitle: 'UAE Foreign Ministry issues statement on regional tensions', translatedTitle: '阿联酋外交部就地区紧张局势发表声明', description: 'The UAE Ministry of Foreign Affairs issued an official statement on regional tensions and diplomatic efforts to reduce escalation.', source: 'WAM', mediaId: 'wam', sourceTier: 1, officialMedia: true, language: 'en', collections: ['uae'], themes: ['diplomacy'], publishedAt: new Date(now).toISOString(), url: 'https://example.com/review-statement' };
    await resetAiRunState(getAiConfig());
    const result = await applyAiNewsAnalysis([story], now);
    assert.equal(chatCalls, 2);
    assert.equal(result.secondReviewed, 1);
    assert.equal(result.accepted.length, 1);
    assert.equal(result.accepted[0].primaryCategoryId, 'diplomacy');
    assert.equal(result.accepted[0].classificationProvider, 'OpenAI 二次复核');
    assert.equal(result.manualReview.length, 0);
  } finally { globalThis.fetch = originalFetch; env.restore(); }
});

test('二次复核超过20条时不重复分流且每日用量字段同步', async () => {
  const env = withAiTestEnv();
  const originalFetch = globalThis.fetch;
  let chatCalls = 0;
  try {
    process.env.OPENAI_API_KEY = 'sk-test-batch24-key';
    process.env.UAE_MONITOR_AI_TEST_MODE = '1';
    delete process.env.AI_BASE_URL; delete process.env.AI_MODEL; delete process.env.GITHUB_TOKEN; delete process.env.UAE_MONITOR_DISABLE_AI;
    globalThis.fetch = async (url, options = {}) => {
      assert.match(String(url), /api\.openai\.com\/v1\/chat\/completions/);
      chatCalls += 1;
      const body = JSON.parse(options.body);
      const prompt = JSON.stringify(body.messages || []);
      const isSecond = prompt.includes('first_pass');
      const userMessage = (body.messages || []).find((message) => message.role === 'user');
      const payload = JSON.parse(userMessage.content);
      const items = (payload.items || []).map((entry) => isSecond
        ? { id: entry.id, relevance: 'relevant', category: 'diplomacy', secondary_tags: [], political_impact: 24, topic_relevance: 22, title_zh: '阿联酋外交部就地区局势发表声明', summary_zh: '', confidence: 0.92, needs_second_review: false, reason: '阿联酋外交部是直接外交主体' }
        : { id: entry.id, relevance: 'relevant', category: 'review', secondary_tags: [], political_impact: 18, topic_relevance: 15, title_zh: '阿联酋外交部就地区局势发表声明', summary_zh: '', confidence: 0.58, needs_second_review: true, reason: '需要复核外交主体' });
      return new Response(JSON.stringify({ model: 'gpt-4.1-mini', usage: { prompt_tokens: 90, completion_tokens: 45 }, choices: [{ message: { content: JSON.stringify({ items }) } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const now = Date.parse('2026-12-24T12:00:00Z');
    const stories = Array.from({ length: 24 }, (_, index) => ({
      id: 'review-batch-' + index,
      title: 'UAE Foreign Ministry issues statement on regional tensions ' + index,
      originalTitle: 'UAE Foreign Ministry issues statement on regional tensions ' + index,
      translatedTitle: '阿联酋外交部就地区紧张局势发表声明',
      description: 'The UAE Ministry of Foreign Affairs issued an official statement on regional tensions and diplomatic efforts to reduce escalation.',
      source: 'WAM', mediaId: 'wam', sourceTier: 1, officialMedia: true, language: 'en', collections: ['uae'], themes: ['diplomacy'],
      publishedAt: new Date(now).toISOString(), url: 'https://example.com/review-batch-' + index
    }));
    await resetAiRunState(getAiConfig());
    const result = await applyAiNewsAnalysis(stories, now);
    assert.equal(chatCalls, 6);
    assert.equal(result.secondReviewed, 24);
    assert.equal(result.accepted.length, 24);
    assert.equal(result.manualReview.length, 0);
    assert.equal(result.excluded.length, 0);
    assert.equal(new Set(result.accepted.map((item) => item.id)).size, 24);
    const stats = getAiRunStatsSnapshot();
    assert.equal(stats.calls, 6);
    assert.equal(stats.dailyCalls, 6);
    assert.equal(stats.byTask['news-classify'].calls, 2);
    assert.equal(stats.byTask['news-second-review'].calls, 4);
    assert.ok(stats.dailyEstimatedCostUsd > 0);
  } finally { globalThis.fetch = originalFetch; env.restore(); }
});

test('专业监测过滤交通天气节庆事故善后等低价值线索但保留重大安全与政策新闻', () => {
  const low = [
    'UAE revises speed limits on several federal roads from Dec 29 to reduce accidents',
    '22 delivery bikes impounded, 300 violations recorded in Dubai after RTA inspections',
    'UAE warns citizens in US states of expected rain and floods',
    'Under the patronage of the President, IDEX and NAVDEX 2027 exhibitions held in Abu Dhabi',
    'UAE New Year 2027: Families swap long drives for Etihad Rail journeys to Liwa',
    "Magnitude 3.2 earthquake hits Abu Dhabi's Al Sila; residents feel tremors",
    "Sharjah crash: World Star Holding's Dh1 million aid to cover hospital care, repatriation",
    'Hamdan bin Zayed sponsors seventh Al Dhafra Book Festival',
    'Abu Dhabi family forum concludes with vibrant activities',
    'Emirates NBD plans to take control of Dubai Islamic Bank through share swap',
    'Azizi plans to raise $900mln to fund project in Dubai South: Report',
    '阿布扎比紧急与危机管理中心参与全球风险管理对话',
    'BBC files UN appeal against Iran over military target designation',
    '阿布扎比警方推出人工智能交通创新大厅',
    '阿布扎比紧急与危机管理中心参与全球风险管理对话',
    'Abu Dhabi shares risk management experience in Rome',
    '阿联酋居民2026年失业后创业情况分析',
    '穆罕默德·本·扎耶德和穆罕默德·本·拉希德探望沙迦酋长健康'
  ];
  for (const title of low) assert.equal(isLowValue(title, ''), true, title);
  assert.equal(isLowValue('UAE strongly condemns bombing in Damascus that killed 3 people', ''), false);
  assert.equal(isLowValue('UAE President issues federal decree on national artificial intelligence strategy', ''), false);
});

test('跨语言同事件按事件指纹聚合，保留多来源链接并重算独立报道覆盖分', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const base = {
    summary: '', description: '', language: 'en', collections: ['uae'], themes: ['diplomacy'],
    publishedAt: new Date(now - 3600_000).toISOString(),
    score: 73,
    scoreBreakdown: { politicalImpact: 28, topicRelevance: 22, sourceAuthority: 15, independentCoverage: 0, timeliness: 8 }
  };
  const items = [
    { ...base, id: 'ceasefire-1', source: 'Emarat Al Youm', mediaId: 'emaratalyoum', sourceTier: 2, url: 'https://example.com/ceasefire-1', title: 'الإمارات ترحب بإعلان هدنة مؤقتة بين روسيا وأوكرانيا', originalTitle: 'الإمارات ترحب بإعلان هدنة مؤقتة بين روسيا وأوكرانيا', translatedTitle: '阿联酋欢迎俄乌暂时休战', eventKey: 'uae_welcome_russia_ukraine_ceasefire' },
    { ...base, id: 'ceasefire-2', source: 'Khaleej Times', mediaId: 'khaleej', sourceTier: 2, url: 'https://example.com/ceasefire-2', title: 'UAE welcomes temporary ceasefire between Russia and Ukraine', originalTitle: 'UAE welcomes temporary ceasefire between Russia and Ukraine', translatedTitle: '阿联酋欢迎俄罗斯与乌克兰临时停火', eventKey: 'uae_welcomes_russia_ukraine_ceasefire' },
    { ...base, id: 'ceasefire-3', source: 'WAM', mediaId: 'wam', sourceTier: 1, url: 'https://example.com/ceasefire-3', title: 'UAE welcomes announcement of temporary ceasefire between Russia, Ukraine', originalTitle: 'UAE welcomes announcement of temporary ceasefire between Russia, Ukraine', translatedTitle: '阿联酋欢迎俄乌临时停火', eventKey: 'uae_welcome_russia_ukraine_ceasefire' },
    { ...base, id: 'ceasefire-4', source: 'Gulf News', mediaId: 'gulfnews', sourceTier: 2, url: 'https://example.com/ceasefire-4', title: 'UAE welcomes temporary Russia-Ukraine ceasefire', originalTitle: 'UAE welcomes temporary Russia-Ukraine ceasefire', translatedTitle: '阿联酋欢迎俄乌临时停火', eventKey: 'uae_welcomes_russia_ukraine_ceasefire' }
  ];
  const merged = dedupeAnalyzedNews(items, now);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].links.length, 4);
  assert.equal(merged[0].sources.length, 4);
  assert.equal(merged[0].independentSourceCount, 4);
  assert.ok(merged[0].scoreBreakdown.independentCoverage > 0);
  assert.equal(eventKeysMatch('uae_condemn_damascus_bombing', 'uae_condemns_syria_bombing'), true);
  assert.equal(eventKeysMatch('uae_condemn_damascus_bombing', 'uae_condemn_tehran_bombing'), false);
  const distinctUrban = dedupeAnalyzedNews([
    { id: 'u1', source: 'Abu Dhabi Media Office', mediaId: 'abu-dhabi-media-office', sourceTier: 1, score: 60, publishedAt: new Date(now).toISOString(), url: 'https://example.com/u1', title: 'UAE President issues decree establishing Abu Dhabi Urban Planning Council', originalTitle: 'UAE President issues decree establishing Abu Dhabi Urban Planning Council', translatedTitle: '阿联酋总统颁布法令成立阿布扎比城市规划委员会', eventKey: 'uae_president_establish_abu_dhabi_urban_planning_council' },
    { id: 'u2', source: 'Abu Dhabi Media Office', mediaId: 'abu-dhabi-media-office', sourceTier: 1, score: 55, publishedAt: new Date(now).toISOString(), url: 'https://example.com/u2', title: 'Urban Planning and Permits Centre advances family-centred urban planning through 15 initiatives', originalTitle: 'Urban Planning and Permits Centre advances family-centred urban planning through 15 initiatives', translatedTitle: '城市规划与许可中心通过15项举措推进以人为本的城市规划', eventKey: 'abu_dhabi_urban_planning_centre_family_initiatives' }
  ], now);
  assert.equal(distinctUrban.length, 2);
  const actualUrban = dedupeMonitorNews([
    { id: 'au1', source: 'Abu Dhabi Media Office', mediaId: 'abu-dhabi-media-office', sourceTier: 1, publishedAt: new Date(now).toISOString(), url: 'https://example.com/au1', title: 'بصفته حاكماً لإمارة أبوظبي.. رئيس الدولة يُصدر مرسوماً أميرياً بإنشاء مجلس أبوظبي للتخطيط العمراني', originalTitle: 'بصفته حاكماً لإمارة أبوظبي.. رئيس الدولة يُصدر مرسوماً أميرياً بإنشاء مجلس أبوظبي للتخطيط العمراني', translatedTitle: '阿联酋总统发布法令成立阿布扎比城市规划委员会' },
    { id: 'au2', source: 'Abu Dhabi Media Office', mediaId: 'abu-dhabi-media-office', sourceTier: 1, publishedAt: new Date(now).toISOString(), url: 'https://example.com/au2', title: 'مركز التخطيط العمراني والتراخيص يضع احتياجات الأسرة في صميم القرارات التخطيطية من خلال محفظة تضم 15 مبادرة ومشروعاً', originalTitle: 'مركز التخطيط العمراني والتراخيص يضع احتياجات الأسرة في صميم القرارات التخطيطية من خلال محفظة تضم 15 مبادرة ومشروعاً', translatedTitle: '城市规划与许可中心通过15项举措推进以人为本的城市规划' }
  ]);
  assert.equal(actualUrban.length, 2);
});

test('低价值分类进入排除、缺时间进入时间待核验、高价值不确定才进入人工复核', async () => {
  const env = withAiTestEnv();
  const originalFetch = globalThis.fetch;
  let chatCalls = 0;
  try {
    process.env.OPENAI_API_KEY = 'sk-test-triage-key';
    process.env.UAE_MONITOR_AI_TEST_MODE = '1';
    delete process.env.AI_BASE_URL; delete process.env.AI_MODEL; delete process.env.GITHUB_TOKEN; delete process.env.UAE_MONITOR_DISABLE_AI;
    const specs = [
      { id: 'low', title: 'UAE is giving businesses more room to grow', source: 'Gulf News', mediaId: 'gulfnews', sourceTier: 2, officialMedia: false, publishedAt: '2026-12-24T09:00:00Z', impact: 8, relevance: 10 },
      { id: 'missing-time', title: 'About Abu Dhabi Media Office', source: 'Abu Dhabi Media Office', mediaId: 'abu-dhabi-media-office', sourceTier: 1, officialMedia: true, publishedAt: null, impact: 22, relevance: 18 },
      { id: 'high', title: 'UAE strategic investment in overseas energy project', source: 'WAM', mediaId: 'wam', sourceTier: 1, officialMedia: true, publishedAt: '2026-12-24T09:00:00Z', impact: 28, relevance: 22 }
    ];
    globalThis.fetch = async (url, options = {}) => {
      assert.match(String(url), /api\.openai\.com\/v1\/chat\/completions/);
      chatCalls += 1;
      const body = JSON.parse(options.body);
      const prompt = JSON.stringify(body.messages || []);
      const isSecond = prompt.includes('first_pass');
      const userMessage = (body.messages || []).find((message) => message.role === 'user');
      const payload = JSON.parse(userMessage.content);
      const items = (payload.items || []).map((entry) => {
        const spec = specs.find((item) => item.title === entry.title);
        return {
          id: entry.id, relevance: 'relevant', category: 'review', event_key: 'test_' + (spec?.id || 'item'), secondary_tags: [],
          political_impact: isSecond ? (spec?.impact || 0) : 16, topic_relevance: isSecond ? (spec?.relevance || 0) : 14,
          title_zh: '测试事件', summary_zh: '', confidence: isSecond ? 0.86 : 0.58,
          needs_second_review: !isSecond, reason: isSecond ? '复核后仍无法确认分类' : '需要复核'
        };
      });
      return new Response(JSON.stringify({ model: 'gpt-4.1-mini', usage: { prompt_tokens: 90, completion_tokens: 50 }, choices: [{ message: { content: JSON.stringify({ items }) } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const now = Date.parse('2026-12-24T12:00:00Z');
    const stories = specs.map((spec) => ({ ...spec, originalTitle: spec.title, translatedTitle: spec.title, description: '', language: 'en', collections: ['uae'], themes: ['economy'], publishedAt: spec.publishedAt, url: 'https://example.com/' + spec.id }));
    await resetAiRunState(getAiConfig());
    const result = await applyAiNewsAnalysis(stories, now);
    assert.equal(chatCalls, 2);
    assert.equal(result.secondReviewed, 3);
    assert.equal(result.excluded.length, 1);
    assert.equal(result.excluded[0].id, 'low');
    assert.equal(result.timeUnverified.length, 1);
    assert.equal(result.timeUnverified[0].id, 'missing-time');
    assert.equal(result.manualReview.length, 1);
    assert.equal(result.manualReview[0].id, 'high');
  } finally { globalThis.fetch = originalFetch; env.restore(); }
});

test('中文新闻摘要清理宗教套话并在80-150字内完整收束', () => {
  const text = '在阿联酋副总统兼总理、迪拜统治者谢赫·穆罕默德·本·拉希德·阿勒马克图姆殿下的夫人、阿联酋银行基金会董事会主席谢赫·欣德·本特·马克图姆·本·朱马·阿勒马克图姆殿下的指示和后续行动下，愿上帝保佑他。阿联酋食品银行宣布今年已分发3000万份餐食，覆盖全国多个社区，并计划继续扩大援助范围，为有需要的家庭提供基本生活保障，确保援助覆盖更多地区，以支持国家粮食安全与社会保障工作。';
  const summary = buildChineseNewsSummary(text, 80, 150);
  assert.equal(summary.includes('愿上帝'), false);
  assert.ok(summary.includes('食品银行'));
  assert.ok([...summary].length >= 80 && [...summary].length <= 150);
  assert.match(summary, /[。！？]$/);
  const long = '阿联酋总统发布一项涉及多个部门的国家战略政策，' + '推动经济、科技、教育、能源和社会治理领域的综合改革，'.repeat(12);
  const trimmed = buildChineseNewsSummary(long, 80, 150);
  assert.ok([...trimmed].length <= 150);
  assert.match(trimmed, /[。！？]$/);
});

test('战略性能源投资在正文受限时保留标题线索，普通房地产资讯不保留', () => {
  assert.equal(isRetainableTitleOnlyStory({ title: 'Abu Dhabi IRH to invest $1.25bn in Essar energy arm', translatedTitle: '阿布扎比IRH拟投资12.5亿美元于Essar能源部门', sourceTier: 2, score: 50 }), true);
  assert.equal(isRetainableTitleOnlyStory({ title: 'Al Ghurair bets on Dubai South low-density living', translatedTitle: 'Al Ghair押注迪拜南部低密度生活模式', sourceTier: 2, score: 50 }), false);
});

test('前端 querySelector 引用的页面节点均存在于 index.html', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const ids = [...app.matchAll(/querySelector\('#([^']+)'\)/g)].map((match) => match[1]);
  assert.ok(ids.length > 0);
  for (const id of ids) assert.ok(html.includes(`id="${id}"`), `index.html 缺少 #${id}`);
  assert.ok(html.includes('id="coverage-gap-count"'));
  assert.ok(html.includes('id="coverage-gap-list"'));
});
