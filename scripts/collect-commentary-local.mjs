// 本地/独立后端授权采集：在可合法访问阿联酋媒体正文的环境中生成评论全文综述与索引快照。
// 运行前请在本机环境变量中设置 OPENAI_API_KEY（不要写入仓库或前端）；生成后提交 public/data/commentary-local.json，Actions 会自动合并到 Pages。
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectCommentarySnapshot } from '../lib/monitor.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outFile = path.join(root, 'public', 'data', 'commentary-local.json');
if (!process.env.OPENAI_API_KEY && !process.env.AI_API_KEY) {
  console.warn('[local-commentary] 未检测到 OPENAI_API_KEY/AI_API_KEY；本轮仍可生成评论索引，但无法生成全文综述。');
}
const snapshot = await collectCommentarySnapshot({ force: true });
await writeFile(outFile, JSON.stringify(snapshot, null, 2), 'utf8');
console.log(JSON.stringify({
  output: outFile,
  generatedAt: snapshot.generatedAt,
  provider: snapshot.provider,
  model: snapshot.model,
  commentaryFull: snapshot.commentary.length,
  commentaryIndex: snapshot.commentaryIndex.length,
  commentaryFailures: snapshot.commentaryFailures.length,
  aiUsage: snapshot.aiUsage ? { calls: snapshot.aiUsage.calls, successfulCalls: snapshot.aiUsage.successfulCalls, cacheHits: snapshot.aiUsage.cacheHits, inputTokens: snapshot.aiUsage.inputTokens, outputTokens: snapshot.aiUsage.outputTokens, estimatedCostUsd: snapshot.aiUsage.estimatedCostUsd } : null
}, null, 2));
