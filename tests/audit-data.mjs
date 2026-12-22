import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = async (name) => {
  const parsed = JSON.parse(await readFile(path.join(root, "data", name), "utf8"));
  return Array.isArray(parsed) ? parsed : parsed.questions;
};
const [legacy, chapter, combinedRaw] = await Promise.all([
  load("legacy-721.json"),
  load("chapter-514.json"),
  load("questions.json")
]);
const checks = [];

function check(name, condition, detail = "") {
  checks.push({ name, ok: Boolean(condition), detail });
}

const legacyTypes = Object.groupBy(legacy, (question) => question.type);
const chapterTypes = Object.groupBy(chapter, (question) => question.type);
const combinedTypes = Object.groupBy(combinedRaw, (question) => question.type);
const official = combinedRaw.filter(
  (question) =>
    !question.answerConflict &&
    question.answerVariants.some((variant) => variant.answerSource === "官方答案")
);
const referenceOnly = combinedRaw.filter(
  (question) =>
    !question.answerConflict &&
    question.answerVariants.length > 0 &&
    !question.answerVariants.some((variant) => variant.answerSource === "官方答案")
);
const conflicts = combinedRaw.filter((question) => question.answerConflict);
const noAnswer = combinedRaw.filter((question) => question.answerVariants.length === 0);
const blankStem = combinedRaw.filter((question) => !question.question);
const sourceRefs = combinedRaw.flatMap((question) =>
  question.sourceRefs.map((ref) => `${ref.scope}#${ref.id}`)
);

check("721 原库共 721 条", legacy.length === 721, `实际 ${legacy.length}`);
check("721 原库题型仍为 594 / 124 / 3", legacyTypes["单选题"]?.length === 594 && legacyTypes["多选题"]?.length === 124 && legacyTypes["判断题"]?.length === 3);
check("514 章节库共 514 条", chapter.length === 514, `实际 ${chapter.length}`);
check("514 章节库题型仍为 372 / 73 / 68 / 1", chapterTypes["单选题"]?.length === 372 && chapterTypes["多选题"]?.length === 73 && chapterTypes["判断题"]?.length === 68 && chapterTypes["论述题"]?.length === 1);
check("1235 条来源记录全部进入合并结果", sourceRefs.length === 1235 && new Set(sourceRefs).size === 1235, `实际 ${sourceRefs.length}`);
check("合并后共 1093 道去重题", combinedRaw.length === 1093, `实际 ${combinedRaw.length}`);
check("题型为 859 / 162 / 71 / 1", combinedTypes["单选题"]?.length === 859 && combinedTypes["多选题"]?.length === 162 && combinedTypes["判断题"]?.length === 71 && combinedTypes["论述题"]?.length === 1);
check("721 来源筛选覆盖 676 道去重题", combinedRaw.filter((question) => question.sourceScopes.includes("legacy721")).length === 676);
check("514 来源筛选覆盖 496 道去重题", combinedRaw.filter((question) => question.sourceScopes.includes("chapter514")).length === 496);
check("两套来源重叠 79 道", combinedRaw.filter((question) => question.sourceScopes.length === 2).length === 79);
check("官方答案 792 道", official.length === 792, `实际 ${official.length}`);
check("个人参考作答 265 道", referenceOnly.length === 265, `实际 ${referenceOnly.length}`);
check("答案语义冲突 14 道", conflicts.length === 14, `实际 ${conflicts.length}`);
check("暂无答案 22 道", noAnswer.length === 22, `实际 ${noAnswer.length}`);
check("空白题干 11 道", blankStem.length === 11, `实际 ${blankStem.length}`);
check("答案状态相加等于总题数", official.length + referenceOnly.length + conflicts.length + noAnswer.length === combinedRaw.length);
check("合并题编号连续且唯一", combinedRaw.every((question, index) => question.id === index + 1));
check(
  "来源数据已剔除内部追踪与个人字段",
  [...legacy, ...chapter].every((question) => !("questionId" in question) && !("knowledgeId" in question) && !("myAnswer" in question))
);
check(
  "冲突题均保留至少两套不同语义答案",
  conflicts.every((question) => new Set(question.answerVariants.map((variant) => variant.answerText)).size > 1)
);

for (const item of checks) {
  console.log(`${item.ok ? "PASS" : "FAIL"}  ${item.name}${item.detail ? `（${item.detail}）` : ""}`);
}

if (checks.some((item) => !item.ok)) process.exit(1);
console.log(`\n题库审计通过：${combinedRaw.length} 道去重题，${sourceRefs.length} 条来源记录。`);
