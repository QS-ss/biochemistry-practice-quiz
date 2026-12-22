import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = JSON.parse(await readFile(path.join(root, "data", "questions.json"), "utf8"));
const questions = source.questions;
const checks = [];

function check(name, condition, detail = "") {
  checks.push({ name, ok: Boolean(condition), detail });
}

const counts = Object.groupBy(questions, (question) => question.type);
const official = questions.filter((question) => question.answerSource === "官方答案");
const unverified = questions.filter((question) => question.answerSource !== "官方答案");

check("总题数为 721", questions.length === 721, `实际 ${questions.length}`);
check("单选题 594 道", counts["单选题"]?.length === 594, `实际 ${counts["单选题"]?.length || 0}`);
check("多选题 124 道", counts["多选题"]?.length === 124, `实际 ${counts["多选题"]?.length || 0}`);
check("判断题 3 道", counts["判断题"]?.length === 3, `实际 ${counts["判断题"]?.length || 0}`);
check("官方答案 627 道", official.length === 627, `实际 ${official.length}`);
check("官方未公布的个人作答 94 道", unverified.length === 94, `实际 ${unverified.length}`);
check("题目编号连续且唯一", questions.every((question, index) => question.id === index + 1));
check("已剔除内部 taskId/taskTitle", questions.every((question) => !("taskId" in question) && !("taskTitle" in question)));

let answerProblems = 0;
for (const question of questions) {
  const keys = Object.keys(question.options || {});
  const answer = String(question.answer ?? "");
  if (!question.question?.trim() || !keys.length || !answer) answerProblems += 1;
  if (question.type === "判断题") {
    if (!["对", "错"].includes(answer)) answerProblems += 1;
  } else if (![...answer.toUpperCase()].every((key) => keys.includes(key))) {
    answerProblems += 1;
  }
}
check("每题均有题干、选项与可解析答案", answerProblems === 0, `异常 ${answerProblems} 题`);

for (const item of checks) {
  console.log(`${item.ok ? "PASS" : "FAIL"}  ${item.name}${item.detail ? `（${item.detail}）` : ""}`);
}

if (checks.some((item) => !item.ok)) process.exit(1);
console.log(`\n题库审计通过：${questions.length} 题。`);
