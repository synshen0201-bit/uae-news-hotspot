import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMonitorPayload, buildHistoryArchive } from '../lib/monitor.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, '..');
const cacheDir = path.join(rootDir, '.cache');
const dataDir = path.join(rootDir, 'public', 'data');
const cacheHistoryFile = path.join(cacheDir, 'history.json');
const publicHistoryFile = path.join(dataDir, 'history.json');
const latestFile = path.join(dataDir, 'latest.json');

await mkdir(cacheDir, { recursive: true });
await mkdir(dataDir, { recursive: true });

// 合并已提交历史和本地缓存，仅接受 YYYY-MM-DD 合法日期，防止旧格式污染。
const fullHistory = { version: 1, updatedAt: null, days: {} };
try {
  const cached = JSON.parse(await readFile(cacheHistoryFile, 'utf8'));
  const cachedDays = Array.isArray(cached.days) ? cached.days : Object.values(cached.days || {});
  for (const day of cachedDays) if (/^\d{4}-\d{2}-\d{2}$/.test(day?.date || '')) fullHistory.days[day.date] = day;
  fullHistory.updatedAt = cached.updatedAt || null;
} catch {
  // 本地尚无缓存。
}
try {
  const published = JSON.parse(await readFile(publicHistoryFile, 'utf8'));
  const publishedDays = Array.isArray(published.days) ? published.days : Object.values(published.days || (published.recentDays || []));
  for (const day of publishedDays) if (/^\d{4}-\d{2}-\d{2}$/.test(day?.date || '') && !fullHistory.days[day.date]) fullHistory.days[day.date] = day;
  fullHistory.updatedAt = fullHistory.updatedAt || published.updatedAt || null;
} catch {
  // 首次运行时还没有公开历史文件。
}
await writeFile(cacheHistoryFile, JSON.stringify(fullHistory, null, 2), 'utf8');

const payload = await buildMonitorPayload({ force: true });
const historyArchive = await buildHistoryArchive();
const output = {
  ...payload,
  generatedAt: new Date().toISOString(),
  deploymentMode: 'static'
};

await writeFile(latestFile, JSON.stringify(output, null, 2), 'utf8');
await writeFile(publicHistoryFile, JSON.stringify(historyArchive, null, 2), 'utf8');

console.log(`已生成静态监测数据：新闻 ${output.news.length} 条，评论 ${output.commentary.length} 篇，历史 ${historyArchive.totalDays} 天。`);









