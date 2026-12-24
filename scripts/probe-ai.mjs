// 在不生成新闻内容的前提下探测 AI 端点连通性，并把真实结果写入 Pages 数据目录。
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { probeAiService } from '../lib/monitor.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outFile = path.join(root, 'public', 'data', 'ai-probe.json');
let result;
try {
  result = await probeAiService();
} catch (error) {
  result = { configured: true, ok: false, error: error?.message || '未知探测错误' };
}
const payload = { checkedAt: new Date().toISOString(), ...result };
await mkdir(path.dirname(outFile), { recursive: true });
await writeFile(outFile, JSON.stringify(payload, null, 2), 'utf8');
console.log(JSON.stringify(payload, null, 2));
