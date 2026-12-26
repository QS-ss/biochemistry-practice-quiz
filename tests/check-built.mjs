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
const dataLine = docsHtml.match(/const QUIZ_DATA = (.+);\r?\n/);
if (!dataLine) throw new Error("构建文件缺少内嵌 QUIZ_DATA");
const data = JSON.parse(dataLine[1]);
for (const asset of ["manifest.webmanifest", "sw.js", "icon-192.png", "icon-512.png"]) {
  const [main, docs] = await Promise.all([readFile(path.join(root, asset)), readFile(path.join(root, "docs", asset))]);
  if (!main.length || !main.equals(docs)) throw new Error(`离线文件缺失或不一致：${asset}`);
}
const checks = [
  ["V2 入口、学习记录和离线注册", docsHtml.includes("生化研习室") && docsHtml.includes("biochemistry-combined-offline-qbank-v2") && docsHtml.includes(".register('./sw.js'")],
  ["单文件内嵌题库插图与图标", docsHtml.includes("data:image/webp;base64,") && docsHtml.includes("data:image/svg+xml;base64,")],
  ["index、docs 与命名单文件完全一致", docsHtml === rootHtml && indexHtml === docsHtml],
  ["内嵌去重题库总数为 1093", data.total === 1093 && data.sourceCount === 1235],
  [
    "内嵌单选 859 / 多选 162 / 判断 71 / 论述 1",
    data.typeCounts.single === 859 &&
      data.typeCounts.multiple === 162 &&
      data.typeCounts.truth === 71 &&
      data.typeCounts.essay === 1
  ],
  ["官方答案 792 道", data.officialAnswers === 792 && data.questions.filter((question) => question.answerConfirmed).length === 792],
  ["个人参考作答 265 道", data.referenceAnswers === 265],
  ["答案冲突 14 道", data.answerConflicts === 14 && data.questions.filter((question) => question.answerConflict).length === 14],
  ["无答案题 22 道", data.noAnswerQuestions === 22 && data.questions.filter((question) => !question.referenceAvailable).length === 22],
  ["1082 道可练，11 道空白题干不进入自动练习", data.questions.filter((question) => question.canPractice).length === 1082 && data.questions.filter((question) => !question.canPractice).length === 11],
  ["冲突题不会自动判分", data.questions.filter((question) => question.answerConflict).every((question) => !question.answerConfirmed)],
  ["没有外部脚本或样式引用", !/<script[^>]+src=|<link[^>]+rel=["']stylesheet/i.test(docsHtml)],
  ["内嵌数据不保留 questionId、knowledgeId、myAnswer", !docsHtml.includes('"questionId"') && !docsHtml.includes('"knowledgeId"') && !docsHtml.includes('"myAnswer"')],
  ["包含综合题库本机存储命名空间", docsHtml.includes("biochemistry-combined-offline-qbank-20261222-v1")]
];

for (const [name, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
}
if (checks.some(([, ok]) => !ok)) process.exit(1);
console.log(`\n单文件检查通过：${Buffer.byteLength(docsHtml)} 字节。`);
