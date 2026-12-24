# UAE Monitor · 阿联酋新闻与舆情监测平台

面向专业政治外交新闻监测与舆情研究的单页 PWA。第三轮升级在原有抓取、自动更新、中文翻译和历史数据基础上，正式接入 OpenAI API，增加 AI 批量新闻分类、二次复核、重要性评分、翻译校正、完整正文评论综述和仅索引评论展示。

线上地址：https://synshen0201-bit.github.io/uae-news-hotspot/

## 一、页面结构

### 每日新闻

- 仅保留四个互斥分类：**阿联酋内政 / 阿联酋外交 / 外媒涉华 / 涉阿国际热点**；每条新闻只有一个主分类；AI 初判和二次复核仍无法确认且具有高价值的内容才进入人工复核，正文或时间问题单独记录。
- 取消 30 条、70 条、45 分等硬性上限或截断，按 100 分重要性评分排序；重大新闻默认展示，一般新闻折叠展示。
- 每条展示中文标题、重要性评分、媒体来源、发布时间、唯一分类与必要辅助标签；点击后可展开 80–150 字中文摘要、事件框架、评分拆解和多个原文链接。
- 重大官方声明单源仍保留；标题与摘要中的阅读时长、App 下载、编者注和直播博客等网页噪声会被清理。
- 默认时间窗 72 小时，48–72 小时内容必须有新的实质进展；正文核验后以文章页真实发布时间回写并重新评分。

### 阿联酋媒体评论

- 仅允许阿联酋官方媒体与本地主流媒体：WAM、The National、Gulf News、Khaleej Times、Al Ittihad、Al Khaleej、Al Bayan、Al Watan、Emarat Al Youm、Al Ain News、Sky News Arabia、24.ae、Al Roeya。
- Arab News、Al Jazeera、Asharq Al-Awsat 以及政府服务门户不得进入评论板块。
- 必须取得至少 650 字符的合法正文，核对评论/社论/分析栏目、作者与政治外交主题；普通新闻和生活方式内容不会冒充评论。
- 最近 24 小时优先，同时始终执行最近 72 小时补漏检索，不因达到固定篇数而停止。
- 使用 AI 阅读完整正文，生成 320–380 个汉字的客观中文综述、核心观点和至少两条论据；默认折叠展示。
- 质量校验覆盖字数、乱码与阿语残留、归因表达、数字与原文一致性、观点归属、主题覆盖和论据完整性。无法取得完整正文或 AI 综述暂不可用时，不编造综述：符合主题的评论进入“最新评论索引”，展示标题、媒体、作者、日期和原文链接；失败原因进入“落选评论综述”折叠面板。

### 历史档案

- 支持日期、关键词、主题、媒体、语言筛选。
- 保留全部历史日期与旧版档案；当天以最近一次成功运行的权威快照为准，若本轮结果为空则保留上次记录，避免瞬时故障覆盖当天数据。

### PWA 与离线

- `public/manifest.webmanifest`、`public/sw.js` 与 192/512/180 像素图标实现"添加到主屏幕"。
- Service Worker 对页面外壳与静态数据采用联网优先、离线回退；离线时至少可以打开应用外壳。
- 页面适配桌面与手机，移动端使用双列/单列自适应、触控按钮与长文本换行。

## 二、媒体来源库

来源库位于 `lib/sources.mjs`，当前共 **42 家真实媒体与官方机构**：

| 类型 | 数量 | 来源 |
| --- | ---: | --- |
| 阿联酋联邦与各酋长国官方机构 | 11 | WAM、UAE Government、UAE MOFA、Abu Dhabi Media Office、Dubai Media Office、Dubai Government、Sharjah Government、Ajman Government、Ras Al Khaimah Government、Fujairah Government、Abu Dhabi Government |
| 阿联酋本地英文媒体 | 6 | The National、Gulf News、Khaleej Times、Arabian Business、Zawya、Dubai Eye |
| 阿联酋本地阿语媒体 | 9 | Al Ittihad、Al Khaleej、Al Bayan、Al Watan、Emarat Al Youm、Al Ain News、Sky News Arabia、24.ae、Al Roeya |
| 国际通讯社与地区主流媒体 | 16 | Reuters、AP、AFP、BBC、CNN、Sky News、Al Jazeera、The Guardian、Bloomberg、FT、NYT、Washington Post、Arab News、Asharq Al-Awsat、Middle East Eye、The New Arab |

其中 **23 家支持阿语**，**13 家进入评论白名单**，**8 家配置官方 RSS**，**8 家配置经实测可用的站点地图**，**20 家配置官方栏目页/站点地图独立发现**。另有 2 家政府官网因 TLS 被重置或响应头过大，仅保留 Bing News 索引发现并在来源状态中记录限制。

每家来源均记录官网、新闻栏目、评论栏目、RSS、站点地图、正文抽取规则和日期解析规则。发现优先级为：

1. 官方 RSS / 公开 API；
2. 媒体新闻与评论栏目页；
3. 合法可访问的站点地图；
4. Bing News 公开 RSS 用于补充发现。

NewsNow 只用于发现，最终正式条目会过滤 `newsnow.co.uk` 跳转链接，不把聚合平台当作原文来源。中国媒体及其海外版本（新华社、CCTV、China Daily、CGTN、Global Times、People's Daily、SCMP 等）从外媒涉华栏目排除。

## 三、分类、评分与去重

### 事件框架分类

`lib/monitor.mjs` 中的 `analyzeEventFrame` 提取事件主体、主要行为、涉及国家/地区、政策影响和作用范围，再由 `assignMonitorCategory` 执行互斥规则：

- 中美等第三国外交，即使描述提及阿联酋，也只能进入外媒涉华；
- 阿联酋外交部针对国际事件的声明进入阿联酋外交；
- 中阿双边外交进入阿联酋外交并添加"涉华"辅助标签；
- 伊朗、伊拉克、黎巴嫩等国国内新闻不能仅因地处中东归入阿联酋外交；
- 阿联酋国家战略企业或主权基金在能源、港口、科技、供应链等领域的海外投资进入涉阿国际热点，普通企业海外商业投资判为无关；
- 普通交通执法、天气预警、节庆书展、礼节活动、房地产行情、企业融资并购、居民个人故事、小型地震和事故善后等低价值内容由硬规则和 AI 双重排除；
- 正文获取失败、发布时间缺失和分类不确定分别进入正文异常池、时间待核验池与人工复核池；只有政治外交价值较高且经 AI 二次复核仍无法判断的新闻才进入人工复核。

### 100 分重要性评分

| 维度 | 满分 |
| --- | ---: |
| 政治、外交及社会影响 | 35 |
| 与监测主题的相关程度 | 25 |
| 来源权威性 | 15 |
| 独立媒体交叉报道 | 15 |
| 时效性 | 10 |

评分不读取搜索热度或社交媒体热度。国家元首重要政策活动、新法律、重大外交声明、地区安全变化和大国关系获得主要权重；礼节性探访、一般慰问、普通商业资讯和消费类活动降权或由硬性过滤排除。主题相关度会随政治外交影响动态变化，避免把所有涉华消费稿一律评为高相关。

### 跨语言语义去重

- 标题与译文分别做词形归一化（签署/达成/conclude/sign、协议/协定/pact/agreement 等），并结合事件实体、动作、数字和主题冲突保护进行跨语言聚合。
- AI 初判和二次复核输出统一的英文 `event_key` 事件指纹，用于跨批次、跨语言合并同一事件；同一事件只展示一条，并保留全部有效原文链接。
- 合并后自动重算独立来源数量、独立媒体交叉报道分和总分；通讯社稿件重复转载不计为独立报道。
- 通过了中美贸易休战、阿布扎比城市规划委员会等英阿同事件聚合测试，以及稀土出口限制与芯片法案、贸易政策与股市反应不误合并测试。

## 四、阿语独立采集

- `lib/arabic.mjs` 实现阿语字母变体、附加符号、延长线、波斯/阿拉伯数字、常见人名地名拼写的归一化；仅用于搜索、识别、日期解析与去重，不修改展示原文。
- `normalizeDate` 支持阿语月份、阿语数字、12 小时制（ص/م）、`DD/MM/YYYY` 与无时区日期，无时区时按阿布扎比 UTC+4 解析。
- `lib/feeds.mjs` 定义独立阿语关键词组（内政 8 项、外交 8 项、涉华 6 项、国际热点 7 项）并接入 Bing News 阿语检索。
- `lib/direct-discovery.mjs` 解析阿语媒体栏目页与站点地图，支持官方门户新闻路径过滤；仅保留文章路径，排除活动、服务、开放数据与政策说明页面。
- 官方 RSS：Khaleej Times、Sky News Arabia、Al Watan、BBC、Sky News、Al Jazeera、The Guardian、Arab News。

## 五、OpenAI 服务与 AI 处理

- 正式使用 OpenAI API，已移除 GitHub Models 与 `models: read` 权限；API Key 只从 GitHub Actions Secrets 的 `OPENAI_API_KEY`（或 `AI_API_KEY`）读取，不进入前端、公开代码和日志。
- 默认模型 `gpt-4.1-mini`，可通过 `AI_MODEL`、`AI_BASE_URL` 切换到兼容接口。
- 新闻批量初判：一次分析 12 条，校正中文标题与摘要，给出 relevance、四分类、event_key 事件指纹、次分类标签、political_impact(0-35)、topic_relevance(0-25)、confidence 和理由。
- 二次复核：对规则/AI 冲突、低置信度、AI 返回 review 或低置信无关判断的高价值新闻，按每批 6 条自动复核，不设 20 条硬上限；仅在全局预算耗尽时停止调用，并优先把高价值不确定线索保留到人工复核。
- 重要性最终分仍为 100 分：AI 估计政治外交影响与主题相关度，代码计算来源权威性、独立媒体交叉报道和时效性。
- 评论全文综述：仅基于完整正文生成 320-380 汉字综述、核心观点、至少 2 条论据、主题标签；校验字数、归因、编码、数字与原文一致性、观点归属和主题覆盖。
- 缓存与费用控制：AI 新闻初判、二次复核、评论索引按“单条校验通过后才写入”的粒度缓存，评论综述仅缓存通过质量校验的版本；缓存位于 `.cache/ai-cache.json`；Actions 使用 `actions/cache` 跨运行复用。每轮默认最多 90 次调用，每日最多 600 次、估算预算 12 美元；输入字符、任务调用和每日费用超出上限时停止调用并保留索引/规则降级。
- 费用按配置单价估算（默认 gpt-4.1-mini 输入 0.4 美元/百万 tokens、输出 1.6 美元/百万 tokens），最终以 OpenAI 账单为准；真实 token 用量、缓存命中、估算费用写入 latest.json 的 aiUsage 与 aiReport。
- 推送代码时工作流运行一次轻量 AI 探测，写入 ai-probe.json，验证模型访问与最小 Chat Completions 实际调用；精确剩余额度以 OpenAI 账单页为准。

## 六、抓取、缓存与失败降级

- 请求使用明确 User-Agent、Accept-Language、12 秒源超时、15 秒文章超时；失败重试 1 次，403/404 等 4xx 不重试。
- 按域名限速：来源请求 260 ms、文章请求 320 ms；抓取任务并发 4、正文任务并发 3。
- RSS 缓存 10 分钟；正文成功缓存 12 小时，失败缓存 30 分钟；翻译缓存跨运行复用。
- 单个源失败不影响整体；首页可达但正文不可用时区分"连接正常无新增""抓取失败""正文提取失败"。
- 数据源统计按真实媒体/机构计数，不把多个 Bing RSS 搜索任务算作多家媒体。

## 七、本地运行与命令

需要 Node.js 20 或更高版本（Actions 使用 Node 22）：

```powershell
cd D:\ai
node server.mjs
```

打开 http://localhost:3000 。手机访问需使用局域网 IP 和 `HOST=0.0.0.0`（默认已为 0.0.0.0）。

生成静态数据：

```powershell
node scripts/generate-static.mjs
node scripts/validate-output.mjs
```

运行测试与审计：

```powershell
node --test
node scripts/audit-sources.mjs
node scripts/audit-links.mjs
node scripts/generate-icons.mjs
```

## 八、GitHub Actions 与 Pages

工作流：`.github/workflows/update-news.yml`

每次运行依次执行：回归测试 → 真实抓取与静态生成 → 发布前质量校验 → 历史持久化 → 上传并部署 GitHub Pages。定时任务每 15 分钟运行，电脑关机后手机仍可访问。

在仓库 `Settings → Secrets and variables → Actions` 配置 `OPENAI_API_KEY`：

- Secret `OPENAI_API_KEY`：OpenAI 账户密钥，默认模型 `gpt-4.1-mini`；
- 可选 Secret `AI_API_KEY`，变量 `AI_BASE_URL`、`AI_MODEL` 指向兼容 OpenAI 的接口。

工作流已彻底停用 GitHub Models。若 OpenAI 调用失败，系统保留规则降级、失败记录和评论索引，不会伪造内容。若 GitHub Actions 无法访问媒体正文，可在可合法访问正文的本地环境运行 `node scripts/collect-commentary-local.mjs` 生成 `public/data/commentary-local.json` 并提交，Actions 会自动合并全文综述与索引。

## 九、第三轮验收指标

第三轮验收以线上 `public/data/latest.json`、`public/data/ai-probe.json` 与 GitHub Actions 实际运行日志为准，重点核对：OpenAI 探测成功、AI 初判/二次复核调用量、人工复核数量下降、评论全文数量与评论索引数量、独立媒体覆盖、抓取成功率和估算费用。

## 十、已知限制

- Reuters、AP、Bloomberg、FT、Sky News 等站点对自动访问返回 401/403，系统按规则跳过正文，不绕过付费墙或验证码。
- Dubai Government 与 Abu Dhabi Government 官网存在 TLS 重置/响应头超限，当前仅使用 Bing News 索引发现。
- 本地未配置 OPENAI_API_KEY 时 AI 自动降级到规则分类；评论只保留索引，不生成综述。
- GitHub Actions 访问阿联酋部分媒体正文可能遭遇 403/超时；已提供用户授权的本地/独立后端采集脚本 `scripts/collect-commentary-local.mjs`，不绕过付费墙、验证码或访问控制。
- 新闻摘要在免费机器翻译基础上增加事实句优先选择、宗教套话清理和完整句断句，个别专有名词或数字仍可能存在翻译瑕疵；评论综述使用更严格的全文 AI 与数字一致性校验。
- X/Twitter 等需要登录或付费 API 的社交账号未接入，避免不可靠抓取。
- 分类由规则、事件框架与 OpenAI 初判/二次复核共同完成，不等同于人工编辑终审；仅确有政治外交价值且自动判断仍不确定的少量样本进入人工复核。
