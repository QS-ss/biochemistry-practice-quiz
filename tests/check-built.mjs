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
  ["内嵌题库总数为 514", data.total === 514],
  [
    "内嵌单选 372 / 多选 73 / 判断 68 / 论述 1",
    data.typeCounts.single === 372 &&
      data.typeCounts.multiple === 73 &&
      data.typeCounts.truth === 68 &&
      data.typeCounts.essay === 1
  ],
  ["官方答案 206 道", data.officialAnswers === 206 && data.questions.filter((question) => question.answerConfirmed).length === 206],
  ["个人参考作答 286 道", data.referenceAnswers === 286],
  ["无答案题 22 道", data.noAnswerQuestions === 22 && data.questions.filter((question) => !question.referenceAvailable).length === 22],
  ["11 道空白题干不进入自动练习", data.questions.filter((question) => !question.canPractice).length === 11],
  ["没有外部脚本或样式引用", !/<script[^>]+src=|<link[^>]+rel=["']stylesheet/i.test(docsHtml)],
  ["内嵌数据不保留 questionId、myAnswer", !docsHtml.includes('"questionId"') && !docsHtml.includes('"myAnswer"')],
  ["包含 514 题本机存储命名空间", docsHtml.includes("biochemistry-514-offline-qbank-20261222-v1")]
];

for (const [name, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
}
if (checks.some(([, ok]) => !ok)) process.exit(1);
console.log(`\n单文件检查通过：${Buffer.byteLength(docsHtml)} 字节。`);
