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
3. 工作流仅使用 OpenAI API，已移除 GitHub Models 与 `models: read` 权限；密钥不会输出到日志或前端，推送时探测结果写入 `public/data/ai-probe.json`。
4. 默认每轮最多 90 次、每日最多 600 次调用、估算预算 12 美元，AI 结果和用量通过 `actions/cache` 跨运行复用；调用失败时自动降级到规则分类，并在"落选评论综述"记录原因。
5. 评论正文暂不可获取时，系统保留符合主题的"最新评论索引"，不会用标题或摘要编造全文综述。

## GitHub Actions 无法访问部分媒体正文时的本地授权采集

GitHub Actions 可能被 Al Khaleej、Gulf News、Al Bayan 等站点以 403 或连接超时限制。系统不绕过付费墙、验证码或访问控制，可在你拥有合法访问权限的本机或独立后端执行以下步骤：

1. 在本机设置环境变量 `OPENAI_API_KEY`（不要写入文件或提交到 Git）。
2. 在项目目录执行 `node scripts/collect-commentary-local.mjs`；脚本会使用阿联酋媒体白名单、完整正文门槛和同一套 OpenAI 综述/质量校验流程，生成 `public/data/commentary-local.json`。
3. 检查该文件中的全文综述、索引、失败记录与 `aiUsage`，确认内容真实后提交并推送：
   ```powershell
   git add public/data/commentary-local.json
   git commit -m "Add authorized local commentary snapshot"
   git push origin main
   ```
4. GitHub Actions 下次运行 `scripts/generate-static.mjs` 时会自动合并本地全文综述与云端索引；不需要把密钥交给 Actions，密钥也不要写入仓库。
5. 独立后端可按同样方式定时运行该脚本，或通过 GitHub API 提交生成的 `commentary-local.json`。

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
node scripts/probe-ai.mjs
node scripts/collect-commentary-local.mjs
```

生成文件：

- `public/data/latest.json`：当日监测载荷
- `public/data/history.json`：永久历史档案
- `public/data/source-audit.json`：来源可访问性审计证据
- `public/data/link-audit.json`：原文链接可达性审计证据
- `public/data/ai-probe.json`：OpenAI 模型访问与 Chat Completions 探测结果（推送时生成）
- `public/data/commentary-local.json`：可选的本地/授权后端评论快照

## 检查线上是否已部署最新版

1. 打开 **Actions** 页面，确认最新一次 `Update news and deploy` 成功。
2. 打开线上 `data/latest.json`，检查 `build.commit` 与最新提交 SHA 是否一致。
3. 检查页面标题为 `阿联酋新闻`，并确认每日新闻、媒体评论、历史档案三个板块可切换。
4. 手机浏览器打开线上地址，选择"添加到主屏幕"即可作为 PWA 使用；离线时至少能打开页面外壳。

## 历史数据与自动提交

- 工作日定时运行会更新当天历史；当天以最近一次成功运行结果为准；仅在本轮结果为空时保留上次记录。
- 工作流在新日期或阿布扎比时间 23 点提交 `public/data/history.json`；提交信息包含 `[skip ci]`，避免触发循环部署。
- `.cache/` 不进入 Git；Actions 通过 `actions/cache` 复用 RSS/正文/翻译/AI 缓存和每日用量状态。
