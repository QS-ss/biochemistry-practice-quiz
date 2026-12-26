'use strict';
const bank = QUIZ_DATA.questions,
  byId = new Map(bank.map((q) => [q.id, q])),
  playable = bank.filter((q) => q.canPractice);
const gradeable = (q) =>
  !!(q?.canPractice && q.answerConfirmed && q.answer && !q.answerConflict && !flagged.has(q.id));
const marked = playable.filter(gradeable),
  numNotes = Object.keys(notes).length;
const typeNames = { single: '单选题', multiple: '多选题', truth: '判断题', essay: '论述题' };
const chapters = {
  2.6: ['蛋白质的结构与功能', 'Network'],
  3.9: ['酶', 'FlaskConical'],
  '4.10': ['糖代谢', 'Hexagon'],
  5.8: ['脂质代谢', 'Droplets'],
  6.6: ['氨基酸代谢', 'Boxes'],
  7.6: ['生物氧化', 'Zap'],
  8.6: ['核酸的结构与功能', 'Dna'],
  13.5: ['DNA 损伤与修复', 'Dna'],
  14.6: ['缺少题干', 'FileQuestionMark'],
  16.5: ['基因表达调控', 'Network'],
  17.7: ['细胞信号转导', 'Activity'],
  18.4: ['微量元素', 'Atom'],
  19.4: ['癌基因与抑癌基因', 'Microscope'],
  20.5: ['重组 DNA 技术', 'Dna'],
  23.4: ['维生素', 'Pill'],
  24.6: ['肝的生物化学', 'FlaskConical'],
  25.6: ['血液生物化学', 'HeartPulse'],
};
const scopes = {
  all: '全部题源',
  legacy721: '721 综合原库',
  chapter514: '514 章节测验',
  none: '原库未标章节',
  ...Object.fromEntries(Object.entries(chapters).map(([n, v]) => [n, `${n} · ${v[0]}`])),
};
const scopeMatch = (q, k) =>
  k === 'all' || q.sourceScopes.includes(k) || q.chapters.includes(k) || (k === 'none' && !q.chapters.length);
const homeChapters = Object.keys(chapters).filter((k) => k !== '14.6');
const chapterRows = Object.fromEntries(
  Object.keys(scopes).map((k) => [k, playable.filter((q) => scopeMatch(q, k))]),
);
const letter = (i) => String.fromCharCode(65 + i);
const optionKeys = (q) => q.options.map((o) => o.key);
const day = 86400000,
  stamp = (t = Date.now()) => {
    const d = new Date(t);
    return [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0'),
    ].join('-');
  };
const localDay = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return stamp(d);
};
function shuffle(list) {
  let r = [...list];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}
function optionOrder(q, mix) {
  const keys = optionKeys(q);
  if (
    !mix ||
    !gradeable(q) ||
    q.type === 'truth' ||
    q.options.some((o) =>
      /以上|上述|前[两三四]|[A-Fa-f][和与、+或及][A-Fa-f]|两者|选项|^[A-F][.．]\s/.test(o.text),
    )
  )
    return keys;
  const r = shuffle(keys);
  return r.join('') === keys.join('') ? r.slice(1).concat(r[0]) : r;
}
function matches(q, sel) {
  return gradeable(q) ? [...sel].sort().join('') === [...q.answer].sort().join('') : null;
}
const outcome = (x) => (x === true ? '答对' : x === false ? '答错' : '未计分');
const oldKey = 'biochemistry-combined-offline-qbank-20261222-v1',
  key = 'biochemistry-combined-offline-qbank-v2';
const intervals = [600000, day, 3 * day, 7 * day, 15 * day, 30 * day];
const defaults = () => ({
  version: 2,
  answered: {},
  history: [],
  daily: {},
  favorites: [],
  wrong: [],
  lastPracticeId: null,
  theme: 'light',
  goal: 20,
  examDate: '',
  review: {},
  memo: {},
  papers: [],
  exam: null,
  practice: null,
});
const validID = (id) => byId.has(Number(id));
const validTime = (x) =>
  Number.isFinite(Date.parse(x)) ? new Date(x).toISOString() : new Date().toISOString();
const int = (v, min, max, alt) => (Number.isInteger(+v) && +v >= min && +v <= max ? +v : alt);
function validSel(q, arr) {
  return [...new Set((Array.isArray(arr) ? arr : []).filter((k) => optionKeys(q).includes(k)))]
    .slice(0, q.type === 'multiple' ? 6 : 1)
    .sort();
}
const idsOnly = (arr) => [...new Set((Array.isArray(arr) ? arr : []).map(Number).filter(validID))];
// 校验导入记录中的题号、选项排列和断点，避免错配原题。
function cleanRun(a, isExam) {
  if (!a || !Array.isArray(a.ids) || !a.ids.length) return null;
  const ids = idsOnly(a.ids).filter((id) => (isExam ? gradeable(byId.get(id)) : byId.get(id).canPractice));
  if (
    ids.length !== a.ids.length ||
    !Number.isFinite(a.start) ||
    a.start < 0 ||
    a.start > 8640000000000000 ||
    (isExam &&
      (!Number.isFinite(a.end) ||
        a.end <= a.start ||
        a.end - a.start > 240 * 60000 ||
        a.end > 8640000000000000))
  )
    return null;
  const picks = {},
    orders = {};
  for (const id of ids) {
    const q = byId.get(id),
      ks = optionKeys(q),
      o = a.orders?.[id];
    orders[id] =
      Array.isArray(o) &&
      o.slice().sort().join('') === ks.join('') &&
      o.length === ks.length &&
      o.every((k) => ks.includes(k))
        ? o
        : ks;
    picks[id] = validSel(q, a.picks?.[id]);
  }
  return {
    ids,
    picks,
    orders,
    done: isExam ? [] : idsOnly(a.done).filter((id) => ids.includes(id) && picks[id].length),
    flags: idsOnly(a.flags).filter((id) => ids.includes(id)),
    i: int(a.i, 0, ids.length - 1, 0),
    start: a.start,
    end: isExam ? a.end : 0,
    label: String(a.label || '练习').slice(0, 55),
    mix: !!a.mix,
  };
}
function normalize(v) {
  if (
    !v ||
    typeof v !== 'object' ||
    ![1, 2].includes(v.version) ||
    !v.answered ||
    typeof v.answered !== 'object' ||
    Array.isArray(v.answered) ||
    !Array.isArray(v.history) ||
    !Array.isArray(v.favorites) ||
    !Array.isArray(v.wrong) ||
    !v.daily ||
    typeof v.daily !== 'object'
  )
    throw Error('invalid');
  const x = defaults();
  x.theme = v.theme === 'dark' ? 'dark' : 'light';
  x.favorites = idsOnly(v.favorites);
  x.wrong = idsOnly(v.wrong);
  x.lastPracticeId = validID(v.lastPracticeId) ? +v.lastPracticeId : null;
  const fix = (q, a) => {
    const selected = validSel(q, a.selected);
    return { selected, correct: gradeable(q) && selected.length ? matches(q, selected) : null };
  };
  for (const [k, a] of Object.entries(v.answered)) {
    const id = Number(k),
      q = byId.get(id);
    if (!q || !a || !q.canPractice) continue;
    const item = (x.answered[id] = {
      ...fix(q, a),
      attempts: int(a.attempts, 1, 1e7, 1),
      firstAt: validTime(a.firstAt),
      lastAt: validTime(a.lastAt),
    });
    if (item.correct !== null) {
      const r = v.review?.[k],
        level = int(r?.level, 0, 5, item.correct ? 1 : 0);
      x.review[id] = {
        level,
        due:
          Number.isFinite(r?.due) && r.due > 0 && r.due < 8640000000000000
            ? r.due
            : Date.parse(item.lastAt) + intervals[level],
      };
    }
  }
  x.history = v.history
    .filter((h) => h && validID(h.gid))
    .slice(0, 5000)
    .map((h) => ({
      gid: +h.gid,
      at: validTime(h.at),
      ...fix(byId.get(+h.gid), h),
      mode: h.mode === 'exam' ? 'exam' : 'practice',
    }));
  for (const [d, n] of Object.entries(v.daily))
    if (/^\d{4}-\d\d-\d\d$/.test(d)) x.daily[d] = int(n, 0, 1e7, 0);
  for (const [k, m] of Object.entries(v.memo || {}))
    if (validID(k) && typeof m === 'string' && m.trim()) x.memo[+k] = m.slice(0, 1800);
  x.goal = int(v.goal, 1, 500, 20);
  x.examDate =
    /^\d{4}-\d\d-\d\d$/.test(v.examDate) && Number.isFinite(Date.parse(v.examDate)) ? v.examDate : '';
  x.exam = cleanRun(v.exam, true);
  x.practice = cleanRun(v.practice, false);
  x.papers = (Array.isArray(v.papers) ? v.papers : [])
    .slice(0, 12)
    .map((p) => {
      const r = cleanRun(p, true);
      return r && Number.isFinite(p.finished) ? { ...r, finished: p.finished } : null;
    })
    .filter(Boolean);
  return x;
}
let state = defaults(),
  persistent = true,
  migrated = false;
try {
  const raw = localStorage.getItem(key),
    old = raw ? null : localStorage.getItem(oldKey);
  if (raw || old) {
    state = normalize(JSON.parse(raw || old));
    migrated = !!old;
  }
} catch {
  persistent = false;
}
function save() {
  if (!persistent) return false;
  try {
    localStorage.setItem(key, JSON.stringify(state));
    return true;
  } catch {
    persistent = false;
    warnStorage();
    return false;
  }
}
// 已到期再答对才增加复习间隔；提前重刷不重复升阶。
function record(id, sel, mode, t = Date.now()) {
  const q = byId.get(id),
    selected = [...sel].sort(),
    correct = matches(q, selected),
    at = new Date(t).toISOString(),
    prev = state.answered[id];
  state.answered[id] = {
    selected,
    correct,
    attempts: (prev?.attempts || 0) + 1,
    firstAt: prev?.firstAt || at,
    lastAt: at,
  };
  if (correct === false && !state.wrong.includes(id)) state.wrong.unshift(id);
  if (correct !== null) {
    const r = state.review[id];
    if (!correct || !r || r.due <= t || !r.level) {
      const level = correct ? Math.min((r?.level || 0) + 1, 5) : 0;
      state.review[id] = { level, due: t + intervals[level] };
    }
  }
  state.history.unshift({ gid: id, selected, correct, at, mode });
  state.history.length = Math.min(state.history.length, 5000);
  state.daily[stamp(t)] = (state.daily[stamp(t)] || 0) + 1;
  if (mode !== 'exam') state.lastPracticeId = id;
}
function dueIds() {
  return Object.keys(state.review)
    .map(Number)
    .filter((id) => state.review[id].due <= Date.now())
    .sort((a, b) => state.review[a].due - state.review[b].due);
}
function latestStats(qs = playable) {
  let done = 0,
    right = 0,
    graded = 0;
  for (const q of qs) {
    const a = state.answered[q.id];
    if (!a) continue;
    done++;
    if (a.correct !== null) {
      graded++;
      if (a.correct) right++;
    }
  }
  return {
    done,
    right,
    graded,
    total: qs.length,
    acc: graded ? Math.round((right / graded) * 100) + '%' : '—',
    pc: qs.length ? Math.round((done / qs.length) * 100) : 0,
  };
}
function streak() {
  let n = 0,
    off = state.daily[localDay()] ? 0 : -1;
  while (state.daily[localDay(off - n)]) n++;
  return n;
}
function makeRun(ids, label, mix = false, minutes = 0) {
  const start = Date.now();
  return {
    ids,
    label,
    mix,
    i: 0,
    done: [],
    flags: [],
    picks: {},
    orders: Object.fromEntries(ids.map((id) => [id, optionOrder(byId.get(id), mix)])),
    start,
    end: minutes ? start + minutes * 60000 : 0,
  };
}
function report(r) {
  const bad = [],
    skipped = [],
    right = [];
  for (const id of r.ids) {
    const sel = r.picks[id];
    if (!sel?.length) skipped.push(id);
    else if (matches(byId.get(id), sel)) right.push(id);
    else bad.push(id);
  }
  return { bad, skipped, right, score: Math.round((1000 * right.length) / r.ids.length) / 10 };
}
