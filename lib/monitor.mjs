import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  fetchSource,
  parseRssItems,
  parseNewsNowItems,
  cleanText,
  normalizeDate,
  translateItems,
  readTranslationCache,
  saveTranslationCache,
  translationKey,
  requestTranslation,
  readHistory,
  saveHistory,
  dubaiDateKey,
  isUaeRelated,
  isChinaRelatedText
} from '../server.mjs';

const __filename = fileURLToPath(import.meta.url);
const ROOT_DIR = path.resolve(path.dirname(__filename), '..');
const CACHE_DIR = path.join(ROOT_DIR, '.cache');
const MONITOR_CACHE_FILE = path.join(CACHE_DIR, 'monitor-feeds.json');
const ARTICLE_CACHE_FILE = path.join(CACHE_DIR, 'monitor-articles.json');
const FEED_CACHE_TTL_MS = 10 * 60 * 1000;
const ARTICLE_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const ARTICLE_TIMEOUT_MS = 15 * 1000;
const FEED_CONCURRENCY = 4;
const ARTICLE_CONCURRENCY = 3;
const MAX_NEWS = 30;
const MAX_COMMENTARY = 8;
const NEWS_BODY_MIN_LENGTH = 260;
const COMMENTARY_BODY_MIN_LENGTH = 650;
const NEWS_MAX_AGE_HOURS = 48;
const COMMENTARY_PRIORITY_AGE_HOURS = 24;
const COMMENTARY_MAX_AGE_HOURS = 72;
const BING_BASE = 'https://www.bing.com/news/search?format=RSS';

const MONITOR_FEEDS = Object.freeze([
  { id: 'bbc-middle-east', name: 'BBC News', url: 'https://feeds.bbci.co.uk/news/world/middle_east/rss.xml', mode: 'global', discovery: '官方 RSS', trusted: true },
  { id: 'al-jazeera', name: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml', mode: 'global', discovery: '官方 RSS', trusted: true },
  { id: 'sky-news', name: 'Sky News', url: 'https://feeds.skynews.com/feeds/rss/world.xml', mode: 'global', discovery: '官方 RSS', trusted: true },
  { id: 'the-guardian', name: 'The Guardian', url: 'https://www.theguardian.com/world/rss', mode: 'global', discovery: '官方 RSS', trusted: true },
  { id: 'guardian-china', name: 'The Guardian', url: 'https://www.theguardian.com/world/china/rss', mode: 'china', discovery: '官方 RSS', trusted: true },
  { id: 'arab-news', name: 'Arab News', url: 'https://www.arabnews.com/rss.xml', mode: 'global', discovery: '官方 RSS', trusted: true },
  { id: 'khaleej-times', name: 'Khaleej Times', url: 'https://www.khaleejtimes.com/api/v1/collections/uae.rss', mode: 'uae', alwaysUae: true, discovery: '官方 RSS', trusted: true },
  { id: 'newsnow-uae', name: 'NewsNow', type: 'html', url: 'https://www.newsnow.co.uk/h/World+News/Middle+East/United+Arab+Emirates', mode: 'uae', alwaysUae: true, discovery: '公开聚合页', trusted: false },
  { id: 'bing-wam-official', name: 'WAM / UAE 官方', url: `${BING_BASE}&mkt=en-AE&q=${encodeURIComponent('(site:wam.ae OR site:u.ae OR site:mofa.gov.ae OR site:mediaoffice.abudhabi OR site:dm.gov.ae) (UAE OR Emirates OR agreement OR policy OR initiative OR China)')}`, mode: 'global', discovery: 'Bing News RSS', trusted: false, allowOfficial: true },
  { id: 'bing-reuters-uae', name: 'Reuters UAE', url: `${BING_BASE}&mkt=en-AE&q=${encodeURIComponent('site:reuters.com (UAE OR "United Arab Emirates" OR Dubai OR "Abu Dhabi")')}`, mode: 'uae', discovery: 'Bing News RSS', trusted: false },
  { id: 'bing-uae-hotspot', name: 'UAE 国际热点', url: `${BING_BASE}&mkt=en-AE&q=${encodeURIComponent('(UAE OR Dubai OR "Abu Dhabi" OR Emirates) (Houthi OR Iran OR Israel OR Gaza OR missile OR drone OR "Red Sea" OR shipping OR oil OR energy OR LNG OR Hormuz)')}`, mode: 'hotspot', discovery: 'Bing News RSS', trusted: false },
  { id: 'bing-reuters-china', name: 'Reuters 涉华', url: BING_BASE + '&mkt=en-AE&q=' + encodeURIComponent('site:reuters.com (China OR Chinese OR Beijing OR "Xi Jinping" OR Taiwan OR Huawei)'), mode: 'china', language: 'en', discovery: 'Bing News RSS', trusted: false },
  { id: 'bing-china-foreign', name: '外媒涉华', url: `${BING_BASE}&mkt=en-AE&q=${encodeURIComponent('(site:reuters.com OR site:bbc.com OR site:cnn.com OR site:apnews.com OR site:aljazeera.com OR site:theguardian.com OR site:sky.com OR site:nytimes.com OR site:washingtonpost.com OR site:bloomberg.com OR site:ft.com) (China OR Chinese OR Beijing OR "Xi Jinping" OR Taiwan OR Huawei)')}`, mode: 'china', language: 'en', discovery: 'Bing News RSS', trusted: false },
  { id: 'bing-commentary-en', name: '英文评论发现', url: `${BING_BASE}&mkt=en-AE&q=${encodeURIComponent('(site:thenationalnews.com OR site:gulfnews.com OR site:khaleejtimes.com OR site:arabnews.com OR site:alarabiya.net) (opinion OR editorial OR commentary OR analysis)')}`, mode: 'commentary', language: 'en', discovery: 'Bing News RSS', trusted: false },
  { id: 'bing-commentary-ar', name: '阿语评论发现', url: `${BING_BASE}&mkt=ar-AE&setlang=ar&q=${encodeURIComponent('(site:albayan.ae OR site:alittihad.ae OR site:alkhaleej.ae OR site:emaratalyoum.com OR site:alainnews.com) (رأي OR افتتاحية OR تحليلات OR مقالات)')}`, mode: 'commentary', language: 'ar', discovery: 'Bing News RSS', trusted: false },
  { id: 'bing-commentary-china', name: '涉华评论发现', url: `${BING_BASE}&mkt=en-AE&q=${encodeURIComponent('(site:thenationalnews.com OR site:gulfnews.com OR site:khaleejtimes.com OR site:arabnews.com OR site:albayan.ae OR site:alittihad.ae OR site:alkhaleej.ae) (China OR Chinese OR Beijing OR Huawei OR "Belt and Road" OR الصين OR بكين) (opinion OR editorial OR commentary OR analysis OR رأي OR افتتاحية OR تحليلات)')}`, mode: 'commentary', discovery: 'Bing News RSS', trusted: false }
]);

const MEDIA_WHITELIST = Object.freeze([
  { id: 'wam', name: 'WAM', pattern: /wam\.ae|emirates news agency|وكالة أنباء الإمارات|\bwam\b/i, tier: 1, official: true, language: 'en' },
  { id: 'uae-gov', name: 'UAE Government', pattern: /u\.ae|uae government|حكومة الإمارات/i, tier: 1, official: true, language: 'en' },
  { id: 'mofa', name: 'UAE MOFA', pattern: /mofa\.gov\.ae|ministry of foreign affairs/i, tier: 1, official: true, language: 'en' },
  { id: 'reuters', name: 'Reuters', pattern: /reuters/i, tier: 1, wire: true, language: 'en' },
  { id: 'ap', name: 'Associated Press', pattern: /associated press|\bap news\b/i, tier: 1, wire: true, language: 'en' },
  { id: 'afp', name: 'AFP', pattern: /agence france|afp/i, tier: 1, wire: true, language: 'en' },
  { id: 'bbc', name: 'BBC News', pattern: /\bbbc\b/i, tier: 2, language: 'en' },
  { id: 'sky', name: 'Sky News', pattern: /sky news/i, tier: 2, language: 'en' },
  { id: 'aljazeera', name: 'Al Jazeera', pattern: /al jazeera|الجزيرة/i, tier: 2, language: 'ar' },
  { id: 'guardian', name: 'The Guardian', pattern: /the guardian|\bguardian\b/i, tier: 2, language: 'en' },
  { id: 'cnn', name: 'CNN', pattern: /\bcnn\b/i, tier: 2, language: 'en' },
  { id: 'bloomberg', name: 'Bloomberg', pattern: /bloomberg/i, tier: 2, language: 'en' },
  { id: 'ft', name: 'Financial Times', pattern: /financial times/i, tier: 2, language: 'en' },
  { id: 'nyt', name: 'The New York Times', pattern: /new york times/i, tier: 2, language: 'en' },
  { id: 'wapo', name: 'The Washington Post', pattern: /washington post/i, tier: 2, language: 'en' },
  { id: 'national', name: 'The National', pattern: /the national|thenationalnews/i, tier: 2, language: 'en' },
  { id: 'gulfnews', name: 'Gulf News', pattern: /gulf news/i, tier: 2, language: 'en' },
  { id: 'khaleej', name: 'Khaleej Times', pattern: /khaleej times/i, tier: 2, language: 'en' },
  { id: 'arabnews', name: 'Arab News', pattern: /arab news/i, tier: 2, language: 'en' },
  { id: 'albayan', name: 'Al Bayan', pattern: /al bayan|البيان/i, tier: 2, language: 'ar' },
  { id: 'alittihad', name: 'Al Ittihad', pattern: /al ittihad|الاتحاد/i, tier: 2, language: 'ar' },
  { id: 'alkhaleej', name: 'Al Khaleej', pattern: /al khaleej|صحيفة الخليج|الخليج/i, tier: 2, language: 'ar' },
  { id: 'emaratalyoum', name: 'Emarat Al Youm', pattern: /emarat al youm|الإمارات اليوم/i, tier: 2, language: 'ar' },
  { id: 'alainnews', name: 'Al Ain News', pattern: /al ain news|العين الإخبارية/i, tier: 2, language: 'ar' },
  { id: 'alarabiya', name: 'Al Arabiya', pattern: /al arabiya|العربية/i, tier: 2, language: 'ar' },
  { id: 'asharq', name: 'Asharq Al-Awsat', pattern: /asharq al-awsat|الشرق الأوسط/i, tier: 3, language: 'ar' }
]);

const EXCLUDED_MEDIA_PATTERN = /xinhua|新华社|新华网|china daily|中国日报|cgtn|china global television|global times|环球时报|people'?s daily|人民日报|people\.com\.cn|cctv|央视|chinanews|中国新闻网|ecns|china\.org|scmp|south china morning post|南华早报|china media group|中央广播电视总台|chinadaily|haiwainet|china\.com\.cn/i;

export const LOW_VALUE_PATTERNS = [
  /initial public offering|\bipo\b|shares (?:rise|fall|jump|slip|gain)|stock market|quarterly (?:profit|earnings)|profit rises|market rally/i,
  /commuters|metro station|transport station|tunnel project|road safety|truck crash|vehicle crash/i,
  /马拉松|金牌|银牌|铜牌|体育赛事|学校假期|寒假活动|庆祝活动|午宴|无人机表演|地铁|通勤|隧道|道路安全|卡车事故|IPO|股票市场/gi,  /global village|drone show|holiday show|show timings|light show|book festival|festival opens|festival guide|celebration guide/i,
  /luncheon|make-a-wish|charity run|fun run|seriously ill kids|critically ill children|golden hope|flagbearer|gala dinner|celebrates|victory|championship|endurance|medal|olympic|asian games|muaythai|fight night|marathon|wish marathon/i,
  /school (?:winter )?break|winter break activities|holiday activities|family fun guide|how to keep.*busy/i,
  /traffic diversions?|traffic alert|road closure|road diversion|intersection|new tunnel|metro (?:delay|station opening)|commuters will help plan/i,
  /creator (?:event|content) guidelines|influencer.*guidelines/i,  /global village|drone show|fireworks|holiday show|show timings|event timings|light show|theme park|attraction guide/i,
  /gold price|exchange rate today|fuel price|weekend guide|things to do|where to eat|new menu|hotel deal|flight deal/i,
  /celebrity|entertainment|box office|k-pop|music concert|concert|singer|actress|actor|fashion|runway|red carpet|film festival|movie review/i,
  /shopping|discount|deal|sale|promo|promotion|voucher|coupon|mall offer|brand launch|product launch/i,
  /lottery|raffle|lucky draw|prize draw/i,
  /weather (?:forecast|tomorrow|update)|temperature|humidity|fog|rain forecast|temperature drops?/i,
  /traffic alert|road closure|traffic delay|accident causes delays|metro delay|bus route/i,
  /recipe|restaurant review|food guide|horoscope|dating|viral dance|meme/i,
  /football|cricket|tennis|basketball|match report|league cup|transfer news|sports? results/i,
  /festival guide|celebration guide|how to celebrate|eid timings|ramadan timings|public holiday guide|family fun guide/i,
  /娱乐|明星|演唱会|购物|折扣|促销|彩票|天气预报|交通管制|交通事故|菜谱|星座|足球|板球|赛事|节庆活动|家庭娱乐/i
];

export const LOW_VALUE_OVERRIDE_PATTERN = /government|president|prime minister|minister|policy|law|regulation|parliament|election|sanction|war|attack|ceasefire|treaty|agreement|summit|diplomatic|foreign ministry|military operation|national security|emergency|crisis|tariff|export control|government policy|national strategy/i;

const HIGH_IMPACT_KEYWORDS = [
  'president', 'government', 'policy', 'law', 'regulation', 'parliament', 'election', 'sanction',
  'war', 'attack', 'missile', 'drone', 'ceasefire', 'treaty', 'agreement', 'summit', 'diplomatic',
  'foreign minister', 'foreign ministry', 'bilateral', 'security', 'defence', 'defense', 'military',
  'energy security', 'oil supply', 'shipping', 'red sea', 'strait of hormuz', 'central bank', 'gdp',
  'investment', 'trade agreement', 'tariff', 'export control', 'semiconductor', 'artificial intelligence',
  'emergency', 'crisis', 'sovereign', 'sanctions', 'major public event', 'national security',
  'رئيس', 'حكومة', 'سياسة', 'قانون', 'اتفاقية', 'قمة', 'دبلوماسي', 'أمن', 'دفاع', 'هجوم', 'صاروخ',
  'اقتصاد', 'استثمار', 'تجارة', 'طاقة', 'الصين', 'أمريكا', 'إيران', 'إسرائيل',
  '政府', '总统', '总理', '政策', '法律', '议会', '选举', '制裁', '战争', '袭击', '导弹', '停火',
  '条约', '协议', '峰会', '外交', '安全', '国防', '军事', '能源安全', '航运', '央行', '贸易', '关税'
];

const HOTSPOT_KEYWORDS = [
  'houthi', 'iran', 'israel', 'gaza', 'red sea', 'strait of hormuz', 'hormuz', 'missile', 'drone',
  'shipping', 'maritime', 'oil', 'lng', 'gas', 'energy security', 'pipeline', 'refinery', 'opec',
  'saudi', 'gulf', 'yemen', 'iraq', 'syria', 'lebanon', 'hezbollah', 'united states', 'china', 'russia',
  'ukraine', 'tariff', 'sanctions', 'semiconductor', 'artificial intelligence', 'trade route',
  'الحوثي', 'إيران', 'إسرائيل', 'غزة', 'البحر الأحمر', 'هرمز', 'صاروخ', 'مسيرة', 'نفط', 'غاز',
  'الطاقة', 'السعودية', 'الخليج', 'اليمن', 'الصين', 'أمريكا', 'روسيا', 'أوكرانيا',
  '胡塞', '伊朗', '以色列', '加沙', '红海', '霍尔木兹', '导弹', '无人机', '航运', '石油', '天然气',
  '能源安全', '沙特', '海湾', '也门', '中国', '美国', '俄罗斯', '乌克兰', '关税', '制裁'
];

const CHINA_TOPIC_KEYWORDS = [
  'china', 'chinese', 'beijing', 'xi jinping', 'taiwan', 'hong kong', 'huawei', 'alibaba', 'tencent',
  'byd', 'sinopec', 'cnpc', 'belt and road', 'renminbi', 'yuan', 'tariff', 'export control', 'semiconductor',
  'الصين', 'الصينية', 'بكين', 'شي جين بينغ', 'تايوان', 'هونغ كونغ', 'هواوي', 'طريق الحرير',
  '中国', '中方', '北京', '习近平', '台湾', '香港', '华为', '一带一路', '人民币', '关税', '出口管制'
];

const ARABIC_PATTERN = /[\u0600-\u06ff]/;
const CHINESE_PATTERN = /[\u3400-\u9fff]/;
const WIRE_MEDIA = new Set(['reuters', 'ap', 'afp']);

let memoryFeedCache = null;
let memoryArticleCache = null;

function detectLanguage(text = '') {
  if (CHINESE_PATTERN.test(text)) return 'zh';
  if (ARABIC_PATTERN.test(text)) return 'ar';
  return 'en';
}

function languageLabel(language) {
  return language === 'ar' ? '阿拉伯语' : language === 'zh' ? '中文' : '英语';
}

function normalizeText(text = '') {
  return cleanText(text).toLocaleLowerCase('en-US');
}

function includesAny(text, keywords) {
  const normalized = ` ${normalizeText(text)} `;
  return keywords.filter((keyword) => normalized.includes(keyword.toLowerCase()));
}

export function isLowValue(title, description = '') {
  const combined = cleanText(`${title} ${description}`);
  const lowValue = LOW_VALUE_PATTERNS.some((pattern) => pattern.test(combined));
  if (!lowValue) return false;
  return !LOW_VALUE_OVERRIDE_PATTERN.test(title);
}

function isChinaTopic(text) {
  return isChinaRelatedText(text) || includesAny(text, CHINA_TOPIC_KEYWORDS).length > 0;
}

function isHotspotTopic(text) {
  return includesAny(text, HOTSPOT_KEYWORDS).length > 0;
}

function hasUaeRelation(title, description = '', feed = {}) {
  if (feed.alwaysUae || feed.mode === 'uae') return true;
  return isUaeRelated(`${title} ${description}`);
}

function hasNewProgress(title, description = '') {
  return /announc|approv|sign|launch|agree|resum|expand|suspend|sanction|deploy|begin|start|unveil|new phase|update|confirm|reject|warn|order|decision|meeting|talks|agreement|أعلن|وقّع|اتفاق|قرار|إطلاق|تعليق|عقوبات|中国|宣布|签署|启动|批准|制裁|协议|会谈/i.test(`${title} ${description}`);
}

export function matchWhitelistedMedia(source, url) {
  const haystack = `${source || ''} ${url || ''}`;
  return MEDIA_WHITELIST.find((media) => media.pattern.test(haystack)) || null;
}

function isExcludedMedia(source, url, title = '', description = '') {
  const haystack = `${source || ''} ${url || ''}`;
  if (EXCLUDED_MEDIA_PATTERN.test(haystack)) return true;
  if (/(?:reprint|reposted|via xinhua|according to xinhua|转自新华社|转载新华社)/i.test(`${title} ${description}`)) return true;
  return false;
}

function getSourceTier(media, feed) {
  if (media) return media.tier;
  if (feed?.trusted) return 2;
  return 4;
}

function isWireMedia(media) {
  return Boolean(media && WIRE_MEDIA.has(media.id));
}

function assignCollections(item, feed) {
  const combined = `${item.title} ${item.description || ''}`;
  const collections = new Set();
  const china = isChinaTopic(combined);
  const hotspot = isHotspotTopic(combined);
  const uae = hasUaeRelation(item.title, item.description, feed);

  if (feed.mode === 'commentary') return [];

  if (feed.mode === 'china') {
    if (china) collections.add('china');
  } else if (feed.mode === 'hotspot') {
    if (uae && hotspot) collections.add('hotspot');
    else if (hotspot && /(?:UAE|Dubai|Abu Dhabi|Emirates|Gulf|Red Sea|Hormuz|الإمارات|دبي|أبوظبي|الخليج)/i.test(combined)) collections.add('hotspot');
  } else if (feed.mode === 'uae') {
    if (uae) collections.add(china && /(?:China|Chinese|Beijing|Huawei|الصين|中国|北京)/i.test(combined) ? 'china' : 'uae');
  } else {
    if (uae) collections.add('uae');
    else if (china) collections.add('china');
    else if (hotspot && /(?:UAE|Dubai|Abu Dhabi|Emirates|Hormuz|Red Sea|Gulf states|Gulf allies|Gulf shipping|Gulf oil|Gulf energy|الإمارات|دبي|أبوظبي)/i.test(combined)) collections.add('hotspot');
  }

  return [...collections];
}

function classifyThemes(title, description = '', collections = []) {
  const text = normalizeText(`${title} ${description}`);
  const themes = new Set();
  if (collections.includes('china') || includesAny(text, CHINA_TOPIC_KEYWORDS).length) themes.add('china');
  if (/(?:president|government|policy|law|regulation|parliament|election|ministry|court|public|society|community|health|education|housing|labour|labor|visa|population|municipality|government|حكومة|رئيس|سياسة|قانون|مجتمع|政府|政策|社会)/i.test(text)) themes.add('politics');
  if (/(?:diplomatic|diplomacy|foreign minister|foreign ministry|ambassador|embassy|bilateral|summit|treaty|agreement|talks|cooperation|united nations|brics|g20|arab league|gcc|دبلوماسي|اتفاق|قمة|سفير|外交|峰会|协议)/i.test(text)) themes.add('diplomacy');
  if (/(?:economy|economic|trade|business|market|investment|oil|gas|energy|lng|opec|adnoc|airline|aviation|port|shipping|logistics|finance|bank|dirham|gdp|tariff|central bank|economy|اقتصاد|تجارة|استثمار|طاقة|نفط|经济|贸易|投资|能源)/i.test(text)) themes.add('economy');
  if (/(?:artificial intelligence|\bai\b|technology|digital|data centre|data center|cyber|satellite|space|robot|innovation|telecom|semiconductor|chip|cloud|quantum|g42|هواوي|ذكاء اصطناعي|تكنولوجيا|科技|人工智能|芯片|数字)/i.test(text)) themes.add('technology');
  if (/(?:military|defence|defense|armed forces|army|navy|air force|missile|drone|war|attack|conflict|houthi|ceasefire|sanction|red sea|hormuz|security|عسكري|دفاع|صاروخ|هجوم|أمن|军事|防务|导弹|袭击|安全)/i.test(text)) themes.add('security');
  if (/(?:society|social|community|health|education|housing|labour|labor|visa|population|municipality|public services|مجتمع|صحة|تعليم|社会|民生|教育|医疗)/i.test(text)) themes.add('society');
  if (collections.includes('hotspot')) themes.add('international');
  if (!themes.size) themes.add('politics');
  return [...themes];
}

function computeIndependentSourceCount(story) {
  const links = story.links || [];
  if (!links.length) return 1;
  const mediaIds = new Set(links.map((link) => link.mediaId || link.source));
  if (!links.some((link) => link.isWire)) return mediaIds.size;
  const nonWireTitles = links.filter((link) => !link.isWire);
  let independentNonWire = 0;
  for (const link of nonWireTitles) {
    const similarity = titleSimilarity(link.title || story.title, story.title);
    if (similarity < 0.86) independentNonWire += 1;
  }
  return 1 + independentNonWire;
}

function scorePoliticalImpact(story) {
  const text = `${story.title} ${story.description || ''}`;
  const highMatches = HIGH_IMPACT_KEYWORDS.filter((keyword) => normalizeText(text).includes(keyword.toLowerCase()));
  const themes = story.themes || [];
  const base = 7;
  const highScore = Math.min(18, highMatches.length * 4.5);
  const breadthScore = Math.min(10, themes.length * 3);
  return Math.max(0, Math.min(35, Math.round(base + highScore + breadthScore)));
}

function scoreTopicRelevance(story) {
  const text = normalizeText(`${story.title} ${story.description || ''}`);
  const collections = story.collections || [];
  let score = 0;

  if (collections.includes('uae')) score += /uae|united arab emirates|dubai|abu dhabi|emirates|الإمارات|دبي|أبوظبي/.test(text) ? 15 : 9;
  if (collections.includes('china')) {
    score += isChinaTopic(text) ? 15 : 8;
    if (/(?:politics|diplomacy|economy|trade|tariff|technology|chip|semiconductor|artificial intelligence|international relations|الصين|中国)/i.test(text)) score += 10;
  }
  if (collections.includes('hotspot')) {
    score += 10;
    if (includesAny(text, HOTSPOT_KEYWORDS).length >= 2) score += 8;
    if (/(?:UAE|Dubai|Abu Dhabi|Emirates|Gulf|shipping|oil|energy|Hormuz|Red Sea|الإمارات|الخليج)/i.test(text)) score += 7;
  }
  if (story.kind === 'commentary') score += 22;
  return Math.max(0, Math.min(25, Math.round(score)));
}

function scoreSourceAuthority(story) {
  const tier = story.sourceTier || 4;
  if (tier === 1) return 15;
  if (tier === 2) return 12;
  if (tier === 3) return 8;
  return 4;
}

function scoreIndependentCoverage(story) {
  const count = story.independentSourceCount || 1;
  if (count <= 1) return 0;
  if (count === 2) return 5;
  if (count === 3) return 10;
  return 15;
}

function scoreTimeliness(publishedAt, now = Date.now(), hasProgress = false) {
  const timestamp = Date.parse(publishedAt || '');
  if (!Number.isFinite(timestamp)) return 1;
  const ageHours = Math.max(0, (now - timestamp) / 3_600_000);
  if (ageHours <= 6) return 10;
  if (ageHours <= 12) return 8;
  if (ageHours <= 24) return 6;
  if (ageHours <= 48) return hasProgress ? 4 : 2;
  if (ageHours <= 72) return hasProgress ? 2 : 0;
  return 0;
}

function scoreStory(story, now = Date.now()) {
  const hasProgress = hasNewProgress(story.title, story.description || '');
  const breakdown = {
    politicalImpact: scorePoliticalImpact(story),
    topicRelevance: scoreTopicRelevance(story),
    sourceAuthority: scoreSourceAuthority(story),
    independentCoverage: scoreIndependentCoverage(story),
    timeliness: scoreTimeliness(story.publishedAt, now, hasProgress)
  };
  const score = Math.min(100, Object.values(breakdown).reduce((sum, value) => sum + value, 0));
  return { score, breakdown };
}

function emptyFeedCache() {
  return { version: 1, updatedAt: null, items: {}, sources: {} };
}

async function readFeedCache() {
  if (memoryFeedCache) return memoryFeedCache;
  try {
    memoryFeedCache = JSON.parse(await readFile(MONITOR_CACHE_FILE, 'utf8'));
  } catch {
    memoryFeedCache = emptyFeedCache();
  }
  return memoryFeedCache;
}

async function saveFeedCache(cache) {
  memoryFeedCache = cache;
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(MONITOR_CACHE_FILE, JSON.stringify(cache), 'utf8');
}

function safeDecodeUrl(url) {
  try { return decodeURIComponent(url); } catch { return url; }
}

function classifyCommentaryUrl(item) {
  const decoded = normalizeText(safeDecodeUrl(item.url));
  const pathname = (() => { try { return normalizeText(safeDecodeUrl(new URL(item.url).pathname)); } catch { return decoded; } })();
  const text = normalizeText(`${item.title} ${item.description || ''}`);
  const combined = `${pathname} ${text}`;

  if (/(?:^|\/)(?:editorial|editorials|افتتاحية|افتتاحيات)(?:\/|$)|社论/.test(combined)) return 'editorial';
  if (/(?:^|\/)(?:opinion|opinions|op-ed|commentary|column|columns|رأي|آراء|مقالات|مقال)(?:\/|$)|评论|专栏/.test(combined)) return 'opinion';
  if (/(?:^|\/)(?:analysis|analyse|analyses|تحليل|تحليلات)(?:\/|$)|分析/.test(combined)) return 'analysis';
  return null;
}

async function parseFeedForMonitor(feed, fetchedAt) {
  const raw = await fetchSource(feed);
  const parsed = feed.type === 'html'
    ? parseNewsNowItems(raw, feed, fetchedAt)
    : parseRssItems(raw, feed, fetchedAt);
  const accepted = [];
  const now = Date.parse(fetchedAt);

  for (const item of parsed) {
    const description = cleanText(item.description || '');
    if (isLowValue(item.title, description)) continue;
    if (isExcludedMedia(item.source, item.url, item.title, description)) continue;

    const media = matchWhitelistedMedia(item.source, item.url);
    if (!media && !feed.trusted) continue;
    const mediaInfo = media || { id: feed.id, name: feed.name, tier: 2, language: detectLanguage(item.title) };
    const articleType = feed.mode === 'commentary' ? classifyCommentaryUrl(item) : null;
    if (feed.mode === 'commentary' && !articleType) continue;

    const collections = feed.mode === 'commentary' ? ['commentary'] : assignCollections({ ...item, description }, feed);
    if (!collections.length) continue;

    const publishedTimestamp = Date.parse(item.publishedAt || '');
    const ageHours = Number.isFinite(publishedTimestamp) ? (now - publishedTimestamp) / 3_600_000 : 999;
    if (feed.mode === 'commentary' && ageHours > COMMENTARY_MAX_AGE_HOURS) continue;
    if (feed.mode !== 'commentary' && ageHours > NEWS_MAX_AGE_HOURS) continue;

    const language = detectLanguage(`${item.title} ${description}`);
    accepted.push({
      ...item,
      description,
      source: mediaInfo.name,
      mediaId: mediaInfo.id,
      sourceTier: getSourceTier(mediaInfo, feed),
      isWire: isWireMedia(mediaInfo),
      officialMedia: Boolean(mediaInfo.official),
      language,
      collections,
      themes: classifyThemes(item.title, description, collections),
      articleType,
      commentaryFeedLanguage: feed.language || null,
      feedId: feed.id,
      feedRank: item.feedRank ?? 0
    });
  }

  return accepted;
}

async function loadMonitorFeeds({ force = false } = {}) {
  const cached = await readFeedCache();
  if (!force && cached.updatedAt && Date.now() - Date.parse(cached.updatedAt) < FEED_CACHE_TTL_MS) return cached;

  const next = { version: 1, updatedAt: new Date().toISOString(), items: { ...cached.items }, sources: { ...cached.sources } };
  for (let index = 0; index < MONITOR_FEEDS.length; index += FEED_CONCURRENCY) {
    const batch = MONITOR_FEEDS.slice(index, index + FEED_CONCURRENCY);
    await Promise.all(batch.map(async (feed) => {
      try {
        const fetchedAt = new Date().toISOString();
        const items = await parseFeedForMonitor(feed, fetchedAt);
        next.items[feed.id] = items;
        next.sources[feed.id] = {
          id: feed.id,
          name: feed.name,
          discovery: feed.discovery,
          ok: true,
          stale: false,
          error: null,
          itemCount: items.length,
          lastSuccessAt: fetchedAt
        };
      } catch (error) {
        next.items[feed.id] = cached.items?.[feed.id] || [];
        next.sources[feed.id] = {
          id: feed.id,
          name: feed.name,
          discovery: feed.discovery,
          ok: false,
          stale: next.items[feed.id].length > 0,
          error: error?.name === 'TimeoutError' ? '请求超时' : (error?.message || '抓取失败'),
          itemCount: next.items[feed.id].length,
          lastSuccessAt: cached.sources?.[feed.id]?.lastSuccessAt || null
        };
      }
    }));
    if (index + FEED_CONCURRENCY < MONITOR_FEEDS.length) await new Promise((resolve) => setTimeout(resolve, 180));
  }

  await saveFeedCache(next);
  return next;
}

function emptyArticleCache() {
  return { version: 1, entries: {} };
}

async function readArticleCache() {
  if (memoryArticleCache) return memoryArticleCache;
  try {
    memoryArticleCache = JSON.parse(await readFile(ARTICLE_CACHE_FILE, 'utf8'));
  } catch {
    memoryArticleCache = emptyArticleCache();
  }
  return memoryArticleCache;
}

async function saveArticleCache(cache) {
  memoryArticleCache = cache;
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(ARTICLE_CACHE_FILE, JSON.stringify(cache), 'utf8');
}

function getMetaContent(html, key) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const first = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`, 'i'));
  if (first) return first[1];
  const second = html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`, 'i'));
  return second ? second[1] : '';
}

function findJsonLdArticle(value) {
  if (!value || typeof value !== 'object') return null;
  if (Array.isArray(value)) {
    for (const entry of value) {
      const found = findJsonLdArticle(entry);
      if (found) return found;
    }
    return null;
  }
  const type = Array.isArray(value['@type']) ? value['@type'].join(' ') : String(value['@type'] || '');
  if (/NewsArticle|Article|OpinionNewsArticle|ReportageNewsArticle/i.test(type)) return value;
  if (value['@graph']) return findJsonLdArticle(value['@graph']);
  return null;
}

function normalizeAuthorValue(value) {
  if (!value) return '';
  if (Array.isArray(value)) return value.map(normalizeAuthorValue).filter(Boolean).join('、');
  if (typeof value === 'string') return cleanText(value);
  if (typeof value === 'object') return cleanText(value.name || value.alternateName || '');
  return '';
}

function extractArticleData(html, finalUrl, fallback = {}) {
  let jsonLd = null;
  for (const match of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(match[1].replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, ''));
      jsonLd = findJsonLdArticle(parsed);
      if (jsonLd) break;
    } catch {
      // 忽略不可解析的结构化数据块。
    }
  }

  let body = cleanText(jsonLd?.articleBody || '');
  const cleanHtml = html.replace(/<(?:script|style|noscript|nav|header|footer|aside|form)\b[^>]*>[\s\S]*?<\/(?:script|style|noscript|nav|header|footer|aside|form)>/gi, ' ');
  const extractParagraphs = (scope) => [...scope.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => cleanText(match[1]))
    .filter((paragraph) => paragraph.length >= 45)
    .filter((paragraph) => !/(?:cookie|subscribe|newsletter|sign up|advertisement|share this|follow us|all rights reserved|read more|related stories|recommended|观看更多|订阅|广告|版权所有)/i.test(paragraph));
  if (!body || body.length < 400) {
    const articleMatch = cleanHtml.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i) || cleanHtml.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
    const scopedParagraphs = articleMatch ? extractParagraphs(articleMatch[1]) : [];
    const fullParagraphs = extractParagraphs(cleanHtml);
    const bestParagraphs = scopedParagraphs.join('').length >= 500 ? scopedParagraphs : fullParagraphs;
    const paragraphBody = [...new Set(bestParagraphs)].join('\n\n');
    if (paragraphBody.length > body.length) body = paragraphBody;
  }
  const canonicalMatch = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i);
  const title = cleanText(jsonLd?.headline || getMetaContent(html, 'og:title') || fallback.title || '');
  const publishedAt = normalizeDate(jsonLd?.datePublished || getMetaContent(html, 'article:published_time') || getMetaContent(html, 'datePublished') || fallback.publishedAt || '');
  const author = normalizeAuthorValue(jsonLd?.author) || cleanText(getMetaContent(html, 'author') || getMetaContent(html, 'article:author') || fallback.author || '');
  const canonicalUrl = canonicalMatch?.[1] || finalUrl;
  const language = detectLanguage(body || title);
  const articleSection = cleanText(jsonLd?.articleSection || getMetaContent(html, 'article:section') || '');

  return {
    finalUrl: canonicalUrl,
    title,
    body: body.slice(0, 30000),
    bodyLength: body.length,
    author,
    publishedAt,
    language,
    articleSection,
    siteName: cleanText(jsonLd?.publisher?.name || getMetaContent(html, 'og:site_name') || fallback.source || '')
  };
}

async function fetchArticleUncached(url, fallback = {}) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; UAEMonitor/1.0; +public-news-research)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
          'Accept-Language': 'en-US,en;q=0.8,ar;q=0.7,zh-CN;q=0.5'
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(ARTICLE_TIMEOUT_MS)
      });
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status}`);
        error.doNotRetry = response.status >= 400 && response.status < 500;
        throw error;
      }
      const contentType = response.headers.get('content-type') || '';
      if (!/html|xml/i.test(contentType)) throw new Error('不是可解析的文章页面');
      const html = await response.text();
      if (/captcha|verify you are human|access denied|cf-chl/i.test(html.slice(0, 8000))) throw new Error('页面触发访问验证');
      return { ok: true, ...extractArticleData(html, response.url || url, fallback) };
    } catch (error) {
      lastError = error;
      if (attempt === 0 && !error?.doNotRetry) await new Promise((resolve) => setTimeout(resolve, 700));
      else break;
    }
  }
  return { ok: false, error: lastError?.message || '文章抓取失败', finalUrl: url };
}

async function getArticle(url, fallback = {}) {
  const cache = await readArticleCache();
  const key = url;
  const cached = cache.entries[key];
  if (cached && Date.now() - Date.parse(cached.fetchedAt) < ARTICLE_CACHE_TTL_MS && !(cached.ok && !cached.bodyLength)) return cached;
  const fetched = await fetchArticleUncached(url, fallback);
  cache.entries[key] = { ...fetched, fetchedAt: new Date().toISOString() };
  try { await saveArticleCache(cache); } catch { /* 缓存写入失败不影响本次解析。 */ }
  return cache.entries[key];
}

const EVENT_TERMS = Object.freeze({
  uae: /(?:uae|united arab emirates|emirates|الإمارات|الامارات|دبي|أبوظبي|ابوظبي|阿联酋|迪拜|阿布扎比)/i,
  saudi: /(?:saudi|riyadh|السعودية|الرياض|沙特|利雅得)/i,
  iran: /(?:iran|tehran|إيران|ايران|طهران|伊朗|德黑兰)/i,
  israel: /(?:israel|tel aviv|إسرائيل|اسرائيل|以色列)/i,
  gaza: /(?:gaza|غزة|加沙)/i,
  houthi: /(?:houthi|الحوثي|胡塞)/i,
  us: /(?:united states|\bu\.s\.|\bus\b|washington|أمريكا|الولايات المتحدة|美国|华盛顿)/i,
  china: /(?:china|chinese|beijing|xi jinping|الصين|بكين|中国|北京|习近平)/i,
  russia: /(?:russia|moscow|روسيا|موسكو|俄罗斯|莫斯科)/i,
  ukraine: /(?:ukraine|kyiv|أوكرانيا|基辅|乌克兰)/i,
  lebanon: /(?:lebanon|beirut|لبنان|بيروت|黎巴嫩|贝鲁特)/i,
  syria: /(?:syria|damascus|سوريا|دمشق|叙利亚|大马士革)/i,
  yemen: /(?:yemen|اليمن|也门)/i,
  hormuz: /(?:hormuz|هرمز|霍尔木兹)/i,
  red_sea: /(?:red sea|البحر الأحمر|红海)/i,
  oil_energy: /(?:\boil\b|\bgas\b|\blng\b|energy|opec|نفط|غاز|طاقة|石油|天然气|能源|欧佩克)/i,
  shipping: /(?:shipping|maritime|vessel|tanker|ملاحة|سفينة|航运|船舶|油轮)/i,
  trade: /(?:trade|tariff|export|import|invest|تجارة|استثمار|رسوم|贸易|关税|投资|出口|进口)/i,
  tech: /(?:artificial intelligence|\bai\b|semiconductor|chip|huawei|quantum|technology|ذكاء اصطناعي|تكنولوجيا|هواوي|人工智能|芯片|华为|科技)/i,
  military: /(?:military|missile|drone|airstrike|attack|war|troops|defence|defense|عسكري|صاروخ|مسيرة|هجوم|حرب|军事|导弹|无人机|袭击|战争)/i,
  diplomacy: /(?:diplomatic|summit|talks|agreement|treaty|ambassador|foreign minister|قمة|اتفاق|دبلوماسي|سفير|外交|峰会|协议|会谈)/i,
  ceasefire: /(?:ceasefire|truce|وقف النار|停火)/i
});

const EVENT_ACTIONS = Object.freeze({
  attack: /(?:attack|strike|bomb|هجوم|قصف|袭击|打击|空袭)/i,
  talks: /(?:talks|meeting|summit|negotiat|محادثات|قمة|会谈|峰会|谈判)/i,
  agreement: /(?:agreement|treaty|memorandum|sign|اتفاق|مذكرة|توقيع|协议|签署)/i,
  sanction: /(?:sanction|restrict|tariff|عقوبات|رسوم|制裁|关税)/i,
  investment: /(?:investment|invest|fund|استثمار|صندوق|投资|基金)/i,
  launch: /(?:launch|unveil|announce|begin|start|أطلق|أعلن|启动|宣布|推出)/i,
  election: /(?:election|vote|انتخابات|تصويت|选举|投票)/i,
  military_action: /(?:deploy|missile|drone|exercise|نشر|صاروخ|مسيرة|مناورات|部署|导弹|无人机|演习)/i,
  energy_supply: /(?:oil supply|production|pipeline|refinery|lng|إمداد|إنتاج|نفط|غاز|供应|生产|管道|石油|天然气)/i
});

function eventFingerprint(text) {
  const entities = new Set();
  const actions = new Set();
  for (const [key, pattern] of Object.entries(EVENT_TERMS)) if (pattern.test(text)) entities.add(key);
  for (const [key, pattern] of Object.entries(EVENT_ACTIONS)) if (pattern.test(text)) actions.add(key);
  const numbers = new Set((text.match(/\b\d{2,}(?:\.\d+)?\b/g) || []).map((value) => value.replace(/\.0+$/, '')));
  return { entities, actions, numbers };
}

function titleTokensForSimilarity(text) {
  const normalized = normalizeText(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const tokens = normalized.split(' ').filter((token) => token.length >= 2);
  if (CHINESE_PATTERN.test(normalized)) {
    const chars = [...normalized.replace(/[^\u3400-\u9fff]/g, '')];
    for (let index = 0; index < chars.length - 1; index += 1) tokens.push(chars[index] + chars[index + 1]);
  }
  return tokens;
}

function jaccardSets(left, right) {
  if (!left.size || !right.size) return 0;
  let intersection = 0;
  for (const value of left) if (right.has(value)) intersection += 1;
  return intersection / (left.size + right.size - intersection);
}

export function titleSimilarity(leftText, rightText) {
  const left = new Set(titleTokensForSimilarity(leftText));
  const right = new Set(titleTokensForSimilarity(rightText));
  return jaccardSets(left, right);
}

function crossLanguageEventMatch(left, right) {
  const leftText = `${left.title} ${left.description || ''} ${left.translatedTitle || ''}`;
  const rightText = `${right.title} ${right.description || ''} ${right.translatedTitle || ''}`;
  const a = eventFingerprint(leftText);
  const b = eventFingerprint(rightText);
  const entityOverlap = [...a.entities].filter((value) => b.entities.has(value)).length;
  const actionOverlap = [...a.actions].filter((value) => b.actions.has(value)).length;
  const numberOverlap = [...a.numbers].filter((value) => b.numbers.has(value)).length;
  const translatedSimilarity = titleSimilarity(left.translatedTitle || left.title || '', right.translatedTitle || right.title || '');
  if (translatedSimilarity >= 0.56) return true;
  if (entityOverlap >= 3 && numberOverlap >= 1 && actionOverlap >= 1) return true;
  if (entityOverlap >= 4 && actionOverlap >= 2) return true;
  return false;
}

function makeLink(item) {
  return {
    source: item.source,
    mediaId: item.mediaId,
    url: item.url,
    title: item.title || item.originalTitle,
    translatedTitle: item.translatedTitle || item.title || item.originalTitle,
    description: item.description || '',
    publishedAt: item.publishedAt,
    language: item.language || detectLanguage(item.title || ''),
    isWire: Boolean(item.isWire),
    sourceTier: item.sourceTier || 4
  };
}

function mergeNewsStory(target, candidate) {
  const links = [...(target.links || [makeLink(target)]), makeLink(candidate)];
  const uniqueLinks = [];
  const seen = new Set();
  for (const link of links) {
    const key = link.url.replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueLinks.push(link);
  }

  const candidateBetter = candidate.sourceTier < target.sourceTier || (candidate.sourceTier === target.sourceTier && Date.parse(candidate.publishedAt || 0) > Date.parse(target.publishedAt || 0));
  if (candidateBetter) {
    target.title = candidate.title;
    target.translatedTitle = candidate.translatedTitle || candidate.title;
    target.originalTitle = candidate.originalTitle || candidate.title;
    target.description = candidate.description || target.description;
    target.url = candidate.url;
    target.source = candidate.source;
    target.mediaId = candidate.mediaId;
    target.sourceTier = candidate.sourceTier;
    target.sourceId = candidate.sourceId;
    target.isWire = candidate.isWire;
    target.language = candidate.language;
  }

  target.links = uniqueLinks;
  target.sources = [...new Set(uniqueLinks.map((link) => link.source).filter(Boolean))];
  target.sourceCount = target.sources.length;
  target.collections = [...new Set([...(target.collections || []), ...(candidate.collections || [])])];
  target.themes = [...new Set([...(target.themes || []), ...(candidate.themes || [])])];
  target.publishedAt = [target.publishedAt, candidate.publishedAt].filter(Boolean).sort().at(-1) || target.publishedAt;
  target.independentSourceCount = computeIndependentSourceCount(target);
  return target;
}

export function dedupeMonitorNews(items) {
  const stories = [];
  const sorted = [...items].sort((a, b) => (a.sourceTier || 4) - (b.sourceTier || 4) || Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0));

  for (const item of sorted) {
    let matched = null;
    for (const story of stories) {
      const leftTitle = `${story.translatedTitle || story.title} ${story.title}`;
      const rightTitle = `${item.translatedTitle || item.title} ${item.title}`;
      const translatedSimilarity = titleSimilarity(story.translatedTitle || story.title, item.translatedTitle || item.title);
      if (titleSimilarity(leftTitle, rightTitle) >= 0.56 || translatedSimilarity >= 0.58 || crossLanguageEventMatch(story, item)) {
        matched = story;
        break;
      }
    }
    if (matched) mergeNewsStory(matched, item);
    else {
      stories.push({
        ...item,
        originalTitle: item.title,
        translatedTitle: item.translatedTitle || item.title,
        links: [makeLink(item)],
        sources: [item.source],
        sourceCount: 1,
        independentSourceCount: 1
      });
    }
  }
  return stories;
}

function dedupeCommentary(items) {
  const seenUrls = new Set();
  const seenTitles = new Set();
  const result = [];
  for (const item of items) {
    const urlKey = (item.url || '').replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();
    const titleKey = normalizeText(item.translatedTitle || item.title).slice(0, 140);
    if (seenUrls.has(urlKey) || seenTitles.has(titleKey)) continue;
    seenUrls.add(urlKey);
    seenTitles.add(titleKey);
    result.push(item);
  }
  return result;
}

function utf8Length(text) {
  return Buffer.byteLength(text, 'utf8');
}

function splitForTranslation(text, maxBytes = 430) {
  const units = text.match(/[^.!?。！？؛;\n]+[.!?。！？؛;]?/g) || [text];
  const chunks = [];
  let current = '';
  for (const unit of units) {
    const candidate = `${current}${current && !/\s$/.test(current) ? ' ' : ''}${unit.trim()}`;
    if (current && utf8Length(candidate) > maxBytes) {
      chunks.push(current.trim());
      current = unit.trim();
    } else {
      current = candidate;
    }
    while (utf8Length(current) > maxBytes) {
      let cut = current.length;
      while (cut > 20 && utf8Length(current.slice(0, cut)) > maxBytes) cut -= 10;
      chunks.push(current.slice(0, cut).trim());
      current = current.slice(cut).trim();
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.filter(Boolean);
}

export async function translateLongText(text) {
  const cleaned = cleanText(text);
  if (!cleaned) throw new Error('没有可翻译内容');
  if (CHINESE_PATTERN.test(cleaned)) return { translatedText: cleaned, provider: 'original-zh' };

  const cache = await readTranslationCache();
  const chunks = splitForTranslation(cleaned);
  const translations = [];
  let changed = false;
  for (let index = 0; index < chunks.length; index += 2) {
    const batch = chunks.slice(index, index + 2);
    const results = await Promise.all(batch.map(async (chunk) => {
      const key = translationKey(chunk);
      if (cache.entries[key]?.translatedText) return cache.entries[key].translatedText;
      const translated = await requestTranslation(chunk);
      cache.entries[key] = translated;
      changed = true;
      return translated.translatedText;
    }));
    translations.push(...results);
    if (index + 2 < chunks.length) await new Promise((resolve) => setTimeout(resolve, 180));
  }

  if (changed) {
    cache.updatedAt = new Date().toISOString();
    try { await saveTranslationCache(cache); } catch { /* 缓存写入失败不影响输出。 */ }
  }
  return { translatedText: translations.join(' '), provider: 'MyMemory' };
}

function charLength(text) {
  return [...text].length;
}

function splitParagraphs(text) {
  return String(text || '').split(/\n{2,}/).map((part) => cleanText(part)).filter(Boolean);
}

function splitSentences(text) {
  return cleanText(text).split(/(?<=[.!?。！？؛;])\s+|\n+/).map((part) => part.trim()).filter((part) => part.length > 20);
}

function trimChineseText(text, minimum, maximum) {
  const chars = [...cleanText(text)];
  if (chars.length <= maximum) return chars.join('');
  const segment = chars.slice(0, maximum).join('');
  let last = -1;
  for (const match of segment.matchAll(/[。！？；]/g)) last = match.index;
  return last >= minimum ? segment.slice(0, last + 1) : segment;
}

function selectNewsSourceMaterial(body, description) {
  const paragraphs = splitParagraphs(body).filter((paragraph) => paragraph.length >= 55);
  if (paragraphs.length) {
    let material = '';
    for (const paragraph of paragraphs.slice(0, 3)) {
      if (material.length + paragraph.length > 1100 && material) break;
      material += `${material ? '\n\n' : ''}${paragraph}`;
      if (material.length >= 500) break;
    }
    if (material.length >= 220) return material;
  }
  return cleanText(description || body).slice(0, 1100);
}

function selectCommentaryMaterial(body) {
  let paragraphs = splitParagraphs(body).filter((paragraph) => paragraph.length >= 70);
  if (paragraphs.length < 3) {
    const sentences = splitSentences(body);
    paragraphs = [];
    for (let index = 0; index < sentences.length; index += 3) {
      paragraphs.push(sentences.slice(index, index + 3).join(' '));
    }
  }
  if (paragraphs.length < 3) return '';
  const selected = [];
  let length = 0;
  for (const paragraph of paragraphs) {
    if (selected.length < 3 || (!selected.includes(paragraph) && paragraph.length > 160 && length < 1900)) {
      selected.push(paragraph);
      length += paragraph.length;
    }
    if (length >= 2300) break;
  }
  return selected.join('\n\n').slice(0, 2600);
}

function selectOpinionSentences(body) {
  const sentences = splitSentences(body).filter((sentence) => sentence.length >= 55 && sentence.length <= 700);
  const cue = /(?:must|should|need|requires|critical|essential|risk|opportunity|argues|believe|therefore|however|cannot|wrong|dangerous|important|future|peace|security|policy|ينبغي|يجب|ضرورة|أرى|نرى|مخاطر|فرصة|سياسة|أمن|应当|必须|需要|风险|机遇|认为|因此|但是|不能|危险|重要|未来|和平|安全|政策)/i;
  const scored = sentences.map((sentence, index) => ({
    sentence,
    index,
    score: (cue.test(sentence) ? 3 : 0) + (index < 3 ? 2 : 0) + (sentence.length > 120 ? 1 : 0)
  })).sort((a, b) => b.score - a.score);
  const chosen = [];
  for (const entry of scored) {
    if (chosen.some((other) => titleSimilarity(other.sentence, entry.sentence) > 0.65)) continue;
    chosen.push(entry);
    if (chosen.length === 4) break;
  }
  return chosen.sort((a, b) => a.index - b.index).map((entry) => entry.sentence);
}

async function summarizeNewsArticle(story, article) {
  const sourceMaterial = selectNewsSourceMaterial(article.body || '', story.description || '');
  if (sourceMaterial.length < 140) return null;
  try {
    const translated = await translateLongText(sourceMaterial);
    const summary = trimChineseText(translated.translatedText, 80, 150);
    if (charLength(summary) < 80) return null;
    return { summary, summaryProvider: translated.provider, summaryMethod: '原文抽取 + 机器翻译，未加入模型观点' };
  } catch {
    return null;
  }
}

async function summarizeCommentaryArticle(article) {
  const material = selectCommentaryMaterial(article.body || '');
  if (!material) return null;
  try {
    const translated = await translateLongText(material);
    const summary = trimChineseText(translated.translatedText, 280, 400);
    if (charLength(summary) < 240) return null;

    const opinionSentences = selectOpinionSentences(article.body).slice(0, 4);
    const translatedPoints = [];
    for (const sentence of opinionSentences) {
      try {
        const point = await translateLongText(sentence);
        translatedPoints.push(cleanText(point.translatedText));
      } catch {
        // 单句失败时从完整摘要中提取观点句。
      }
    }

    const summarySentences = splitSentences(summary);
    const viewpoint = translatedPoints[0] || summarySentences[0] || summary;
    const argumentsList = translatedPoints.slice(1, 3);
    if (!argumentsList.length) argumentsList.push(...summarySentences.slice(1, 3));
    return {
      summary,
      keyViewpoint: viewpoint,
      arguments: argumentsList.slice(0, 2),
      summaryProvider: translated.provider,
      summaryMethod: '原文抽取 + 机器翻译，未加入模型观点'
    };
  } catch {
    return null;
  }
}

async function getBestArticle(story, minBodyLength) {
  const links = [...(story.links || [makeLink(story)])].sort((a, b) => (a.sourceTier || 4) - (b.sourceTier || 4));
  for (const link of links.slice(0, 4)) {
    const article = await getArticle(link.url, { title: story.title, publishedAt: story.publishedAt, source: link.source });
    if (article.ok && article.bodyLength >= minBodyLength) return { article, link };
  }
  return null;
}

async function mapWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

function preliminarySort(items, now = Date.now()) {
  return items.map((item) => ({ item, ...scoreStory(item, now) }))
    .sort((a, b) => b.score - a.score || Date.parse(b.item.publishedAt || 0) - Date.parse(a.item.publishedAt || 0))
    .map((entry) => entry.item);
}

async function enrichNewsCandidate(story) {
  const found = await getBestArticle(story, NEWS_BODY_MIN_LENGTH);
  if (!found) {
    if (!story.description || story.description.length < 160) return null;
    const fallbackSummary = await summarizeNewsArticle(story, { body: story.description });
    if (!fallbackSummary) return null;
    return { ...story, ...fallbackSummary, originalUrl: story.url, originalLanguage: story.language || detectLanguage(story.title), articleBodyAvailable: false };
  }

  const summary = await summarizeNewsArticle(story, found.article);
  if (!summary) return null;
  const resolvedUrl = found.article.finalUrl || found.link.url;
  const updatedLinks = (story.links || []).map((link) => link.url === found.link.url ? { ...link, url: resolvedUrl } : link);
  return {
    ...story,
    ...summary,
    url: resolvedUrl,
    links: updatedLinks,
    originalUrl: resolvedUrl,
    originalLanguage: found.article.language || found.link.language || detectLanguage(story.title),
    title: found.link.title || story.title,
    originalTitle: found.link.title || found.article.title || story.originalTitle || story.title,
    translatedTitle: found.link.translatedTitle || story.translatedTitle || story.title,
    source: found.link.source || story.source,
    articleAuthor: found.article.author || '',
    articleBodyAvailable: true
  };
}

function commentaryTypeLabel(type, author) {
  if (type === 'editorial') return '媒体社论';
  if (type === 'analysis') return '分析文章';
  if (type === 'opinion' && author) return '署名评论';
  return '媒体评论';
}

function commentaryTopics(title, body) {
  const text = `${title} ${body}`;
  const topics = [];
  if (isChinaTopic(text)) topics.push('china');
  if (isHotspotTopic(text) || /(?:international|foreign policy|global order|geopolitics|diplomacy|world affairs|trade war|energy security|international relations|السياسة الخارجية|النظام الدولي|العلاقات الدولية|外交政策|国际秩序|国际关系)/i.test(text)) topics.push('international');
  return topics;
}

async function enrichCommentaryCandidate(item, now) {
  const article = await getArticle(item.url, { title: item.title, publishedAt: item.publishedAt, source: item.source });
  if (!article.ok || article.bodyLength < COMMENTARY_BODY_MIN_LENGTH) { console.warn('[commentary] 跳过正文不足', item.url, article.error || article.bodyLength); return null; }
  const detectedType = classifyCommentaryUrl({ ...item, url: article.finalUrl || item.url, title: article.title || item.title, description: article.articleSection || '' }) || item.articleType;
  if (!detectedType) { console.warn('[commentary] 跳过类型不明', item.url); return null; }
  if (detectedType !== 'editorial' && article.author.length < 2) { console.warn('[commentary] 跳过作者缺失', item.url); return null; }

  const summary = await summarizeCommentaryArticle(article);
  if (!summary) { console.warn('[commentary] 跳过摘要不足', item.url); return null; }
  const topics = commentaryTopics(`${item.title} ${item.translatedTitle || ''}`, article.body);
  if (!topics.length) { console.warn('[commentary] 跳过主题不相关', item.url); return null; }

  const publishedAt = article.publishedAt || item.publishedAt;
  const ageHours = Date.parse(publishedAt) ? (now - Date.parse(publishedAt)) / 3_600_000 : 999;
  if (ageHours > COMMENTARY_MAX_AGE_HOURS) { console.warn('[commentary] 跳过超时', item.url, ageHours); return null; }

  const scored = scoreStory({ ...item, kind: 'commentary', themes: [...new Set([...(item.themes || []), ...topics])], description: item.description }, now);
  return {
    ...item,
    ...summary,
    url: article.finalUrl || item.url,
    originalTitle: article.title || item.title,
    translatedTitle: item.translatedTitle || item.title,
    media: item.source,
    author: article.author || '未标注作者',
    publishedAt,
    originalLanguage: article.language || item.language || detectLanguage(item.title),
    originalLanguageLabel: languageLabel(article.language || item.language || detectLanguage(item.title)),
    articleType: detectedType,
    articleTypeLabel: commentaryTypeLabel(detectedType, article.author),
    topics,
    priorityWindow: ageHours <= COMMENTARY_PRIORITY_AGE_HOURS ? '24h' : '72h',
    extendedWindow: ageHours > COMMENTARY_PRIORITY_AGE_HOURS,
    score: scored.score,
    scoreBreakdown: scored.breakdown,
    articleSection: article.articleSection || '',
    originalUrl: article.finalUrl || item.url
  };
}

function uniqueByUrl(items) {
  const seen = new Set();
  return items.filter((item) => {
    const key = (item.url || '').replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const MONITOR_CATEGORY_LABELS = Object.freeze({ domestic: '阿联酋内政', diplomacy: '阿联酋外交', china: '涉华动态' });

export function assignMonitorCategory(story) {
  const text = `${story.title || ''} ${story.originalTitle || ''} ${story.translatedTitle || ''} ${story.description || ''}`;
  const collections = story.collections || [];
  const themes = story.themes || [];
  if (collections.includes('china') || themes.includes('china') || isChinaTopic(text)) return 'china';
  if (collections.includes('hotspot') || themes.includes('diplomacy') || themes.includes('international') || /(?:foreign ministry|foreign minister|diplomatic|bilateral|summit|treaty|agreement|houthi|iran|israel|gaza|qatar|saudi|oman|kuwait|bahrain|iraq|turkiye|türkiye|hormuz|red sea|strait|missile|drone attack|shipping|maritime|condemn|solidarity|relation|cooperation|energy security|الخارجية|دبلوماسي|اتفاق|قمة|إيران|إسرائيل|غزة|الحوثي|الخليج|外交|协议|峰会|伊朗|以色列|加沙|胡塞|红海|霍尔木兹|航运)/i.test(text)) return 'diplomacy';
  return 'domestic';
}
function serializeNews(story) {
  const primaryCategoryId = assignMonitorCategory(story);
  const sortedThemes = ['politics', 'diplomacy', 'economy', 'technology', 'security', 'society', 'china', 'international'];
  const themes = [...new Set(story.themes || [])].sort((a, b) => sortedThemes.indexOf(a) - sortedThemes.indexOf(b));
  return {
    id: story.id,
    translatedTitle: story.translatedTitle,
    originalTitle: story.originalTitle || story.title,
    summary: story.summary,
    summaryMethod: story.summaryMethod,
    score: story.score,
    scoreBreakdown: story.scoreBreakdown,
    primaryCategoryId,
    primaryCategoryLabel: MONITOR_CATEGORY_LABELS[primaryCategoryId],
    themes,
    collections: story.collections || [],
    publishedAt: story.publishedAt,
    source: story.source,
    sources: story.sources || [story.source],
    independentSourceCount: story.independentSourceCount || 1,
    sourceTier: story.sourceTier,
    officialLead: Boolean(story.officialMedia),
    originalLanguage: story.originalLanguage || story.language || 'en',
    originalLanguageLabel: languageLabel(story.originalLanguage || story.language || 'en'),
    url: story.originalUrl || story.url,
    originalUrl: story.originalUrl || story.url,
    links: (story.links || []).slice(0, 8).map((link) => ({
      source: link.source,
      url: link.url,
      title: link.title,
      publishedAt: link.publishedAt,
      language: link.language,
      isWire: Boolean(link.isWire)
    })),
    articleBodyAvailable: Boolean(story.articleBodyAvailable)
  };
}

function serializeCommentary(story) {
  return {
    id: story.id,
    translatedTitle: story.translatedTitle,
    originalTitle: story.originalTitle || story.title,
    summary: story.summary,
    keyViewpoint: story.keyViewpoint,
    arguments: story.arguments || [],
    media: story.media || story.source,
    author: story.author || '未标注作者',
    publishedAt: story.publishedAt,
    originalLanguage: story.originalLanguage,
    originalLanguageLabel: story.originalLanguageLabel,
    articleType: story.articleType,
    articleTypeLabel: story.articleTypeLabel,
    topics: story.topics || [],
    extendedWindow: Boolean(story.extendedWindow),
    url: story.originalUrl || story.url,
    originalUrl: story.originalUrl || story.url,
    summaryMethod: story.summaryMethod,
    score: story.score || 0
  };
}

async function buildDailyNews(feeds, now) {
  const raw = Object.values(feeds.items || {}).flat()
    .filter((item) => item && !(item.collections || []).includes('commentary'));
  const candidates = uniqueByUrl(preliminarySort(raw, now)).slice(0, 70);
  const translated = await translateItems(candidates);
  const deduped = dedupeMonitorNews(translated).map((story) => {
    const scored = scoreStory(story, now);
    return { ...story, score: scored.score, scoreBreakdown: scored.breakdown, primaryTheme: (story.themes || ['politics'])[0] };
  }).filter((story) => story.score >= 45 && story.scoreBreakdown.timeliness > 0);

  const shortlisted = [...deduped].sort((a, b) => b.score - a.score || Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, 42);
  const enriched = await mapWithConcurrency(shortlisted, ARTICLE_CONCURRENCY, async (story) => {
    try { return await enrichNewsCandidate(story); } catch { return null; }
  });
  return enriched.filter(Boolean)
    .sort((a, b) => b.score - a.score || Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, MAX_NEWS)
    .map(serializeNews);
}

function isEarlyCommentaryRelevant(item) {
  const text = `${item.title} ${item.description || ''}`;
  return isChinaTopic(text) || isHotspotTopic(text) || /(?:foreign|international|geopolitics|global|diplomacy|world affairs|trade|energy|security|economy|السياسة|العالم|الدولي|العلاقات|الاقتصاد|国际|外交|世界|安全|经济)/i.test(text);
}

async function buildCommentary(feeds, now) {
  const raw = Object.values(feeds.items || {}).flat()
    .filter((item) => (item.collections || []).includes('commentary') && item.articleType && isEarlyCommentaryRelevant(item));
  const candidates = uniqueByUrl(raw).sort((a, b) => (a.sourceTier || 4) - (b.sourceTier || 4) || Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0)).slice(0, 24);
  const translated = await translateItems(candidates);
  const deduped = dedupeCommentary(translated);

  const priority = [];
  const extended = [];
  for (const item of deduped) {
    const ageHours = (now - Date.parse(item.publishedAt || 0)) / 3_600_000;
    if (ageHours <= COMMENTARY_PRIORITY_AGE_HOURS) priority.push(item);
    else if (ageHours <= COMMENTARY_MAX_AGE_HOURS) extended.push(item);
  }
  const priorityCandidates = priority.slice(0, 14);
  const priorityResults = (await mapWithConcurrency(priorityCandidates, ARTICLE_CONCURRENCY, async (item) => {
    try { return await enrichCommentaryCandidate(item, now); } catch (error) { console.warn('[commentary] worker error', error?.message || error); return null; }
  })).filter(Boolean);

  const selected = [...priorityResults];
  if (selected.length < 3) {
    const extendedResults = (await mapWithConcurrency(extended.slice(0, 12), ARTICLE_CONCURRENCY, async (item) => {
      try { return await enrichCommentaryCandidate(item, now); } catch (error) { console.warn('[commentary] worker error', error?.message || error); return null; }
    })).filter(Boolean);
    selected.push(...extendedResults);
  }

  return selected
    .sort((a, b) => Number(a.extendedWindow) - Number(b.extendedWindow) || b.score - a.score || Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, MAX_COMMENTARY)
    .map(serializeCommentary);
}

function historyNewsItem(item) {
  return {
    id: item.id,
    translatedTitle: item.translatedTitle,
    originalTitle: item.originalTitle,
    summary: item.summary || '',
    score: item.score || 0,
    primaryCategoryId: item.primaryCategoryId || 'domestic',
    primaryCategoryLabel: item.primaryCategoryLabel || MONITOR_CATEGORY_LABELS[item.primaryCategoryId] || '阿联酋内政',
    themes: item.themes || [],
    publishedAt: item.publishedAt,
    source: item.source,
    sources: item.sources || [item.source],
    url: item.originalUrl || item.url,
    links: item.links || [{ source: item.source, url: item.url }]
  };
}

function historyCommentaryItem(item) {
  return {
    id: item.id,
    translatedTitle: item.translatedTitle,
    originalTitle: item.originalTitle,
    summary: item.summary || '',
    keyViewpoint: item.keyViewpoint || '',
    arguments: item.arguments || [],
    media: item.media,
    author: item.author,
    publishedAt: item.publishedAt,
    originalLanguageLabel: item.originalLanguageLabel,
    articleTypeLabel: item.articleTypeLabel,
    topics: item.topics || [],
    url: item.url
  };
}

async function updateMonitorHistory(news, commentary) {
  const history = await readHistory();
  if (!history.days) history.days = {};
  const date = dubaiDateKey();
  const existing = history.days[date] || { date };
  history.updatedAt = new Date().toISOString();
  history.days[date] = {
    ...existing,
    date,
    updatedAt: history.updatedAt,
    news: news.map(historyNewsItem),
    commentary: commentary.map(historyCommentaryItem)
  };
  await saveHistory(history);
}

function normalizeLegacyNewsItem(item) {
  const legacyThemes = item.themes || ['politics'];
  const primaryCategoryId = item.primaryCategoryId || (legacyThemes.includes('china') ? 'china' : (legacyThemes.includes('diplomacy') || legacyThemes.includes('international') ? 'diplomacy' : 'domestic'));
  return {
    id: item.id || item.url,
    translatedTitle: item.translatedTitle || item.title || '未翻译标题',
    originalTitle: item.originalTitle || item.title || '',
    summary: item.summary || '',
    score: Number(item.score ?? item.heatScore ?? 0),
    primaryCategoryId,
    primaryCategoryLabel: MONITOR_CATEGORY_LABELS[primaryCategoryId],
    themes: legacyThemes,
    publishedAt: item.publishedAt || null,
    source: item.source || '',
    sources: item.sources || [item.source].filter(Boolean),
    url: item.originalUrl || item.url || '',
    originalUrl: item.originalUrl || item.url || '',
    links: item.links || [{ source: item.source, url: item.url }]
  };
}

export async function buildHistoryArchive() {
  const history = await readHistory();
  const days = Object.entries(history.days || {})
    .sort(([left], [right]) => right.localeCompare(left))
    .map(([date, day]) => {
      const legacy = day.legacy === true || !Array.isArray(day.news) || (day.news.length > 0 && day.news.every((item) => !item.summary));
      const legacyNews = Array.isArray(day.categories?.all) ? day.categories.all.map(normalizeLegacyNewsItem) : [];
      return {
        date,
        updatedAt: day.updatedAt || null,
        legacy,
        news: Array.isArray(day.news) ? day.news : legacyNews,
        commentary: Array.isArray(day.commentary) ? day.commentary : []
      };
    });
  return { updatedAt: history.updatedAt || null, totalDays: days.length, days };
}

export async function buildMonitorPayload({ force = false } = {}) {
  const feeds = await loadMonitorFeeds({ force });
  const now = Date.now();
  const news = await buildDailyNews(feeds, now);
  const commentary = await buildCommentary(feeds, now);
  await updateMonitorHistory(news, commentary);
  const archive = await buildHistoryArchive();
  const sourceStatuses = Object.values(feeds.sources || {});

  return {
    platform: 'UAE Monitor · 阿联酋新闻与舆情监测平台',
    updatedAt: feeds.updatedAt,
    generatedAt: new Date().toISOString(),
    timezone: 'Asia/Dubai',
    deploymentMode: 'monitor',
    scoring: {
      total: 100,
      dimensions: [
        { id: 'politicalImpact', label: '政治、外交及社会影响', max: 35 },
        { id: 'topicRelevance', label: '与监测主题的相关程度', max: 25 },
        { id: 'sourceAuthority', label: '来源权威性', max: 15 },
        { id: 'independentCoverage', label: '独立媒体交叉报道', max: 15 },
        { id: 'timeliness', label: '时效性', max: 10 }
      ]
    },
    newsThemes: [
      { id: 'domestic', label: '阿联酋内政' },
      { id: 'diplomacy', label: '阿联酋外交' },
      { id: 'china', label: '涉华动态' }
    ],
    commentaryFilters: [
      { id: 'all', label: '全部评论' },
      { id: 'china', label: '涉华评论' },
      { id: 'international', label: '国际热点评论' },
      { id: 'en', label: '英语来源' },
      { id: 'ar', label: '阿语来源' }
    ],
    commentaryDisclaimer: '评论与专家分析仅代表作者及发表媒体观点，不等同于阿联酋官方立场。摘要采用原文抽取与机器翻译，不添加平台观点。',
    news,
    commentary,
    history: {
      date: dubaiDateKey(),
      totalDays: archive.totalDays,
      availableDates: archive.days.map((day) => day.date)
    },
    sources: sourceStatuses,
    counts: {
      news: news.length,
      commentary: commentary.length,
      feedsOk: sourceStatuses.filter((source) => source.ok).length,
      feedsTotal: sourceStatuses.length
    }
  };
}



























