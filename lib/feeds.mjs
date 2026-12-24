const BING_BASE = 'https://www.bing.com/news/search?format=RSS';
const bing = (query, mkt = 'en-AE', setlang = '') => `${BING_BASE}&mkt=${mkt}${setlang ? `&setlang=${setlang}` : ''}&q=${encodeURIComponent(query)}`;

const ARABIC_SITES = '(site:alittihad.ae OR site:alkhaleej.ae OR site:albayan.ae OR site:alwatan.ae OR site:emaratalyoum.com OR site:al-ain.com OR site:skynewsarabia.com OR site:24.ae OR site:alroeya.com OR site:wam.ae OR site:mofa.gov.ae)';
const ENGLISH_LOCAL_SITES = '(site:thenationalnews.com OR site:gulfnews.com OR site:khaleejtimes.com OR site:arabianbusiness.com OR site:zawya.com OR site:dubaieye1038.com)';
const OFFICIAL_SITES = '(site:wam.ae OR site:u.ae OR site:mofa.gov.ae OR site:mediaoffice.abudhabi OR site:dm.gov.ae OR site:dubai.gov.ae OR site:sharjah.ae OR site:ajman.ae OR site:rak.ae OR site:fujairah.ae OR site:abudhabi.ae)';
const INTERNATIONAL_SITES = '(site:reuters.com OR site:apnews.com OR site:afp.com OR site:bbc.com OR site:cnn.com OR site:sky.com OR site:aljazeera.com OR site:theguardian.com OR site:bloomberg.com OR site:ft.com OR site:nytimes.com OR site:washingtonpost.com)';
const REGIONAL_SITES = '(site:arabnews.com OR site:asharqalawsat.com OR site:middleeasteye.net OR site:newarab.com)';
const COMMENTARY_EN_SITES = '(site:thenationalnews.com OR site:gulfnews.com OR site:khaleejtimes.com)';
const COMMENTARY_AR_SITES = '(site:alittihad.ae OR site:alkhaleej.ae OR site:albayan.ae OR site:alwatan.ae OR site:emaratalyoum.com OR site:al-ain.com OR site:skynewsarabia.com OR site:24.ae OR site:alroeya.com)';

// 阿语独立关键词体系：按内政、外交、涉华、国际热点分组，供 Bing News 阿语检索和回归测试复用。
export const ARABIC_KEYWORD_GROUPS = Object.freeze({
  domestic: Object.freeze(['رئيس الدولة', 'مجلس الوزراء', 'مرسوم', 'قانون', 'تشريع', 'تعيينات', 'السياسة الداخلية', 'الأمن الوطني']),
  diplomacy: Object.freeze(['وزارة الخارجية', 'عبدالله بن زايد', 'العلاقات الثنائية', 'زيارة رسمية', 'مباحثات', 'بيان', 'شراكة استراتيجية', 'السياسة الخارجية']),
  china: Object.freeze(['الصين', 'بكين', 'شي جين بينغ', 'العلاقات الصينية الإماراتية', 'العلاقات الصينية العربية', 'الحزام والطريق']),
  hotspot: Object.freeze(['أمن الخليج', 'مضيق هرمز', 'الشرق الأوسط', 'إيران', 'أمن الطاقة', 'الأمن الإقليمي', 'العلاقات الدولية'])
});

const orKeywords = (terms) => `(${terms.join(' OR ')})`;

export const MONITOR_FEEDS = Object.freeze([
  // 官方 RSS / 公开列表
  { id: 'bbc-middle-east', name: 'BBC News', url: 'https://feeds.bbci.co.uk/news/world/middle_east/rss.xml', mode: 'global', discovery: '官方 RSS', trusted: true },
  { id: 'al-jazeera', name: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml', mode: 'global', discovery: '官方 RSS', trusted: true },
  { id: 'sky-news', name: 'Sky News', url: 'https://feeds.skynews.com/feeds/rss/world.xml', mode: 'global', discovery: '官方 RSS', trusted: true },
  { id: 'the-guardian', name: 'The Guardian', url: 'https://www.theguardian.com/world/rss', mode: 'global', discovery: '官方 RSS', trusted: true },
  { id: 'guardian-china', name: 'The Guardian China', url: 'https://www.theguardian.com/world/china/rss', mode: 'china', language: 'en', discovery: '官方 RSS', trusted: true },
  { id: 'arab-news', name: 'Arab News', url: 'https://www.arabnews.com/rss.xml', mode: 'global', discovery: '官方 RSS', trusted: true },
  { id: 'khaleej-times', name: 'Khaleej Times', url: 'https://www.khaleejtimes.com/api/v1/collections/uae.rss', mode: 'uae', alwaysUae: true, language: 'en', discovery: '官方 RSS', trusted: true },
  { id: 'skynewsarabia-rss', name: 'Sky News Arabia', url: 'https://www.skynewsarabia.com/rss.xml', mode: 'global', language: 'ar', discovery: '官方 RSS', trusted: true },
  { id: 'alwatan-rss', name: 'Al Watan', url: 'https://alwatan.ae/feed', mode: 'global', language: 'ar', discovery: '官方 RSS', trusted: true },
  { id: 'newsnow-uae', name: 'NewsNow UAE', type: 'html', url: 'https://www.newsnow.co.uk/h/World+News/Middle+East/United+Arab+Emirates', mode: 'uae', alwaysUae: true, discovery: '公开聚合页', trusted: false },

  // Bing News 公开 RSS：覆盖无官方 RSS 的媒体，只用于发现原始链接。
  { id: 'bing-official', name: 'WAM / UAE 官方机构', url: bing(`${OFFICIAL_SITES} (UAE OR Emirates OR agreement OR policy OR initiative OR China OR الإمارات OR قرار OR قانون)`), mode: 'global', discovery: 'Bing News RSS', trusted: false, allowOfficial: true },
  { id: 'bing-english-local', name: '阿联酋英文媒体', url: bing(`${ENGLISH_LOCAL_SITES} (UAE OR Dubai OR "Abu Dhabi" OR government OR economy OR policy OR security OR China)`), mode: 'global', discovery: 'Bing News RSS', trusted: false },
  { id: 'bing-arabic-wide', name: '阿联酋阿语媒体', url: bing(`${ARABIC_SITES} (الإمارات OR دبي OR أبوظبي OR الاتحاد)`, 'ar-AE', 'ar'), mode: 'global', language: 'ar', discovery: 'Bing News RSS', trusted: false },
  { id: 'bing-arabic-domestic', name: '阿语内政', url: bing(`${ARABIC_SITES} ${orKeywords(ARABIC_KEYWORD_GROUPS.domestic)}`, 'ar-AE', 'ar'), mode: 'global', language: 'ar', discovery: 'Bing News RSS', trusted: false },
  { id: 'bing-arabic-diplomacy', name: '阿语外交', url: bing(`${ARABIC_SITES} ${orKeywords(ARABIC_KEYWORD_GROUPS.diplomacy)}`, 'ar-AE', 'ar'), mode: 'global', language: 'ar', discovery: 'Bing News RSS', trusted: false },
  { id: 'bing-arabic-china', name: '阿语涉华', url: bing(`${ARABIC_SITES} ${orKeywords(ARABIC_KEYWORD_GROUPS.china)}`, 'ar-AE', 'ar'), mode: 'global', language: 'ar', discovery: 'Bing News RSS', trusted: false },
  { id: 'bing-arabic-hotspot', name: '阿语国际热点', url: bing(`${ARABIC_SITES} ${orKeywords(ARABIC_KEYWORD_GROUPS.hotspot)}`, 'ar-AE', 'ar'), mode: 'global', language: 'ar', discovery: 'Bing News RSS', trusted: false },
  { id: 'bing-uae-hotspot', name: 'UAE 国际热点', url: bing('(UAE OR Dubai OR "Abu Dhabi" OR Emirates) (Houthi OR Iran OR Israel OR Gaza OR missile OR drone OR "Red Sea" OR shipping OR oil OR energy OR LNG OR Hormuz)'), mode: 'hotspot', discovery: 'Bing News RSS', trusted: false },
  { id: 'bing-reuters-china', name: 'Reuters China', url: bing('site:reuters.com (China OR Chinese OR Beijing OR "Xi Jinping" OR Taiwan OR Huawei)'), mode: 'china', language: 'en', discovery: 'Bing News RSS', trusted: false },
  { id: 'bing-china-foreign', name: '外媒涉华', url: bing(`${INTERNATIONAL_SITES} (China OR Chinese OR Beijing OR "Xi Jinping" OR Taiwan OR Huawei OR "Belt and Road")`), mode: 'china', language: 'en', discovery: 'Bing News RSS', trusted: false },
  { id: 'bing-regional', name: '地区主流媒体', url: bing(`${REGIONAL_SITES} (UAE OR Emirates OR Dubai OR "Abu Dhabi" OR China OR Chinese OR Gulf OR Iran OR energy OR security)`), mode: 'global', discovery: 'Bing News RSS', trusted: false },

  // 评论文章发现任务：仅检索阿联酋本地官方与主流媒体。
  { id: 'bing-commentary-en', name: 'UAE 英文评论', url: bing(`${COMMENTARY_EN_SITES} (opinion OR editorial OR commentary OR analysis)`), mode: 'commentary', language: 'en', discovery: 'Bing News RSS', trusted: false },
  { id: 'bing-commentary-ar', name: 'UAE 阿语评论', url: bing(`${COMMENTARY_AR_SITES} (رأي OR افتتاحية OR تحليلات OR مقالات OR "وجهات نظر" OR "كتاب وآراء")`, 'ar-AE', 'ar'), mode: 'commentary', language: 'ar', discovery: 'Bing News RSS', trusted: false },
  { id: 'bing-commentary-china-en', name: 'UAE 涉华评论（英文）', url: bing(`${COMMENTARY_EN_SITES} (China OR Chinese OR Beijing OR Huawei OR "Belt and Road") (opinion OR editorial OR commentary OR analysis)`), mode: 'commentary', language: 'en', discovery: 'Bing News RSS', trusted: false },
  { id: 'bing-commentary-china-ar', name: 'UAE 涉华评论（阿语）', url: bing(`${COMMENTARY_AR_SITES} (الصين OR بكين OR "شي جين بينغ" OR "الحزام والطريق") (رأي OR افتتاحية OR تحليلات OR مقالات)`, 'ar-AE', 'ar'), mode: 'commentary', language: 'ar', discovery: 'Bing News RSS', trusted: false }
]);
