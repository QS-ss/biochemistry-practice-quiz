import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const docsPath = path.join(root, "docs", "index.html");
const rootPath = path.join(root, "医学生物化学题库-优化版.html");
const indexHtmlPath = path.join(root, "index.html");
const [docsHtml, rootHtml, indexHtml] = await Promise.all([
  readFile(docsPath, "utf8"),
  readFile(rootPath, "utf8"),
  readFile(indexHtmlPath, "utf8")
]);
const dataLine = docsHtml.match(/const QUIZ_DATA = (.+);\r?\n\(\(\) => \{/);
if (!dataLine) throw new Error("构建文件缺少内嵌 QUIZ_DATA");
const data = JSON.parse(dataLine[1]);
const checks = [
  ["index、docs 与命名单文件完全一致", docsHtml === rootHtml && indexHtml === docsHtml],
  ["内嵌题库总数为 721", data.total === 721],
  ["内嵌单选 594 / 多选 124 / 判断 3", data.typeCounts.single === 594 && data.typeCounts.multiple === 124 && data.typeCounts.truth === 3],
  ["94 道未公布答案题已标记为参考题", data.unverifiedAnswers === 94 && data.questions.filter((question) => question.answerConfirmed === false && question.needsReview).length === 94],
  ["没有外部脚本或样式引用", !/<script[^>]+src=|<link[^>]+rel=["']stylesheet/i.test(docsHtml)],
  ["数据中没有 taskId", !docsHtml.includes('"taskId"')],
  ["包含离线存储逻辑", docsHtml.includes("biochemistry-721-offline-qbank-20261222-v1")]
];

for (const [name, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
}
if (checks.some(([, ok]) => !ok)) process.exit(1);
console.log(`\n单文件检查通过：${Buffer.byteLength(docsHtml)} 字节。`);
