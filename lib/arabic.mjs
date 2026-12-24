// 阿拉伯语检索归一化工具：仅用于搜索、识别、日期解析和去重，不修改页面展示的原文。
const ARABIC_DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const BIDI_CONTROLS = /[\u200C-\u200F\u202A-\u202E\u2066-\u2069]/g;

// 将阿拉伯-印度数字和波斯数字转为 ASCII 数字，便于日期解析和数字比对。
export function toAsciiDigits(value = '') {
  return String(value ?? '')
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) - 0x06F0));
}

// 只去掉附加符号、延长线和不可见双向控制符，保留基本字母形态，供显示型检索使用。
export function stripArabicDiacritics(value = '') {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(ARABIC_DIACRITICS, '')
    .replace(/\u0640/g, '')
    .replace(BIDI_CONTROLS, '');
}

// 统一阿语字母变体、数字、标点和空白；只用于匹配，不可覆盖原始标题与正文。
export function normalizeArabic(value = '') {
  let text = stripArabicDiacritics(toAsciiDigits(String(value ?? '').normalize('NFKC')));
  text = text
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ةۀ]/g, 'ه')
    .replace(/[ىیۍێ]/g, 'ي')
    .replace(/ک/g, 'ك')
    .replace(/[ؤ]/g, 'و')
    .replace(/[ئ]/g, 'ي')
    .replace(/ھ/g, 'ه')
    .replace(/،/g, ',')
    .replace(/؛/g, ';')
    .replace(/؟/g, '?');
  return text.replace(/\s+/g, ' ').trim();
}

// 在通用归一化基础上合并常见人名、地名拼写差异，用于搜索和跨来源去重。
export function normalizeArabicSearch(value = '') {
  let text = normalizeArabic(value).toLocaleLowerCase('en-US');
  text = text
    .replace(/عبد\s+(الله|الرحمن|العزيز|الرزاق|الكريم|المجيد|الحميد|الستار|الغفور|الودود|الملك|السلام)/g, 'عبد$1')
    .replace(/ابو\s+ظبي/g, 'ابوظبي')
    .replace(/ام\s+القيوين/g, 'امالقيوين')
    .replace(/راس\s+الخيمه/g, 'راسالخيمه')
    .replace(/محمد\s+بن\s+زايد(?:\s+ال\s+نهيان)?/g, 'محمد بن زايد')
    .replace(/محمد\s+بن\s+راشد(?:\s+ال\s+مكتوم)?/g, 'محمد بن راشد')
    .replace(/عبدالله\s+بن\s+زايد(?:\s+ال\s+نهيان)?/g, 'عبدالله بن زايد');
  return text.replace(/\s+/g, ' ').trim();
}

// 英阿混合文本的统一检索归一化。
export function normalizeSearchText(value = '') {
  return normalizeArabicSearch(value);
}
