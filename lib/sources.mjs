// 媒体来源库：每家媒体记录官网、新闻/评论栏目、RSS、站点地图、正文抽取与日期解析配置。
// 所有 URL 均于 2026-12-24 做过公开可访问性复核；失效入口不会写入配置。
const DEFAULT_EXTRACTION = 'JSON-LD articleBody > article/main > paragraph fallback; strip nav, ads, related, newsletter, editor notes';
const DEFAULT_DATE_PARSING = 'JSON-LD datePublished > meta article:published_time > time[datetime] > RSS pubDate > 阿语日期解析';
const source = (config) => Object.freeze({
  home: `https://${config.domain}/`,
  newsUrl: `https://${config.domain}/`,
  opinionUrl: null,
  rss: null,
  sitemapUrl: null,
  extractionRules: DEFAULT_EXTRACTION,
  dateParsingRules: DEFAULT_DATE_PARSING,
  siteStatus: null,
  direct: false,
  directNote: null,
  officialPortal: false,
  alwaysUae: false,
  discovery: 'Bing News site query',
  verifiedAt: '2026-12-24',
  ...config
});

// 只有阿联酋官方媒体与本地主流媒体可进入“阿联酋媒体评论”，Arab News、Al Jazeera 等不得进入。
export const COMMENTARY_MEDIA_IDS = new Set([
  'wam',
  'thenational', 'gulfnews', 'khaleej', 'alittihad', 'alkhaleej', 'albayan', 'alwatan',
  'emaratalyoum', 'alainnews', 'skynewsarabia', '24ae', 'alroeya'
]);

export const SOURCE_LIBRARY = Object.freeze([
  // 阿联酋联邦官方机构
  source({ id: 'wam', name: 'WAM', domain: 'wam.ae', pattern: /wam\.ae|emirates news agency|وكالة أنباء الإمارات|\bwam\b/i, tier: 1, official: true, language: 'en/ar', newsUrl: 'https://www.wam.ae/en/news', sitemapUrl: 'https://www.wam.ae/sitemap.xml', direct: true, alwaysUae: true, siteStatus: 200, bingAuditItems: 12, discovery: '栏目页/站点地图 + Bing News 补充' }),
  source({ id: 'uae-gov', name: 'UAE Government', domain: 'u.ae', pattern: /u\.ae|uae government|حكومة الإمارات/i, tier: 1, official: true, language: 'en/ar', newsUrl: 'https://u.ae/en', direct: true, officialPortal: true, alwaysUae: true, siteStatus: 200, bingAuditItems: 0, discovery: '官方门户 + Bing News 补充' }),
  source({ id: 'mofa', name: 'UAE MOFA', domain: 'mofa.gov.ae', pattern: /mofa\.gov\.ae|ministry of foreign affairs|وزارة الخارجية/i, tier: 1, official: true, language: 'en/ar', newsUrl: 'https://www.mofa.gov.ae/en/Media-Center/News', sitemapUrl: 'https://www.mofa.gov.ae/sitemap.xml', direct: true, officialPortal: true, alwaysUae: true, siteStatus: 200, bingAuditItems: 12, discovery: '官方新闻栏目/站点地图 + Bing News 补充' }),
  source({ id: 'abu-dhabi-media-office', name: 'Abu Dhabi Media Office', domain: 'mediaoffice.abudhabi', pattern: /media office|mediaoffice\.abudhabi|مكتب أبوظبي للإعلام/i, tier: 1, official: true, language: 'en/ar', direct: true, officialPortal: true, alwaysUae: true, bingAuditItems: 12 }),
  source({ id: 'dubai-media-office', name: 'Dubai Media Office', domain: 'dm.gov.ae', pattern: /dubai media office|dm\.gov\.ae|المكتب الإعلامي لحكومة دبي/i, tier: 1, official: true, language: 'en/ar', direct: true, officialPortal: true, alwaysUae: true, bingAuditItems: 0 }),
  source({ id: 'dm-gov', name: 'Dubai Government', domain: 'dubai.gov.ae', pattern: /dubai government|حكومة دبي|dubai\.gov\.ae/i, tier: 1, official: true, language: 'en/ar', direct: false, officialPortal: true, alwaysUae: true, bingAuditItems: 0, discovery: 'Bing News site query（官网 TLS 被重置，跳过直接抓取）', directNote: '2026-12-24 实测官网直接连接 TLS 被重置，保留 Bing News 索引发现' }),

  // 各酋长国政府官方网站（均已验证首页可达）
  source({ id: 'sharjah-gov', name: 'Sharjah Government', domain: 'sharjah.ae', pattern: /sharjah\.ae|حكومة الشارقة|sharjah government/i, tier: 1, official: true, language: 'en/ar', direct: true, officialPortal: true, alwaysUae: true, siteStatus: 200, bingAuditItems: 0, discovery: '官方门户 + Bing News 补充' }),
  source({ id: 'ajman-gov', name: 'Ajman Government', domain: 'ajman.ae', pattern: /ajman\.ae|حكومة عجمان|ajman government/i, tier: 1, official: true, language: 'en/ar', direct: true, officialPortal: true, alwaysUae: true, siteStatus: 200, bingAuditItems: 0, discovery: '官方门户 + Bing News 补充' }),
  source({ id: 'rak-gov', name: 'Ras Al Khaimah Government', domain: 'rak.ae', pattern: /rak\.ae|حكومة رأس الخيمة|ras al khaimah government/i, tier: 1, official: true, language: 'en/ar', direct: true, officialPortal: true, alwaysUae: true, siteStatus: 200, bingAuditItems: 0, discovery: '官方门户 + Bing News 补充' }),
  source({ id: 'fujairah-gov', name: 'Fujairah Government', domain: 'fujairah.ae', pattern: /fujairah\.ae|حكومة الفجيرة|fujairah government/i, tier: 1, official: true, language: 'ar/en', direct: true, officialPortal: true, alwaysUae: true, siteStatus: 200, bingAuditItems: 0, discovery: '官方门户 + Bing News 补充' }),
  source({ id: 'abudhabi-gov', name: 'Abu Dhabi Government', domain: 'abudhabi.ae', pattern: /abudhabi\.ae|حكومة أبوظبي|abu dhabi government/i, tier: 1, official: true, language: 'en/ar', direct: false, officialPortal: true, alwaysUae: true, siteStatus: null, bingAuditItems: 0, discovery: 'Bing News site query（官网响应头超限，跳过直接抓取）', directNote: '2026-12-24 实测官网响应头超过 Node fetch 限制，保留 Bing News 索引发现' }),

  // 阿联酋本地英文媒体
  source({ id: 'thenational', name: 'The National', domain: 'thenationalnews.com', pattern: /the national|thenationalnews/i, tier: 2, language: 'en', newsUrl: 'https://www.thenationalnews.com/news/', opinionUrl: 'https://www.thenationalnews.com/opinion/', sitemapUrl: 'https://www.thenationalnews.com/sitemap.xml', direct: true, bingAuditItems: 12 }),
  source({ id: 'gulfnews', name: 'Gulf News', domain: 'gulfnews.com', pattern: /gulf news/i, tier: 2, language: 'en', newsUrl: 'https://gulfnews.com/uae', opinionUrl: 'https://gulfnews.com/opinion', sitemapUrl: 'https://gulfnews.com/sitemap.xml', direct: true, bingAuditItems: 12 }),
  source({ id: 'khaleej', name: 'Khaleej Times', domain: 'khaleejtimes.com', pattern: /khaleej times/i, tier: 2, language: 'en', rss: 'https://www.khaleejtimes.com/api/v1/collections/uae.rss', newsUrl: 'https://www.khaleejtimes.com/uae', opinionUrl: 'https://www.khaleejtimes.com/opinion', bingAuditItems: 12, discovery: '官方 RSS + Bing News 补充' }),
  source({ id: 'arabianbusiness', name: 'Arabian Business', domain: 'arabianbusiness.com', pattern: /arabian business/i, tier: 3, language: 'en', bingAuditItems: 12 }),
  source({ id: 'zawya', name: 'Zawya', domain: 'zawya.com', pattern: /\bzawya\b/i, tier: 3, language: 'en', sitemapUrl: 'https://www.zawya.com/sitemap.xml', direct: true, bingAuditItems: 12 }),
  source({ id: 'dubaieye', name: 'Dubai Eye', domain: 'dubaieye1038.com', pattern: /dubai eye/i, tier: 3, language: 'en', direct: true, bingAuditItems: 12 }),

  // 阿联酋本地阿拉伯语媒体
  source({ id: 'alittihad', name: 'Al Ittihad', domain: 'alittihad.ae', pattern: /al ittihad|الاتحاد/i, tier: 2, language: 'ar', newsUrl: 'https://www.alittihad.ae/news', opinionUrl: 'https://www.alittihad.ae/opinion', direct: true, bingAuditItems: 0 }),
  source({ id: 'alkhaleej', name: 'Al Khaleej', domain: 'alkhaleej.ae', pattern: /al khaleej|صحيفة الخليج|الخليج/i, tier: 2, language: 'ar', newsUrl: 'https://www.alkhaleej.ae/', opinionUrl: 'https://www.alkhaleej.ae/%D8%B1%D8%A3%D9%8A', direct: true, bingAuditItems: 12 }),
  source({ id: 'albayan', name: 'Al Bayan', domain: 'albayan.ae', pattern: /al bayan|البيان/i, tier: 2, language: 'ar', newsUrl: 'https://www.albayan.ae', opinionUrl: 'https://www.albayan.ae/opinions', sitemapUrl: 'https://www.albayan.ae/sitemap.xml', direct: true, bingAuditItems: 12 }),
  source({ id: 'alwatan', name: 'Al Watan', domain: 'alwatan.ae', pattern: /al watan|الوطن/i, tier: 2, language: 'ar', rss: 'https://alwatan.ae/feed', newsUrl: 'https://www.alwatan.ae/', sitemapUrl: 'https://www.alwatan.ae/sitemap.xml', bingAuditItems: 12, discovery: '官方 RSS + 站点地图 + Bing News 补充' }),
  source({ id: 'emaratalyoum', name: 'Emarat Al Youm', domain: 'emaratalyoum.com', pattern: /emarat al youm|الإمارات اليوم/i, tier: 2, language: 'ar', newsUrl: 'https://www.emaratalyoum.com', opinionUrl: 'https://www.emaratalyoum.com/opinion', direct: true, bingAuditItems: 12 }),
  source({ id: 'alainnews', name: 'Al Ain News', domain: 'al-ain.com', pattern: /al-ain\.com|alainnews\.com|al ain news|العين الإخبارية/i, tier: 2, language: 'ar', newsUrl: 'https://al-ain.com/', opinionUrl: 'https://al-ain.com/opinion/', direct: true, bingAuditItems: 0 }),
  source({ id: 'skynewsarabia', name: 'Sky News Arabia', domain: 'skynewsarabia.com', pattern: /sky news arabia|سكاي نيوز عربية/i, tier: 2, language: 'ar', rss: 'https://www.skynewsarabia.com/rss.xml', newsUrl: 'https://www.skynewsarabia.com', bingAuditItems: 12, discovery: '官方 RSS + Bing News 补充' }),
  source({ id: '24ae', name: '24.ae', domain: '24.ae', pattern: /24\.ae|24 الإخباري|24 news/i, tier: 2, language: 'ar', newsUrl: 'https://24.ae', sitemapUrl: 'https://24.ae/sitemap.xml', direct: true, bingAuditItems: 12 }),
  source({ id: 'alroeya', name: 'Al Roeya', domain: 'alroeya.com', pattern: /al roeya|الرؤية/i, tier: 2, language: 'ar', newsUrl: 'https://www.alroeya.com', direct: true, bingAuditItems: 0 }),

  // 国际通讯社与主流媒体
  source({ id: 'reuters', name: 'Reuters', domain: 'reuters.com', pattern: /reuters/i, tier: 1, wire: true, language: 'en', bingAuditItems: 12 }),
  source({ id: 'ap', name: 'Associated Press', domain: 'apnews.com', pattern: /associated press|\bap news\b/i, tier: 1, wire: true, language: 'en', bingAuditItems: 12 }),
  source({ id: 'afp', name: 'AFP', domain: 'afp.com', pattern: /agence france|\bafp\b/i, tier: 1, wire: true, language: 'en', bingAuditItems: 12 }),
  source({ id: 'bbc', name: 'BBC News', domain: 'bbc.com', pattern: /\bbbc\b/i, tier: 2, language: 'en', rss: 'https://feeds.bbci.co.uk/news/world/middle_east/rss.xml', newsUrl: 'https://www.bbc.com/news/world', bingAuditItems: 12, discovery: '官方 RSS + Bing News 补充' }),
  source({ id: 'cnn', name: 'CNN', domain: 'cnn.com', pattern: /\bcnn\b/i, tier: 2, language: 'en', bingAuditItems: 12 }),
  source({ id: 'sky', name: 'Sky News', domain: 'sky.com', pattern: /sky news/i, tier: 2, language: 'en', rss: 'https://feeds.skynews.com/feeds/rss/world.xml', newsUrl: 'https://news.sky.com/world', bingAuditItems: 12, discovery: '官方 RSS + Bing News 补充' }),
  source({ id: 'aljazeera', name: 'Al Jazeera', domain: 'aljazeera.com', pattern: /al jazeera|الجزيرة/i, tier: 2, language: 'en/ar', rss: 'https://www.aljazeera.com/xml/rss/all.xml', newsUrl: 'https://www.aljazeera.com/', bingAuditItems: 12, discovery: '官方 RSS + Bing News 补充' }),
  source({ id: 'guardian', name: 'The Guardian', domain: 'theguardian.com', pattern: /the guardian|\bguardian\b/i, tier: 2, language: 'en', rss: 'https://www.theguardian.com/world/rss', newsUrl: 'https://www.theguardian.com/world', bingAuditItems: 12, discovery: '官方 RSS + Bing News 补充' }),
  source({ id: 'bloomberg', name: 'Bloomberg', domain: 'bloomberg.com', pattern: /bloomberg/i, tier: 2, language: 'en', bingAuditItems: 12 }),
  source({ id: 'ft', name: 'Financial Times', domain: 'ft.com', pattern: /financial times/i, tier: 2, language: 'en', bingAuditItems: 11 }),
  source({ id: 'nyt', name: 'The New York Times', domain: 'nytimes.com', pattern: /new york times/i, tier: 2, language: 'en', bingAuditItems: 12 }),
  source({ id: 'wapo', name: 'The Washington Post', domain: 'washingtonpost.com', pattern: /washington post/i, tier: 2, language: 'en', bingAuditItems: 12 }),

  // 地区与国际媒体：可用于普通国际新闻，但不属于阿联酋媒体评论
  source({ id: 'arabnews', name: 'Arab News', domain: 'arabnews.com', pattern: /arab news/i, tier: 2, language: 'en', rss: 'https://www.arabnews.com/rss.xml', newsUrl: 'https://www.arabnews.com/', bingAuditItems: 12, discovery: '官方 RSS + Bing News 补充' }),
  source({ id: 'asharq', name: 'Asharq Al-Awsat', domain: 'asharqalawsat.com', pattern: /asharq al-awsat|الشرق الأوسط/i, tier: 3, language: 'ar', bingAuditItems: 0 }),
  source({ id: 'middleeasteye', name: 'Middle East Eye', domain: 'middleeasteye.net', pattern: /middle east eye/i, tier: 3, language: 'en', bingAuditItems: 12 }),
  source({ id: 'newarab', name: 'The New Arab', domain: 'newarab.com', pattern: /the new arab|newarab/i, tier: 3, language: 'en/ar', bingAuditItems: 12 })
]);
