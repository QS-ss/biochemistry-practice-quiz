import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceDefinitions = [
  {
    scope: "legacy721",
    label: "721 综合原库",
    path: path.join(root, "data", "legacy-721.json")
  },
  {
    scope: "chapter514",
    label: "514 章节测验",
    path: path.join(root, "data", "chapter-514.json")
  }
];

function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLocaleLowerCase("zh-CN")
    .replace(/[\p{P}\p{S}\p{Z}\p{Cf}]/gu, "");
}

function stemKey(question) {
  let text = String(question.question ?? "").trim();
  while (/^[（(][^）)]{1,40}[）)]/.test(text)) {
    text = text.replace(/^[（(][^）)]{1,40}[）)]/, "");
  }
  return normalizeText(text);
}

function judgmentValue(value) {
  const text = String(value ?? "").trim();
  if (["对", "正确", "A", "true", "TRUE"].includes(text)) return "对";
  if (["错", "错误", "B", "false", "FALSE"].includes(text)) return "错";
  return "";
}

function answerTexts(question) {
  const answer = String(question.answer ?? "").trim();
  if (!answer) return null;
  if (question.type === "判断题") {
    return [judgmentValue(answer)].filter(Boolean);
  }
  if (question.type === "论述题") {
    return [normalizeText(answer)].filter(Boolean);
  }
  return [...answer.toUpperCase()]
    .map((key) => question.options?.[key])
    .map(normalizeText)
    .filter(Boolean)
    .sort();
}

function semanticKey(question) {
  const texts = answerTexts(question);
  return texts?.length ? JSON.stringify([...new Set(texts)].sort()) : null;
}

function readableAnswer(question) {
  const answer = String(question.answer ?? "").trim();
  if (!answer) return "";
  if (question.type === "判断题") return `${answer}（${judgmentValue(answer) || "无法识别"}）`;
  const texts = [...answer.toUpperCase()]
    .map((key) => question.options?.[key])
    .filter(Boolean);
  return texts.length ? `${answer}（${texts.join("；")}）` : answer;
}

function chooseRepresentative(records) {
  const official = records.find(
    (record) => record.answerSource === "官方答案" && semanticKey(record)
  );
  if (official) return official;
  return (
    records.find((record) => record.scope === "chapter514" && record.question?.trim()) ||
    records.find((record) => record.question?.trim()) ||
    records[0]
  );
}

const sourceData = [];
for (const definition of sourceDefinitions) {
  const parsed = JSON.parse(await readFile(definition.path, "utf8"));
  const questions = Array.isArray(parsed) ? parsed : parsed.questions;
  if (!Array.isArray(questions)) {
    throw new Error(`${definition.path} 缺少 questions 数组`);
  }
  for (const question of questions) {
    sourceData.push({
      ...question,
      scope: definition.scope,
      sourceLabel: definition.label
    });
  }
}

const groups = new Map();
const groupOrder = [];
for (const record of sourceData) {
  const normalizedStem = stemKey(record);
  const key = normalizedStem
    ? `${record.type}:${normalizedStem}`
    : `blank:${record.scope}:${record.id}`;
  if (!groups.has(key)) {
    groups.set(key, []);
    groupOrder.push(key);
  }
  groups.get(key).push(record);
}

const merged = groupOrder.map((key) => {
  const records = groups.get(key);
  const answered = records.filter((record) => semanticKey(record));
  const variantsBySemantic = new Map();
  for (const record of answered) {
    const semantic = semanticKey(record);
    if (!variantsBySemantic.has(semantic)) variantsBySemantic.set(semantic, []);
    variantsBySemantic.get(semantic).push(record);
  }
  const answerConflict = variantsBySemantic.size > 1;
  const representative = chooseRepresentative(records);
  const sourceScopes = [...new Set(records.map((record) => record.scope))];
  const chapters = [
    ...new Set(records.map((record) => String(record.chapter ?? "").trim()).filter(Boolean))
  ];
  const answerVariants = [...variantsBySemantic.values()].map((variantRecords) => {
    const first = variantRecords.find((record) => record.answerSource === "官方答案") || variantRecords[0];
    return {
      answer: String(first.answer ?? ""),
      answerText: readableAnswer(first),
      answerSource: first.answerSource,
      sourceLabels: [...new Set(variantRecords.map((record) => record.sourceLabel))],
      sourceRefs: variantRecords.map((record) => `${record.scope}#${record.id}`)
    };
  });
  return {
    id: 0,
    type: representative.type,
    question: String(representative.question ?? "").trim(),
    options: representative.options && typeof representative.options === "object"
      ? representative.options
      : {},
    answer: String(representative.answer ?? ""),
    answerSource: answerConflict ? "答案来源冲突（待核实）" : String(representative.answerSource ?? ""),
    answerConflict,
    answerVariants,
    sourceScopes,
    sourceLabels: [...new Set(records.map((record) => record.sourceLabel))],
    sourceRefs: records.map((record) => ({
      scope: record.scope,
      label: record.sourceLabel,
      id: Number(record.id)
    })),
    chapters
  };
});

merged.forEach((question, index) => {
  question.id = index + 1;
});

const legacyCount = merged.filter((question) => question.sourceScopes.includes("legacy721")).length;
const chapterCount = merged.filter((question) => question.sourceScopes.includes("chapter514")).length;
const overlapCount = merged.filter(
  (question) =>
    question.sourceScopes.includes("legacy721") && question.sourceScopes.includes("chapter514")
).length;
const officialCount = merged.filter(
  (question) => !question.answerConflict && question.answerVariants.some((variant) => variant.answerSource === "官方答案")
).length;
const conflictCount = merged.filter((question) => question.answerConflict).length;
const noAnswerCount = merged.filter((question) => question.answerVariants.length === 0).length;
const referenceOnlyCount = merged.filter(
  (question) =>
    !question.answerConflict &&
    question.answerVariants.length > 0 &&
    !question.answerVariants.some((variant) => variant.answerSource === "官方答案")
).length;
const blankStemCount = merged.filter((question) => !question.question).length;

const output = {
  title: "医学生物化学与分子生物学综合题库",
  sourceCount: sourceData.length,
  stats: {
    canonicalTotal: merged.length,
    sourceEntries: sourceData.length,
    mergedDuplicates: sourceData.length - merged.length,
    legacy721: legacyCount,
    chapter514: chapterCount,
    overlap: overlapCount,
    officialAnswers: officialCount,
    referenceOnly: referenceOnlyCount,
    answerConflicts: conflictCount,
    noAnswers: noAnswerCount,
    blankStems: blankStemCount
  },
  questions: merged
};

const outputPath = path.join(root, "data", "questions.json");
await writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");
console.log(
  `Merged ${sourceData.length} source entries into ${merged.length} questions; overlap ${overlapCount}; answer conflicts ${conflictCount}; blank stems ${blankStemCount}.`
);
