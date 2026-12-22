import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataPath = path.join(root, "data", "questions.json");
const rawSource = JSON.parse(await readFile(dataPath, "utf8"));
const source = Array.isArray(rawSource) ? { questions: rawSource } : rawSource;

if (!Array.isArray(source.questions)) throw new Error("data/questions.json 缺少 questions 数组");

const typeMap = {
  单选题: "single",
  多选题: "multiple",
  判断题: "truth",
  论述题: "essay"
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
  const originalStem = String(row.question ?? "").trim();
  const hasStem = Boolean(originalStem);
  const sourceReferenceText = (row.sourceRefs || [])
    .map((ref) => `${ref.label} #${ref.id}`)
    .join("、");
  const stem = originalStem || `原题缺少题干（来源：${sourceReferenceText || `综合题库 #${globalId}`}）`;
  const optionsObject = row.options && typeof row.options === "object" ? row.options : {};

  let options;
  let answer;
  if (type === "truth") {
    options = [
      { key: "A", text: "正确" },
      { key: "B", text: "错误" }
    ];
    answer = String(row.answer ?? "").trim() ? normalizeJudgment(row.answer) : "";
  } else if (type === "essay") {
    options = [];
    answer = String(row.answer ?? "").trim();
  } else {
    options = Object.entries(optionsObject)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, text]) => ({ key: key.toUpperCase(), text: String(text).trim() }));
    answer = String(row.answer ?? "").toUpperCase().replace(/[^A-Z]/g, "");
  }

  if ((type === "single" || type === "multiple") && !options.length) {
    throw new Error(`第 ${globalId} 题没有选项`);
  }
  const optionKeys = new Set(options.map((option) => option.key));
  if (answer) {
    if ((type === "single" || type === "multiple") && ![...answer].every((key) => optionKeys.has(key))) {
      throw new Error(`第 ${globalId} 题答案 ${answer} 不在选项中`);
    }
    if (type === "single" && answer.length !== 1) {
      throw new Error(`第 ${globalId} 题是单选题，但答案不是单个字母`);
    }
    if (type === "truth" && !["A", "B"].includes(answer)) {
      throw new Error(`第 ${globalId} 题判断题答案不是 A/B`);
    }
  }

  const answerSource = String(row.answerSource ?? "尚未核实");
  const answerConfirmed = !row.answerConflict && answerSource === "官方答案" && Boolean(answer);
  const referenceAvailable = Boolean(answer);
  const sourceMatch = stem.match(/^[（(]([^）)]{2,40})[）)]/);
  const sourceLabel = sourceMatch?.[1] ?? "";
  const needsReview = !answerConfirmed || !hasStem;
  const reviewReasons = [];
  if (!hasStem) reviewReasons.push("原题库只保留了题型与编号，题干内容为空；页面不会虚构题干，也不能进入自动练习。");
  if (row.answerConflict) {
    const variants = Array.isArray(row.answerVariants) ? row.answerVariants : [];
    const details = variants
      .map((variant) => `${variant.sourceLabels?.join("、") || "来源"}: ${variant.answerText || variant.answer}`)
      .join("；");
    reviewReasons.push(`两套来源的语义答案不一致，综合题库不会自动择一判分，请结合教材或教师答案核实。${details ? `来源答案：${details}` : ""}`);
  } else if (!answerConfirmed && referenceAvailable) {
    reviewReasons.push("官方答案未单独列出；系统只保留原整理稿中的个人参考作答，不会把它当作官方答案或据此自动判错。");
  }
  if (!answerConfirmed && !referenceAvailable) {
    reviewReasons.push("官方答案未公布，原整理稿也没有可用的个人作答；本题不会自动判分，不计入正确率或错题本。");
  }
  const reviewNote = reviewReasons.join(" ");
  const answerText = answer
    ? [...answer]
        .map((key) => options.find((option) => option.key === key)?.text)
        .filter(Boolean)
        .join("；")
    : "";
  const question = {
    globalId,
    id: Number(row.id) || globalId,
    type,
    source: sourceLabel,
    stem,
    hasStem,
    canPractice: hasStem,
    options,
    answer,
    answerText,
    answerSource,
    answerConfirmed,
    referenceAvailable,
    answerConflict: Boolean(row.answerConflict),
    answerVariants: Array.isArray(row.answerVariants) ? row.answerVariants : [],
    sourceScopes: Array.isArray(row.sourceScopes) ? row.sourceScopes : [],
    sourceLabels: Array.isArray(row.sourceLabels) ? row.sourceLabels : [],
    sourceRefs: Array.isArray(row.sourceRefs) ? row.sourceRefs : [],
    chapters: Array.isArray(row.chapters) ? row.chapters : [],
    explanation: String(row.explanation ?? "").trim(),
    needsReview,
    reviewNote,
    homework: answerConfirmed
      ? "官方答案题"
      : row.answerConflict
        ? "答案冲突待核实"
        : referenceAvailable
          ? "个人参考作答"
          : "暂无可判答案",
    sourceKind: answerConfirmed
      ? "官方答案"
      : row.answerConflict
        ? "答案冲突"
        : referenceAvailable
          ? "个人参考作答"
          : "暂无答案",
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
    question.sourceLabels.join(" "),
    question.chapters.join(" "),
    question.answerVariants.map((variant) => `${variant.answer} ${variant.answerText}`).join(" "),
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
  { single: 0, multiple: 0, truth: 0, essay: 0 }
);
const unverifiedAnswers = questions.filter((question) => !question.answerConfirmed).length;
const noAnswerQuestions = questions.filter((question) => !question.referenceAvailable).length;
const referenceAnswers = questions.filter(
  (question) => !question.answerConfirmed && question.referenceAvailable && !question.answerConflict
).length;
const answerConflicts = questions.filter((question) => question.answerConflict).length;
const payload = {
  title: "医学生物化学与分子生物学综合题库",
  subtitle: `${questions.length} 题综合去重离线版`,
  total: questions.length,
  sourceCount: source.sourceCount,
  sourceStats: source.stats,
  officialAnswers: questions.length - unverifiedAnswers,
  unverifiedAnswers,
  referenceAnswers,
  answerConflicts,
  noAnswerQuestions,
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
  `Questions: ${payload.total}; single: ${typeCounts.single}; multiple: ${typeCounts.multiple}; truth: ${typeCounts.truth}; essay: ${typeCounts.essay}; official: ${payload.officialAnswers}; conflicts: ${answerConflicts}; no answer: ${noAnswerQuestions}; bytes: ${Buffer.byteLength(html, "utf8")}`
);
