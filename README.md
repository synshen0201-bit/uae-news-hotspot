# UAE Monitor · 阿联酋新闻与舆情监测平台

面向专业新闻监测与舆情研究的单页应用。保留原有公开 RSS 抓取、自动更新、中文翻译和历史持久化能力，并扩展了媒体白名单、100 分重要性评分、语义去重、正文摘要、媒体评论与历史档案。

## 功能结构

### 每日新闻

- 仅监测阿联酋内政外交与重要社会新闻、外媒涉华新闻、直接影响阿联酋的国际热点。
- 排除娱乐、促销、普通天气、交通、彩票、常规节庆和低价值资讯。
- 默认最多 30 条，按 100 分重要性评分降序排列，支持主题筛选和时间排序。
- 每条新闻展示中文标题、80–150 字中文摘要、评分拆解、主题、发布时间、原始媒体与多个原文链接。
- 支持跨语言、跨媒体事件去重；通讯社重复转载只计一个独立来源。

### 阿联酋媒体评论

- 独立检索 Opinion、Editorial、Commentary、Analysis 及阿语 رأي / افتتاحية / تحليلات 等栏目。
- 要求 URL、栏目、作者和正文达到门槛，不用普通新闻冒充评论。
- 优先最近 24 小时，不足 3 篇时扩展到 72 小时并明确标记。
- 展示中文/原文标题、媒体、作者、日期、语言、类型、约 350 字摘要、核心观点、论据和原文链接。
- 明确声明作者与媒体观点不等同于阿联酋官方立场。

### 历史档案

- 通过日期选择器检索每日新闻和评论。
- 永久保留历史日期，不自动删除。
- 旧版历史记录继续保留，并在界面标注为升级前档案。

## 100 分重要性评分

| 维度 | 满分 |
| --- | ---: |
| 政治、外交及社会影响 | 35 |
| 与监测主题的相关程度 | 25 |
| 来源权威性 | 15 |
| 独立媒体交叉报道 | 15 |
| 时效性 | 10 |

搜索热度、社媒热度不参与重要性评分。

## 数据源与新闻发现

- 官方 RSS：BBC、Al Jazeera、Sky News、The Guardian、The Guardian China、Arab News、Khaleej Times、NewsNow UAE。
- WAM / 阿联酋政府、Reuters、外媒涉华、UAE 国际热点、英文/阿语评论和涉华评论使用 Bing News 公开 RSS 发现。
- Bing News 的跳转参数会解析为原始媒体 URL；聚合平台只用于发现，不作为最终原文链接。
- 媒体白名单和排除规则位于 `lib/monitor.mjs`。
- 新华社、CCTV、China Daily、CGTN、Global Times、People's Daily、SCMP 等中国媒体及海外版本从外媒涉华新闻中排除。
- 无法访问、403、验证码或正文不足时跳过该文章，单源失败不影响整站更新。

## 文章处理与缓存

- RSS 与 Bing News 并行分批次抓取，失败保留上一次成功缓存。
- 正文抓取缓存位于 `.cache/monitor-articles.json`，有效期 12 小时。
- 翻译缓存位于 `.cache/translations.json`，标题与摘要均复用。
- 翻译优先 MyMemory，遇到 429 时自动降级至无需密钥的 Google 兼容公开接口。
- 摘要采用原文抽取 + 机器翻译，不调用生成式模型，不添加平台自身观点。
- 无法抽取足够正文时不生成摘要，也不进入正式列表。
- 所有时间统一使用阿布扎比时间（UTC+4）。

## 本地运行

需要 Node.js 20 或更高版本：

```powershell
cd D:\ai
node server.mjs
```

打开 `http://localhost:3000`。

若使用 GitHub Actions 部署：

```powershell
node scripts/generate-static.mjs
```

该命令会生成：

- `public/data/latest.json`
- `public/data/history.json`

GitHub Actions 每 15 分钟执行一次抓取和部署，电脑关机后手机仍可访问：

https://synshen0201-bit.github.io/uae-news-hotspot/

## 测试

```powershell
node --test
```

测试覆盖阿联酋相关性、RSS 解析、NewsNow 解析、Bing 原始链接解析、低价值过滤、跨语言相似度和标题清理。
