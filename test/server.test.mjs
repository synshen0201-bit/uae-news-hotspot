import test from 'node:test';
import assert from 'node:assert/strict';
import { isUaeRelated, parseNewsNowItems, parseRssItems } from '../server.mjs';
import { assignMonitorCategory, isLowValue, titleSimilarity } from '../lib/monitor.mjs';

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


test('新闻只归入三个互斥栏目', () => {
  assert.equal(assignMonitorCategory({ translatedTitle: '中美贸易谈判取得进展', themes: ['china'], collections: ['china'] }), 'china');
  assert.equal(assignMonitorCategory({ translatedTitle: '阿联酋谴责伊朗对卡塔尔油轮的袭击', themes: ['security'], collections: ['hotspot'] }), 'diplomacy');
  assert.equal(assignMonitorCategory({ translatedTitle: '阿联酋总统颁布新的大学法', themes: ['politics'], collections: ['uae'] }), 'domestic');
});
