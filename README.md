# UAE Monitor · 阿联酋新闻与舆情监测平台

面向专业政治外交新闻监测与舆情研究的单页 PWA。项目在原有公开 RSS 抓取、自动更新、中文翻译与历史数据基础上完成第二轮升级，重点强化媒体覆盖、阿拉伯语独立采集、事件级分类与评分、全文评论综述、数据质量校验和移动端工作台。

线上地址：https://synshen0201-bit.github.io/uae-news-hotspot/

## 一、页面结构

### 每日新闻

- 仅保留四个互斥分类：**阿联酋内政 / 阿联酋外交 / 外媒涉华 / 涉阿国际热点**；每条新闻只有一个主分类，无法确认主体和影响的内容进入待复核池。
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
- 质量校验覆盖字数、乱码与阿语残留、归因表达、数字与原文一致性、观点归属、主题覆盖和论据完整性。无法取得完整正文或未通过校验时，不编造综述，并在"评论综述失败记录"折叠面板说明原因。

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
- 阿联酋企业海外投资仅在能源、港口、科技、供应链等国家战略领域进入涉阿国际热点，普通海外投资进入待复核；
- 无法确认主体/行为/影响的内容进入待复核池。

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

- 标题与译文分别做词形归一化（签署/达成/conclude/sign、协议/协定/pact/agreement 等）。
- 结合事件实体、动作、数字和主题冲突保护进行跨语言聚合；同一事件保留多个原文链接。
- 通讯社稿件重复转载不计为独立报道，独立媒体交叉报道单独计分。
- 通过了中美贸易休战、阿布扎比城市规划委员会等英阿同事件聚合测试，以及稀土出口限制与芯片法案、贸易政策与股市反应不误合并测试。

## 四、阿语独立采集

- `lib/arabic.mjs` 实现阿语字母变体、附加符号、延长线、波斯/阿拉伯数字、常见人名地名拼写的归一化；仅用于搜索、识别、日期解析与去重，不修改展示原文。
- `normalizeDate` 支持阿语月份、阿语数字、12 小时制（ص/م）、`DD/MM/YYYY` 与无时区日期，无时区时按阿布扎比 UTC+4 解析。
- `lib/feeds.mjs` 定义独立阿语关键词组（内政 8 项、外交 8 项、涉华 6 项、国际热点 7 项）并接入 Bing News 阿语检索。
- `lib/direct-discovery.mjs` 解析阿语媒体栏目页与站点地图，支持官方门户新闻路径过滤；仅保留文章路径，排除活动、服务、开放数据与政策说明页面。
- 官方 RSS：Khaleej Times、Sky News Arabia、Al Watan、BBC、Sky News、Al Jazeera、The Guardian、Arab News。

## 五、AI 全文综述与凭据

- 显式 `OPENAI_API_KEY` / `AI_API_KEY` 优先；未配置时由 GitHub Actions 的 `GITHUB_TOKEN` 调用 GitHub Models（工作流声明 `models: read`）。
- 支持通过 `AI_BASE_URL`、`AI_MODEL` 切换兼容 OpenAI 的模型；GitHub Models 主端点返回非 JSON 时自动尝试兼容端点。
- 未配置凭据或模型不可用时，评论板块保持为空并在失败记录中标记原因，不会用截取翻译或标题编造摘要。
- 推送代码时工作流会执行一次轻量 AI 连通性探测，结果写入 `public/data/ai-probe.json`；探测只要求模型返回 JSON，不生成新闻内容。
- 本地开发可设置 `UAE_MONITOR_DISABLE_AI=1` 主动关闭 AI。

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

如需启用高质量评论综述，在仓库 `Settings → Secrets and variables → Actions` 配置：

- `OPENAI_API_KEY`（或 `AI_API_KEY`）：推荐，默认模型 `gpt-4.1-mini`；
- 可选变量 `AI_BASE_URL`、`AI_MODEL` 指向兼容 OpenAI 的接口。

若不配置额外 Secret，工作流会尝试使用具有 `models: read` 权限的 `GITHUB_TOKEN` 调用 GitHub Models；若该服务返回不可用，评论失败原因会公开显示，不会伪造内容。

## 九、最近一次本地验收快照（2026-12-24）

- 回归测试：42/42 通过。
- 真实抓取：新闻 24 条，24/24 标题已翻译，24/24 有 88–150 字摘要，阿语原稿 14 条，英语原稿 10 条；四分类互斥。
- 发现任务：45/45 成功，0 个连接失败；媒体健康：18 家有新增、18 家无新增、6 家正文提取失败、0 家未配置。
- 正文抽取：55 次尝试、40 次成功（72.7%）；失败来源包括 Reuters、AP、Sky News、WAM、MOFA 等 401/403/页面验证限制，均已降级。
- 来源审计：42 家、84 项检查，73 项通过；32 家首页可达，8/8 RSS 有效，8/8 站点地图有效。
- 原文链接审计：31 个唯一链接，31 个可达（0 阻断、0 失效）。
- 评论：本地无 AI 凭据，0 篇入选；真实候选与失败原因写入 `commentaryFailures`，待 GitHub Actions 云端验证。
- 待复核池：116 条（无法确认分类或正文失败），不影响正式新闻展示。

## 十、已知限制

- Reuters、AP、Bloomberg、FT、Sky News 等站点对自动访问返回 401/403，系统按规则跳过正文，不绕过付费墙或验证码。
- Dubai Government 与 Abu Dhabi Government 官网存在 TLS 重置/响应头超限，当前仅使用 Bing News 索引发现。
- 本地未配置 AI 密钥时评论为空；GitHub Actions 内 GitHub Models 的可用性需以实际运行结果为准。
- 新闻摘要使用免费机器翻译，个别专有名词或数字可能存在翻译瑕疵；评论综述使用更严格的全文 AI 与数字一致性校验。
- X/Twitter 等需要登录或付费 API 的社交账号未接入，避免不可靠抓取。
- 分类为可解释的规则与事件框架模型，不等同于人工编辑终审；边界样本保留在待复核池。
