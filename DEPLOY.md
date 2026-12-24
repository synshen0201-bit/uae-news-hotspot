# 部署与手机访问说明

线上地址：https://synshen0201-bit.github.io/uae-news-hotspot/

## 当前部署流程

- 仓库：`synshen0201-bit/uae-news-hotspot`
- 工作流：`.github/workflows/update-news.yml`
- 发布目录：`public/`
- GitHub Pages Source 需设为 **GitHub Actions**。
- 工作流每 15 分钟自动运行：`node --test` → 真实抓取与静态生成 → `scripts/validate-output.mjs` → 历史持久化 → 部署 Pages。
- 电脑关机后，抓取、翻译、AI 综述和 Pages 更新均在 GitHub Actions 云端执行，手机直接访问线上地址即可。

## AI 综述凭据（推荐配置）

进入仓库 **Settings → Secrets and variables → Actions**：

1. 新建 Secret `OPENAI_API_KEY`（或 `AI_API_KEY`），填入可用的 OpenAI 或兼容接口密钥。默认模型为 `gpt-4.1-mini`。
2. 可选：在 Variables 中设置 `AI_BASE_URL` 与 `AI_MODEL` 以切换兼容服务。
3. 如果不配置额外 Secret，工作流会尝试用具有 `models: read` 权限的 `GITHUB_TOKEN` 调用 GitHub Models。
4. 若 AI 接口不可用，评论板块保持为空并在"评论综述失败记录"中显示原因，不会生成虚假摘要。

## 本地运行

```powershell
cd D:\ai
node server.mjs
```

打开 http://localhost:3000 。默认监听 `0.0.0.0`，同一局域网手机可用电脑局域网 IP:3000 访问；公网长期访问请使用 GitHub Pages 地址。

## 手动生成与验收

```powershell
node --test
node scripts/generate-static.mjs
node scripts/validate-output.mjs
node scripts/audit-sources.mjs
node scripts/audit-links.mjs
```

生成文件：

- `public/data/latest.json`：当日监测载荷
- `public/data/history.json`：永久历史档案
- `public/data/source-audit.json`：来源可访问性审计证据
- `public/data/link-audit.json`：原文链接可达性审计证据
- `public/data/ai-probe.json`：AI 端点连通性探测结果（推送时生成）

## 检查线上是否已部署最新版

1. 打开 **Actions** 页面，确认最新一次 `Update news and deploy` 成功。
2. 打开线上 `data/latest.json`，检查 `build.commit` 与最新提交 SHA 是否一致。
3. 检查页面标题为 `UAE Monitor · 阿联酋新闻与舆情监测平台`，并确认每日新闻、媒体评论、历史档案三个板块可切换。
4. 手机浏览器打开线上地址，选择"添加到主屏幕"即可作为 PWA 使用；离线时至少能打开页面外壳。

## 历史数据与自动提交

- 工作日定时运行会更新当天历史；当天以最近一次成功运行结果为准；仅在本轮结果为空时保留上次记录。
- 工作流在新日期或阿布扎比时间 23 点提交 `public/data/history.json`；提交信息包含 `[skip ci]`，避免触发循环部署。
- `.cache/` 不进入 Git，正文、RSS 与翻译缓存在 Actions 运行期间复用。
