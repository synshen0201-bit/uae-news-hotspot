import test from 'node:test';
import assert from 'node:assert/strict';
import { isUaeRelated, parseNewsNowItems, parseRssItems } from '../server.mjs';
import { assignMonitorCategory, isAdvancingCommentary, isLowValue, isOfficialRetentionStory, scoreStory, selectOpinionSentences, titleSimilarity } from '../lib/monitor.mjs';
import { COMMENTARY_MEDIA_IDS, SOURCE_LIBRARY } from '../lib/sources.mjs';

const bbcFeed = {
  id: 'bbc-middle-east',
  name: 'BBC News',
  requireUaeMatch: true
};

test('识别标题中的阿联酋关键词', () => {
  assert.equal(isUaeRelated('Dubai announces a new transport plan'), true);
  assert.equal(isUaeRelated('الإمارات تعلن مبادرة جديدة'), true);
  assert.equal(isUaeRelated('Saudi Arabia hosts regional summit'), false);
});

test('只保留与阿联酋相关的 RSS 条目并解析基础字段', () => {
  const xml = `<?xml version="1.0"?>
    <rss version="2.0"><channel>
      <item>
        <title>UAE launches new technology programme</title>
        <link>https://example.com/uae-story?source=rss&amp;id=1</link>
        <pubDate>Sun, 20 Sep 2026 12:30:00 GMT</pubDate>
        <description><![CDATA[The programme is based in <b>Abu Dhabi</b>.]]></description>
      </item>
      <item>
        <title>Regional summit opens in Riyadh</title>
        <link>https://example.com/other-story</link>
        <pubDate>Sun, 20 Sep 2026 11:00:00 GMT</pubDate>
        <description>Leaders met in Saudi Arabia.</description>
      </item>
    </channel></rss>`;

  const items = parseRssItems(xml, bbcFeed, '2026-09-20T13:00:00.000Z');

  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'UAE launches new technology programme');
  assert.equal(items[0].url, 'https://example.com/uae-story?source=rss&id=1');
  assert.equal(items[0].source, 'BBC News');
  assert.equal(items[0].publishedAt, '2026-09-20T12:30:00.000Z');
  assert.equal('summary' in items[0], false);
});

test('专属阿联酋 feed 不需要再次做关键词过滤', () => {
  const xml = `<rss><channel><item>
    <title>Community event brings residents together</title>
    <link>https://example.com/local-event</link>
    <pubDate>Sun, 20 Sep 2026 10:00:00 GMT</pubDate>
  </item></channel></rss>`;

  const items = parseRssItems(xml, { id: 'khaleej-times', name: 'Khaleej Times', requireUaeMatch: false }, '2026-09-20T10:30:00.000Z');
  assert.equal(items.length, 1);
});

test('清理 Google News 标题中的来源后缀', () => {
  const xml = `<rss><channel><item>
    <title>UAE energy company expands production - reuters.com</title>
    <link>https://news.google.com/rss/articles/example</link>
    <pubDate>Sun, 20 Sep 2026 09:00:00 GMT</pubDate>
  </item></channel></rss>`;

  const items = parseRssItems(xml, {
    id: 'reuters-google',
    name: 'Reuters',
    requireUaeMatch: false,
    titleCleanup: /\s+-\s+reuters\.com\s*$/i
  }, '2026-09-20T09:30:00.000Z');

  assert.equal(items[0].title, 'UAE energy company expands production');
});

test('解析 NewsNow 公开 HTML 新闻列表', () => {
  const html = `
    <div class="hl " data-id="1324881556">
      <span class="f f_LB" c="LB"></span>
      <div class="hl__inner">
        <a class="hll" href="https://c.newsnow.co.uk/A/1324881556?-15565:1965" target="_blank" rel="nofollow">Dubai unveils new transport plan</a>
        <span class="meta"><span class="src src-part" data-pub="EXAMPLE">Example News<i class="fas fa-cog"></i></span><span class="time" data-time="1789914495">15:28</span></span>
        <span class="favtags"></span>
      </div>
    </div>`;

  const items = parseNewsNowItems(html, { id: 'newsnow-uae', name: 'NewsNow' }, '2026-09-20T14:29:00.000Z');
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Dubai unveils new transport plan');
  assert.equal(items[0].source, 'Example News');
  assert.equal(items[0].publishedAt, '2026-09-20T14:28:15.000Z');
});



test('解析 Bing News 跳转参数中的原始媒体链接和来源', () => {
  const xml = `<rss><channel><item>
    <title>UAE announces policy update</title>
    <link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=https%3A%2F%2Fwww.reuters.com%2Fworld%2Fuae-policy-2026-12-24%2F&amp;c=1</link>
    <News:Source>Reuters</News:Source>
    <pubDate>Sun, 20 Sep 2026 12:30:00 GMT</pubDate>
  </item></channel></rss>`;
  const items = parseRssItems(xml, { id: 'bing-reuters', name: 'Reuters UAE', requireUaeMatch: false }, '2026-09-20T13:00:00.000Z');
  assert.equal(items.length, 1);
  assert.equal(items[0].url, 'https://www.reuters.com/world/uae-policy-2026-12-24/');
  assert.equal(items[0].source, 'Reuters');
});

test('过滤低价值新闻并允许单源快讯', () => {
  assert.equal(isLowValue("Dubai's Global Village changes festive drone show timings", ''), true);
  assert.equal(isLowValue('India IPO fully subscribed amid defence demand', ''), true);
  assert.equal(isLowValue('UAE government announces new investment policy', ''), false);
});

test('跨语言事件相似度可以识别同一事件', () => {
  const left = { title: 'UAE and China sign trade agreement', description: '', translatedTitle: '阿联酋与中国签署贸易协议' };
  const right = { title: 'الإمارات والصين توقعان اتفاقية تجارية', description: '', translatedTitle: '阿联酋与中国签署贸易协议' };
  const similarity = titleSimilarity(`${left.title} ${left.translatedTitle}`, `${right.title} ${right.translatedTitle}`);
  assert.ok(similarity > 0.3);
});


test('四分类强制规则与待复核池', () => {
  const usChina = assignMonitorCategory({ originalTitle: 'US and China agree to extend trade truce', translatedTitle: '中美同意延长贸易休战', description: '', themes: ['china'], collections: ['china'] });
  assert.equal(usChina.categoryId, 'foreign_china');

  const iranDomestic = assignMonitorCategory({ originalTitle: 'Iran military conducts missile exercise', translatedTitle: '伊朗军方举行导弹演习', description: '', themes: ['security'], collections: ['hotspot'] });
  assert.equal(iranDomestic.categoryId, 'review');

  const mofa = assignMonitorCategory({ originalTitle: 'UAE Ministry of Foreign Affairs issues statement on regional escalation', translatedTitle: '阿联酋外交部就地区局势升级发表声明', description: '', themes: ['diplomacy'], collections: ['uae'] });
  assert.equal(mofa.categoryId, 'diplomacy');

  const bilateral = assignMonitorCategory({ originalTitle: 'UAE and China sign strategic partnership agreement', translatedTitle: '阿联酋与中国签署战略伙伴协议', description: '', themes: ['diplomacy'], collections: ['china'] });
  assert.equal(bilateral.categoryId, 'diplomacy');
  assert.ok(bilateral.secondaryTags.includes('涉华'));

  const overseas = assignMonitorCategory({ originalTitle: 'ADNOC to invest in India LNG project', translatedTitle: 'ADNOC投资印度液化天然气项目', description: '', themes: ['economy'], collections: ['uae'] });
  assert.equal(overseas.categoryId, 'international_hotspot');
});

test('来源库覆盖至少 30 家且评论仅限阿联酋媒体', () => {
  assert.ok(SOURCE_LIBRARY.length >= 30);
  assert.ok(SOURCE_LIBRARY.filter((source) => String(source.language).includes('ar')).length >= 10);
  assert.equal(COMMENTARY_MEDIA_IDS.has('gulfnews'), true);
  assert.equal(COMMENTARY_MEDIA_IDS.has('albayan'), true);
  assert.equal(COMMENTARY_MEDIA_IDS.has('arabnews'), false);
  assert.equal(COMMENTARY_MEDIA_IDS.has('aljazeera'), false);
});

test('评论全文筛选区分政治经济分析与生活文化文章', () => {
  assert.equal(isAdvancingCommentary({ originalTitle: 'UAE corporate law reform and economic strategy' }, 'The government policy reforms legislation, investment, regulation, economic development and corporate governance. The strategy supports national development.'), true);
  assert.equal(isAdvancingCommentary({ originalTitle: 'A winter travel diary' }, 'My holiday memories, favorite food and fashion in a beautiful city. Travel tips for a weekend trip.'), false);
});

test('阿语观点句优先选择核心判断而不是开头经历', () => {
  const body = 'كنت في طريقي إلى المدينة في رحلة شخصية طويلة. يجب على الحكومة تبني سياسة خارجية متوازنة لأن الأمن الإقليمي يتطلب تعاونا دوليا. أرى أن الاستثمار في الطاقة ضرورة استراتيجية. ويجب تعزيز العلاقات الدولية لحماية المصالح الوطنية. وينبغي أن تركز السياسة على السلام والتنمية.';
  const sentences = selectOpinionSentences(body);
  assert.ok(sentences.length >= 2);
  assert.equal(sentences.some((sentence) => sentence.includes('كنت في طريقي')), false);
  assert.ok(sentences.some((sentence) => /يجب|أرى|ينبغي|الأمن|السياسة/.test(sentence)));
});

test('重要官方单源新闻不会因交叉报道为零而被遗漏', () => {
  const now = Date.now();
  const story = {
    title: 'UAE Ministry of Foreign Affairs issues statement on Gulf security',
    originalTitle: 'UAE Ministry of Foreign Affairs issues statement on Gulf security',
    translatedTitle: '阿联酋外交部就海湾安全发表声明',
    description: 'The UAE Foreign Ministry issued an official statement on regional security and diplomatic efforts.',
    sourceTier: 1,
    officialMedia: true,
    independentSourceCount: 1,
    collections: ['uae'],
    themes: ['diplomacy', 'security'],
    primaryCategoryId: 'diplomacy',
    publishedAt: new Date(now).toISOString()
  };
  const scored = scoreStory(story, now);
  assert.equal(scored.breakdown.independentCoverage, 0);
  assert.equal(isOfficialRetentionStory({ ...story, scoreBreakdown: scored.breakdown }), true);
});
