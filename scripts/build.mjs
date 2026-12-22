import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataPath = path.join(root, "data", "questions.json");
const source = JSON.parse(await readFile(dataPath, "utf8"));

if (!Array.isArray(source.questions)) throw new Error("data/questions.json 缺少 questions 数组");

const typeMap = {
  单选题: "single",
  多选题: "multiple",
  判断题: "truth"
};

function normalizeJudgment(value) {
  const text = String(value ?? "").trim();
  if (["对", "正确", "A", "1", "true", "TRUE"].includes(text)) return "A";
  if (["错", "错误", "B", "2", "false", "FALSE"].includes(text)) return "B";
  throw new Error(`无法识别判断题答案：${text}`);
}

function normalizeQuestion(row, index) {
  const globalId = index + 1;
  const type = typeMap[row.type];
  if (!type) throw new Error(`第 ${globalId} 题题型无法识别：${row.type}`);
  if (!row.question?.trim()) throw new Error(`第 ${globalId} 题缺少题干`);
  if (!row.options || typeof row.options !== "object") {
    throw new Error(`第 ${globalId} 题缺少选项`);
  }

  let options;
  let answer;
  if (type === "truth") {
    options = [
      { key: "A", text: "正确" },
      { key: "B", text: "错误" }
    ];
    answer = normalizeJudgment(row.answer);
  } else {
    options = Object.entries(row.options)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, text]) => ({ key: key.toUpperCase(), text: String(text).trim() }));
    answer = String(row.answer ?? "").toUpperCase().replace(/[^A-Z]/g, "");
  }

  if (!options.length) throw new Error(`第 ${globalId} 题没有选项`);
  if (!answer) throw new Error(`第 ${globalId} 题缺少答案`);
  const optionKeys = new Set(options.map((option) => option.key));
  if (![...answer].every((key) => optionKeys.has(key))) {
    throw new Error(`第 ${globalId} 题答案 ${answer} 不在选项中`);
  }
  if (type === "single" && answer.length !== 1) {
    throw new Error(`第 ${globalId} 题是单选题，但答案不是单个字母`);
  }
  if (type === "truth" && !["A", "B"].includes(answer)) {
    throw new Error(`第 ${globalId} 题判断题答案不是 A/B`);
  }

  const answerSource = String(row.answerSource ?? "尚未核实");
  const answerConfirmed = answerSource === "官方答案";
  const stem = String(row.question).trim();
  const sourceMatch = stem.match(/^[（(]([^）)]{2,40})[）)]/);
  const sourceLabel = sourceMatch?.[1] ?? "";
  const needsReview = !answerConfirmed;
  const reviewNote = needsReview
    ? "原整理稿将此题标记为“我的作答（官方未公布）”。系统只记录你的作答并展示原参考作答，不会把它当作官方答案或据此自动判错。"
    : "";
  const question = {
    globalId,
    id: Number(row.id) || globalId,
    type,
    source: sourceLabel,
    stem,
    options,
    answer,
    answerText: [...answer]
      .map((key) => options.find((option) => option.key === key)?.text)
      .filter(Boolean)
      .join("；"),
    answerSource,
    answerConfirmed,
    explanation: String(row.explanation ?? "").trim(),
    needsReview,
    reviewNote,
    homework: answerConfirmed ? "官方答案题" : "参考答案待公布",
    sourceKind: answerConfirmed ? "官方答案" : "用户参考作答",
    score: Number(row.score) || 2
  };
  question.searchText = [
    question.globalId,
    question.stem,
    question.source,
    question.homework,
    question.answerSource,
    question.answerText,
    question.explanation,
    ...question.options.map((option) => option.text)
  ]
    .join(" ")
    .toLocaleLowerCase("zh-CN");
  return question;
}

const questions = source.questions.map(normalizeQuestion);
const duplicateIds = questions.filter(
  (question, index) => questions.findIndex((item) => item.globalId === question.globalId) !== index
);
if (duplicateIds.length) throw new Error("题目编号重复");

const typeCounts = questions.reduce(
  (counts, question) => {
    counts[question.type] += 1;
    return counts;
  },
  { single: 0, multiple: 0, truth: 0 }
);
const unverifiedAnswers = questions.filter((question) => !question.answerConfirmed).length;
const payload = {
  title: "医学生物化学与分子生物学题库",
  subtitle: "721 题离线学习版",
  total: questions.length,
  sourceCount: questions.length,
  officialAnswers: questions.length - unverifiedAnswers,
  unverifiedAnswers,
  needsReview: unverifiedAnswers,
  missingExplanation: questions.filter((question) => !question.explanation).length,
  typeCounts,
  generatedAt: new Date().toISOString(),
  questions
};

const [template, styles, script] = await Promise.all([
  readFile(path.join(root, "src", "app.template.html"), "utf8"),
  readFile(path.join(root, "src", "app.css"), "utf8"),
  readFile(path.join(root, "src", "app.js"), "utf8")
]);

for (const marker of ["/*__STYLES__*/", "/*__SCRIPT__*/"]) {
  if (!template.includes(marker)) throw new Error(`模板缺少占位符 ${marker}`);
}

const dataLiteral = JSON.stringify(payload).replace(/</g, "\\u003c");
const scriptWithData = `const QUIZ_DATA = ${dataLiteral};\n${script}`;
const html = template
  .replace("/*__STYLES__*/", () => styles)
  .replace("/*__SCRIPT__*/", () => scriptWithData);

const outputPaths = [
  path.join(root, "index.html"),
  path.join(root, "docs", "index.html"),
  path.join(root, "医学生物化学题库-优化版.html")
];
await Promise.all(outputPaths.map((outputPath) => writeFile(outputPath, html, "utf8")));

console.log(`Built ${outputPaths[0]}`);
console.log(
  `Questions: ${payload.total}; single: ${typeCounts.single}; multiple: ${typeCounts.multiple}; truth: ${typeCounts.truth}; unverified answers: ${unverifiedAnswers}; bytes: ${Buffer.byteLength(html, "utf8")}`
);
