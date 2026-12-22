import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const raw = JSON.parse(await readFile(path.join(root, "data", "questions.json"), "utf8"));
const questions = Array.isArray(raw) ? raw : raw.questions;
const checks = [];

function check(name, condition, detail = "") {
  checks.push({ name, ok: Boolean(condition), detail });
}

const counts = Object.groupBy(questions, (question) => question.type);
const bySource = Object.groupBy(questions, (question) => question.answerSource);
const official = questions.filter((question) => question.answerSource === "官方答案" && question.answer);
const reference = questions.filter((question) => question.answerSource !== "官方答案" && question.answer);
const noAnswer = questions.filter((question) => !String(question.answer ?? "").trim());
const blankStem = questions.filter((question) => !String(question.question ?? "").trim());

check("总题数为 514", questions.length === 514, `实际 ${questions.length}`);
check("单选题 372 道", counts["单选题"]?.length === 372, `实际 ${counts["单选题"]?.length || 0}`);
check("多选题 73 道", counts["多选题"]?.length === 73, `实际 ${counts["多选题"]?.length || 0}`);
check("判断题 68 道", counts["判断题"]?.length === 68, `实际 ${counts["判断题"]?.length || 0}`);
check("论述题 1 道", counts["论述题"]?.length === 1, `实际 ${counts["论述题"]?.length || 0}`);
check("官方答案 206 道", official.length === 206, `实际 ${official.length}`);
check("个人参考作答 286 道", reference.length === 286, `实际 ${reference.length}`);
check("暂无答案 22 道", noAnswer.length === 22, `实际 ${noAnswer.length}`);
check("原题源中的空白题干 11 道", blankStem.length === 11, `实际 ${blankStem.length}`);
check("保留全部 514 个原题编号", questions.every((question, index) => question.id === index + 1));
check(
  "已剔除 questionId、knowledgeId、myAnswer 等内部字段",
  questions.every(
    (question) =>
      Object.keys(question).sort().join(",") === "answer,answerSource,chapter,id,options,question,type"
  )
);
check(
  "未作答答案来源为 21 道",
  bySource["未作答（官方未公布）"]?.length === 21,
  `实际 ${bySource["未作答（官方未公布）"]?.length || 0}`
);

let answerProblems = 0;
for (const question of questions) {
  const keys = Object.keys(question.options || {});
  const answer = String(question.answer ?? "").trim();
  if (!answer) continue;
  if (question.type === "判断题") {
    if (!["对", "错", "正确", "错误", "A", "B", "true", "false"].includes(answer)) answerProblems += 1;
  } else if (question.type === "单选题" || question.type === "多选题") {
    if (!keys.length || ![...answer.toUpperCase()].every((key) => keys.includes(key))) answerProblems += 1;
  }
}
check("所有非空答案均可解析", answerProblems === 0, `异常 ${answerProblems} 题`);

for (const item of checks) {
  console.log(`${item.ok ? "PASS" : "FAIL"}  ${item.name}${item.detail ? `（${item.detail}）` : ""}`);
}

if (checks.some((item) => !item.ok)) process.exit(1);
console.log(`\n题库审计通过：${questions.length} 题。`);
