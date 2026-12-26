'use strict';
const standaloneFile =
  location.protocol === 'file:' || !/\/(?:index\.html)?$/.test(location.pathname);
if (!standaloneFile) {
  const manifest = document.createElement('link');
  manifest.rel = 'manifest';
  manifest.href = './manifest.webmanifest';
  document.head.append(manifest);
}
const $ = (s) => document.querySelector(s),
  app = $('#app'),
  box = $('#modal');
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (s) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[s],
  );
const icon = (id, size = 19) =>
  `<svg width="${size}" height="${size}" aria-hidden="true" class="ico"><use href="#i${id}"></use></svg>`;
const button = (act, txt, cls = 'btn', extra = '') =>
  `<button class="${cls}" data-act="${act}" ${extra}>${txt}</button>`;
const link = (go, txt, cls = 'btn') => `<button class="${cls}" data-go="${go}">${txt}</button>`;
const tag = (txt, cls = '') => `<span class="tag ${cls}">${txt}</span>`;
const pill = (name, clr = 'teal') => `<span class="swatch ${clr}">${icon(name, 21)}</span>`;
const progress = (n) => `<div class="track"><i style="width:${Math.max(0, Math.min(100, n))}%"></i></div>`;
const ring = (pc, num, small = '') =>
  `<div class="ring" style="--arc:${Math.min(100, pc) * 3.6}deg"><div><strong>${num}</strong><small>${small}</small></div></div>`;
const dt = (t) =>
  new Date(t).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
const clock = (ms) => {
  const t = Math.max(0, Math.ceil(ms / 1000));
  return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
};
const distance = (t) => {
  const a = t - Date.now();
  return a <= 0
    ? '已到期'
    : a < 3600000
      ? Math.ceil(a / 60000) + ' 分钟后'
      : a < day
        ? Math.ceil(a / 3600000) + ' 小时后'
        : dt(t);
};
const today = () => state.daily[localDay()] || 0;
const opt = (obj, value) =>
  Object.entries(obj)
    .map(([v, t]) => `<option value="${esc(v)}" ${String(value) === v ? 'selected' : ''}>${esc(t)}</option>`)
    .join('');
const select = (name, obj, v, label) => `<label>${label}<select id="${name}">${opt(obj, v)}</select></label>`;
const countText = (n) => Number(n).toLocaleString('en-US');
const title = (t, s = '', action = '') =>
  `<div class="title"><div><h1>${t}</h1>${s ? `<p>${s}</p>` : ''}</div>${action}</div>`;
const head = (t, right = '') => `<div class="between section-head"><h2>${t}</h2>${right}</div>`;
const empty = (text, sub = '', action = '') =>
  `<div class="empty">${pill('BookOpen')}<h3>${text}</h3><p>${sub}</p>${action}</div>`;
const tabs = (obj, current, kind) =>
  `<div class="tabs">${Object.entries(obj)
    .map(([k, v]) => button(kind, v, current === k ? 'active' : '', `data-value="${k}"`))
    .join('')}</div>`;
let toastTimer;
function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3000);
}
function warnStorage() {
  $('#warning').hidden = persistent;
  $('#warning').textContent = '浏览器未能保存或恢复记录。当前更改只在本页有效，请及时导出备份。';
}
function modal(heading, html, wide = false) {
  box.className = wide ? 'wide' : '';
  box.innerHTML = `<div class="between section-head"><h2 id="modal-title">${heading}</h2>${button('close', icon('X'), 'icon', 'aria-label="关闭"')}</div>${html}`;
  if (!box.open) box.showModal();
  box.scrollTop = 0;
}
function confirmAction(t, desc, action, yes, red = false) {
  modal(
    t,
    `<p>${desc}</p><div class="actions end">${button('close', '取消')}${button(action, yes, red ? 'btn danger' : 'btn primary')}</div>`,
  );
}
const navItems = {
  home: ['House', '学习首页', '首页'],
  practice: ['NotebookPen', '专项练习', '练习'],
  exam: ['ClipboardList', '模拟考试', '考试'],
  review: ['BookMarked', '复习本', '复习本'],
  records: ['ChartNoAxesColumn', '学习记录', '记录'],
};
let page = 'home',
  reviewTab = 'due',
  libFilter = 'all',
  libScope = 'all',
  libType = 'all',
  query = '',
  limit = 20,
  showAll = false,
  setup = { scope: 'all', type: 'all', status: 'all', order: 'seq', limit: '20', query: '', mix: false },
  paperIndex = 0,
  examFilter = 'all',
  finishedPractice = null,
  cacheOK = false,
  cacheFailed = false,
  installEvent = null,
  queued = null;
function theme() {
  document.documentElement.dataset.theme = state.theme;
  $('#theme').innerHTML = icon(state.theme === 'dark' ? 'Sun' : 'Moon');
  $('#settings').innerHTML = icon('Settings2');
  $('meta[name=theme-color]').content = state.theme === 'dark' ? '#102424' : '#007b75';
}
function shell() {
  document.body.dataset.page = page;
  for (const el of document.querySelectorAll('header .logo,header #offline,header #settings'))
    el.disabled = page === 'examrun';
  $('#nav').innerHTML = Object.entries(navItems)
    .map(
      ([k, [i, t, m]]) =>
        `<button data-go="${k}" ${page === k || (page === 'running' && k === 'practice') || (page === 'result' && k === 'exam') ? 'aria-current="page"' : ''}>${icon(i, 18)}<span class="long">${t}</span><span class="short">${m}</span></button>`,
    )
    .join('');
  theme();
  updateConnection();
}
function go(to, reset = true) {
  if (state.exam && to !== 'examrun') {
    toast('考试计时中，请先交卷或结束考试');
    return;
  }
  if (box.open) box.close();
  page = to;
  limit = 20;
  query = '';
  if (to === 'library') {
    libFilter = 'all';
    libScope = libType = 'all';
  }
  if (to === 'review') reviewTab = 'due';
  render(reset);
}
function render(reset = true) {
  shell();
  app.innerHTML = {
    home,
    practice: practiceSetup,
    library,
    review: library,
    records,
    settings,
    exam: examSetup,
    examrun: runner,
    running: runner,
    summary: practiceSummary,
    result: examResult,
  }[page]();
  if (reset) {
    window.scrollTo(0, 0);
    app.focus({ preventScroll: true });
  }
  if (page === 'practice' || page === 'exam') updateMatches();
  if (page === 'review' || page === 'library') drawList();
  if (page === 'result') drawPaper();
  if (page === 'examrun') tick();
}
// 所有成绩和历史存原始选项键，展示时才映射成本轮的字母顺序。
const shortName = (q) =>
  q.chapters
    .map((c) => chapters[c]?.[0])
    .filter(Boolean)
    .join(' / ') || '综合原库';
const answerKind = (q) =>
  !q.canPractice
    ? 'blank'
    : flagged.has(q.id)
      ? 'flagged'
      : q.answerConflict
        ? 'conflict'
        : gradeable(q)
          ? 'official'
          : q.referenceAvailable
            ? 'ref'
            : 'missing';
const kindLabel = {
  official: '原库官方答案',
  flagged: '原题存疑',
  blank: '缺少题干',
  conflict: '来源冲突',
  ref: '个人参考',
  missing: '暂无答案',
};
const kindTag = (q) => tag(kindLabel[answerKind(q)], gradeable(q) ? 'green' : 'amber');
function sourceLine(q) {
  return (
    q.sourceRefs.map((r) => esc(r.label) + ' #' + r.id).join('、') +
    (q.chapters.length ? ' · 章节 ' + q.chapters.join(' / ') : '')
  );
}
function goalCountdown() {
  if (!state.examDate) return '';
  const days = Math.round((Date.parse(state.examDate) - Date.parse(localDay())) / day);
  return days < 0
    ? ''
    : button('goal', icon('CalendarClock', 16) + (days ? `距考试 ${days} 天` : '今天考试'), 'soft');
}
function chaptersView() {
  return homeChapters
    .slice(0, showAll ? undefined : 6)
    .map((k, i) => {
      const a = latestStats(chapterRows[k]);
      return button(
        'chapter',
        `${pill(chapters[k][1], ['teal', 'purple', 'orange', 'blue', 'rose', 'teal'][i % 6])}<span class="stretch"><span class="between"><strong>${chapters[k][0]}</strong><small>${a.done} / ${a.total}</small></span>${progress(a.pc)}</span>${icon('ChevronRight', 16)}`,
        'chapter',
        `data-value="${k}" title="章节 ${k} · 开始专项练习"`,
      );
    })
    .join('');
}
function home() {
  const a = latestStats(),
    n = today(),
    due = dueIds().length,
    f = state.practice,
    pc = Math.round((n / state.goal) * 100),
    date = new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' });
  const shortcut = (act, ic, color, txt, d, value = '') =>
    button(
      act,
      pill(ic, color) +
        `<span class="stretch"><strong>${txt}</strong><small>${d}</small></span>` +
        icon('ChevronRight', 17),
      'shortcut',
      `data-value="${value}"`,
    );
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = localDay(i - 6),
      w = '日一二三四五六'[new Date(d + 'T12:00').getDay()],
      v = state.daily[d] || 0;
    return `<div class="weekday${i === 6 ? ' today' : ''}" title="${d} · ${v} 次"><small>${w}</small><span class="day ${v ? 'played' : ''}">${v ? icon('Check', 15) : i === 6 ? '今' : Number(d.slice(-2))}</span></div>`;
  }).join('');
  return `<div class="title home-title"><div class="row"><h1>学习概览</h1><span class="date">${date.replace('星期', ' · 星期')}</span></div><div class="row">${goalCountdown()}${button('openLibrary', icon('Search', 17) + ' 搜索题库', 'btn compact')}</div></div>
 <div class="home-grid"><section class="hero"><div class="hero-copy"><div class="eyebrow">${icon('BookOpen', 17)} 医学生物化学与分子生物学</div><h2>${f ? '继续上次练习' : n >= state.goal ? '今日目标已完成' : `${state.goal - n > 50 ? '本轮练习' : '今日练习'} <b>${Math.min(50, state.goal - n)}</b> 题`}</h2><p>${f ? `${esc(f.label)} · 进度 ${f.i + 1} / ${f.ids.length}` : due ? `有 ${due} 道题到期，今天先复习，再学新题。` : n >= state.goal ? '可以休息一下，或再挑战一轮。' : '优先练新题，作答后看反馈。'}</p><div class="row">${button(f ? 'resume' : 'daily', (f ? '继续练习' : '开始练习') + icon('ArrowRight', 18), 'btn white')}${link('practice', icon('Settings2', 17) + ' 自选练习', 'btn glass')}</div></div></section>
 <section class="card goal"><div class="between"><h2>今日目标</h2>${button('goal', icon('PencilLine', 15) + ' 调整', 'text')}</div><div class="goal-row">${ring(pc, Math.min(pc, 100) + '%')}<div><div class="digits">${n} <small>/ ${state.goal} 题</small></div><div class="row muted">${icon('Flame', 16)} 连续学习 ${streak()} 天</div></div></div><div class="week">${days}</div></section></div>
 <section class="card metrics">${[
   [
     'BookOpenCheck',
     '已练题目',
     `${countText(a.done)} <small>/ ${countText(a.total)}</small>`,
     'openLibrary',
     'teal',
   ],
   ['Target', '最新正确率', a.acc, 'accuracy', 'blue'],
   ['CalendarClock', '到期复习', due, 'due', 'orange'],
   ['BookX', '错题本', state.wrong.length, 'wrong', 'rose'],
 ]
   .map(([i, t, v, act, clr]) =>
     button(act, pill(i, clr) + `<span><small>${t}</small><strong>${v}</strong></span>`, 'metric'),
   )
   .join('')}</section>
 <div class="home-grid lower"><section class="card chapter-card">${head('章节练习', button('expand', (showAll ? '收起' : '全部章节') + icon(showAll ? 'ChevronUp' : 'ChevronDown', 16), 'text'))}<div class="chapter-grid">${chaptersView()}</div><div class="foot-row">${button('unassigned', `未标章节的综合题 · ${chapterRows.none.length} 题` + icon('ChevronRight', 15), 'text muted')}${button('sources', '查看题源', 'text')}</div></section>
 <section class="card shortcuts">${head('快捷入口')}${shortcut('exam', 'ClipboardList', 'blue', '模拟考试', '限时答题，交卷后看解析')}${shortcut('annotated', 'Lightbulb', 'orange', '解析专练', `${numNotes} 道题附知识点与延伸阅读`)}${shortcut('favorites', 'Star', 'purple', '我的收藏', `${state.favorites.length} 道已收藏`)}</section></div>
 <section class="card recent">${head('最近练习', link('records', '学习记录' + icon('ChevronRight', 15), 'text'))}${historyRows(state.history.slice(0, 4))}</section><footer>医学生物化学与分子生物学 · ${countText(bank.length)} 道去重题 · 仅在本机保存</footer>`;
}
function resumeBox() {
  const r = state.practice;
  if (!r && (!state.lastPracticeId || !byId.get(state.lastPracticeId)?.canPractice)) return '';
  return `<div class="notice between"><div><strong>${r ? esc(r.label) : '上次练习'}</strong><small>${r ? `第 ${r.i + 1} / ${r.ids.length} 题` : `从原库 #${state.lastPracticeId} 继续`}</small></div>${button('resume', '继续练习' + icon('ArrowRight', 16), 'btn compact')}</div>`;
}
const statuses = {
  all: '全部状态',
  new: '未作答',
  graded: '仅可计分',
  notes: '有学习解析',
  wrong: '错题本',
  favorites: '已收藏',
  right: '最近答对',
  needs: '待复核',
  conflict: '来源冲突',
  flagged: '原题存疑',
  ref: '个人参考',
  missing: '暂无答案',
  memo: '有笔记',
};
const typeOpts = { all: '全部题型', ...typeNames };
const practiceScopes = Object.fromEntries(Object.entries(scopes).filter(([k]) => chapterRows[k].length));
const examScopes = Object.fromEntries(
  Object.entries(practiceScopes).filter(([k]) => chapterRows[k].some(gradeable)),
);
function checkLine(id, text, checked) {
  return `<label class="check"><input type="checkbox" id="${id}" ${checked ? 'checked' : ''}><span>${text}</span></label>`;
}
function searchField(v = '') {
  return `<div class="search">${icon('Search', 18)}<input type="search" id="query" aria-label="搜索题目" value="${esc(v)}" placeholder="题干、选项、知识点或题号，如 #246"></div>`;
}
function practiceSetup() {
  return `${title('专项练习', '按来源、章节和题型选择，也可以直接搜索题目。', link('library', icon('LibraryBig') + ' 浏览题库'))}<div class="setup-grid"><div><section class="card form">${head('练习范围', button('clearSetup', '恢复默认', 'text'))}${searchField(setup.query)}<div class="fields">${select('scope', practiceScopes, setup.scope, '题源或章节')}${select('type', { all: '全部题型', single: '单选题', multiple: '多选题', truth: '判断题' }, setup.type, '题型')}${select('status', statuses, setup.status, '学习状态')}${select('limit', { 10: '10 题', 20: '20 题', 50: '50 题', 100: '100 题', all: '全部匹配题' }, setup.limit, '本轮题量')}</div><div class="order">${tabs({ seq: icon('ListOrdered') + ' 顺序练习', random: icon('Shuffle') + ' 随机练习' }, setup.order, 'order')}${checkLine('mix', '打乱选项', setup.mix)}</div><div class="notice" id="match"></div><div class="actions end">${button('start', '开始练习' + icon('ArrowRight', 18), 'btn primary', 'id="start"')}</div></section>${resumeBox()}</div><aside><section class="card">${head('快速开始')}<div class="stack">${button('random', icon('Shuffle') + ' 随机 20 题')}${button('new', icon('BookOpen') + ' 只练未做题')}${button('annotated', icon('Lightbulb') + ' 解析专练')}${button('due', icon('CalendarClock') + ` 到期复习 · ${dueIds().length}`)}</div></section><section class="card prose"><h3>练习规则</h3><p>单选与判断即时提交，多选需确认。未核实的题目只记录选择，不计入正确率。</p><p>判断题、待复核题和含“以上”等关联表述的选项保留原序。</p>${button('sources', '答案与来源说明' + icon('ChevronRight', 16), 'text')}</section></aside></div>`;
}
function statusMatch(q, k) {
  const a = state.answered[q.id];
  switch (k) {
    case 'all':
      return true;
    case 'new':
      return !a;
    case 'graded':
      return gradeable(q);
    case 'right':
      return a?.correct === true;
    case 'notes':
      return !!notes[q.id];
    case 'wrong':
    case 'favorites':
      return state[k].includes(q.id);
    case 'needs':
      return !gradeable(q);
    case 'memo':
      return !!state.memo[q.id];
    default:
      return answerKind(q) === k;
  }
}
function filterQs(list, scope, type, status, text) {
  const key = text.trim().toLowerCase(),
    exact = /^#?\d+$/.test(key) ? Number(key.replace('#', '')) : null;
  return list.filter(
    (q) =>
      scopeMatch(q, scope) &&
      (type === 'all' || type === q.type) &&
      statusMatch(q, status) &&
      (exact !== null
        ? q.id === exact
        : !key ||
          q.searchText.includes(key) ||
          notes[q.id]?.[0].toLowerCase().includes(key) ||
          state.memo[q.id]?.toLowerCase().includes(key)),
  );
}
function examSetup() {
  return `${title('模拟考试', '随机抽题，限时作答。交卷后统一评分并生成逐题报告。', button('past', '考试记录' + icon('History', 17)))}<div class="setup-grid"><section class="card form">${head('组卷设置', tag('满分 100 分', 'green'))}<div class="fields">${select('scope', examScopes, 'all', '考试范围')}${select('type', { all: '混合题型', single: '仅单选题', multiple: '仅多选题', truth: '仅判断题' }, 'all', '题型')}<label>题量（1–200）<input id="count" type="number" inputmode="numeric" value="20" min="1" max="200" required></label><label>时长（1–240 分钟）<input id="minutes" type="number" inputmode="numeric" value="30" min="1" max="240" required></label></div>${checkLine('mix', '打乱选项顺序（判断题及关联选项除外）', true)}<div class="notice" id="match"></div><div class="actions end">${button('startExam', icon('Timer') + ' 开始考试', 'btn primary', 'id="start"')}</div></section><aside><section class="card prose">${head('考试须知')}<p>从原库标有官方答案的题中抽取，排除存疑题，当前共 ${marked.length} 道可用。没有计分题的章节只在专项练习中提供。</p><p>各题等分，多选须全部选对。未答记零分，不写入错题本。已作答的题目会更新练习进度。</p><p>可以改选、标记和跳题。刷新或关页不会暂停计时，超时自动交卷。请勿多窗口同时作答。</p></section></aside></div>`;
}
function updateMatches() {
  const exam = page === 'exam';
  if (!exam && page !== 'practice') return [];
  const scope = $('#scope').value,
    type = $('#type').value;
  if (!exam)
    Object.assign(setup, {
      scope,
      type,
      query: $('#query').value,
      status: $('#status').value,
      limit: $('#limit').value,
      mix: $('#mix').checked,
    });
  const qs = exam
    ? filterQs(marked, scope, type, 'all', '')
    : filterQs(playable, scope, type, setup.status, setup.query);
  const n = qs.length;
  const size = exam
      ? int($('#count').value, 1, 200, 0)
      : Math.min(n, setup.limit === 'all' ? n : +setup.limit),
    mins = exam ? int($('#minutes').value, 1, 240, 0) : 1;
  const msg = !n
    ? '当前条件下无可用题目，请更换范围或题型。'
    : !size || !mins
      ? '请输入范围内的整数。'
      : size > n
        ? `仅有 ${n} 道可用，请减少题量。`
        : `匹配 ${n} 道 · 本轮 ${size} 道${exam ? ' · ' + mins + ' 分钟' : ` · 匹配题中 ${qs.filter(gradeable).length} 道可计分`}`;
  $('#match').textContent = msg;
  $('#start').disabled = !n || !size || !mins || size > n;
  return qs;
}
function startPractice(qs, name, n = qs.length, mix = false) {
  const ids = [...new Set(qs.filter((q) => q?.canPractice).map((q) => q.id))].slice(0, n);
  if (!ids.length) {
    toast('当前没有可练习的题目');
    return;
  }
  const next = () => {
    state.practice = makeRun(ids, name, mix);
    state.lastPracticeId = ids[0];
    save();
    go('running');
  };
  if (state.practice && state.practice.done.length < state.practice.ids.length) {
    queued = next;
    confirmAction(
      '开始新一轮练习？',
      '当前练习的断点将被替换。已经提交的作答、收藏和笔记都会保留。',
      'replace',
      '开始新练习',
    );
  } else next();
}
function daily() {
  const due = dueIds(),
    pool = shuffle(marked.filter((q) => !state.answered[q.id])),
    rest = shuffle(marked);
  startPractice(
    [...due.map((id) => byId.get(id)), ...pool, ...rest],
    '每日练习',
    Math.min(50, Math.max(1, state.goal - today() > 0 ? state.goal - today() : 20)),
  );
}
function startExam() {
  const pool = updateMatches();
  if ($('#start').disabled) return;
  const r = makeRun(
    shuffle(pool)
      .slice(0, +$('#count').value)
      .map((q) => q.id),
    scopes[$('#scope').value],
    $('#mix').checked,
    +$('#minutes').value,
  );
  state.exam = r;
  save();
  go('examrun');
}
function favorite(id) {
  const on = state.favorites.includes(id);
  return button(
    'favorite',
    icon('Star', 19),
    'icon fav' + (on ? ' selected' : ''),
    `aria-pressed="${on}" title="${on ? '取消收藏' : '收藏本题'}" aria-label="${on ? '取消收藏' : '收藏本题'}" data-id="${id}"`,
  );
}
function memoButton(id) {
  return button(
    'note',
    icon('SquarePen', 16) + (state.memo[id] ? ' 编辑笔记' : ' 写笔记'),
    'text',
    `data-id="${id}"`,
  );
}
function explain(q, sel, order) {
  const id = q.id,
    kind = answerKind(q),
    ok = sel.length ? matches(q, sel) : null;
  const formatted = (keys) =>
    order
      .map((key, i) =>
        keys.includes(key) ? `${letter(i)}. ${esc(q.options.find((o) => o.key === key)?.text)}` : '',
      )
      .filter(Boolean)
      .join('；');
  const note = notes[id],
    src = note && sources[note[2]],
    due = state.review[id]?.due;
  const info =
    kind === 'conflict'
      ? `<p>以下是不同来源的原始选项编号，内容以各自来源为准：</p>${q.answerVariants.map((v) => `<p><b>${esc(v.sourceLabels.join(' / '))}</b>：${esc(v.answerText)} · ${esc(v.answerSource)}</p>`).join('')}`
      : kind === 'missing'
        ? '<p>原库没有答案，建议核对教材或课堂笔记。</p>'
        : kind === 'blank'
          ? '<p>此题缺少题干，保留原始资料供查阅。</p>'
          : `<p><b>${gradeable(q) ? '正确答案' : kind === 'ref' ? '个人参考（未核实）' : '原库标注（待复核）'}</b>　${formatted(q.answer) || '未提供'}</p>`;
  return `<div class="feedback ${ok === false ? 'error' : ok === null ? 'neutral' : ''}"><div class="between"><strong class="row">${icon(ok === true ? 'CircleCheck' : ok === false ? 'CircleX' : 'Info')}${!sel.length ? '未作答' : ok === null ? '已记录，不计分' : ok ? '回答正确' : '回答有误'}</strong>${due && sel.length ? `<small>复习：${distance(due)}</small>` : ''}</div>${info}${sel.length ? `<p><b>你的选择</b>　${formatted(sel)}</p>` : ''}${order.join('') !== optionKeys(q).join('') ? '<small>字母对应本次显示顺序。</small>' : ''}</div>
 ${note ? `<div class="reading"><div class="row">${icon('Lightbulb', 18)}<strong>${note[0]}</strong>${tag('学习解析')}</div><p>${note[1]}</p><a href="${src[1]}" target="_blank" rel="noreferrer">延伸阅读 · ${src[0]} ${icon('ArrowUpRight', 14)}</a></div>` : '<p class="caption">本题暂无学习解析。</p>'}
 <div class="between note-row"><small>来源：${sourceLine(q)} · ${esc(q.answerSource)}</small>${memoButton(id)}</div>${state.memo[id] ? `<p class="memo">${esc(state.memo[id])}</p>` : ''}`;
}
function optionsView(q, sel, order, show = false, locked = false) {
  return `<div class="options">${order
    .map((k, i) => {
      const chosen = sel.includes(k),
        right = show && gradeable(q) && q.answer.includes(k),
        red = show && gradeable(q) && chosen && !right;
      return `<button data-act="pick" data-value="${k}" class="option ${right ? 'correct' : red ? 'incorrect' : chosen ? 'chosen' : ''}" aria-pressed="${chosen}" ${show || locked ? 'disabled' : ''}><b>${letter(i)}</b><span>${esc(q.options.find((o) => o.key === k).text)}</span>${right ? icon('Check') : red ? icon('X') : chosen ? icon('CircleCheck') : ''}</button>`;
    })
    .join('')}</div>`;
}
function meta(q, hide = false) {
  return `<div class="row meta">${tag(typeNames[q.type], 'green')}<small>#${q.id} · ${shortName(q)}</small>${hide ? '' : kindTag(q)}</div>`;
}
let detailSelection;
function detail(id, selection) {
  detailSelection = selection;
  const q = byId.get(id),
    sel = selection ?? state.answered[id]?.selected ?? [],
    order = optionKeys(q);
  modal(
    '题目详情',
    `<div class="between">${meta(q)}${favorite(id)}</div><h3 class="stem">${esc(q.stem)}</h3>${optionsView(q, sel, order, true)}${explain(q, sel, order)}${q.canPractice ? `<div class="actions end">${button('one', '练习此题', 'btn primary', `data-id="${id}"`)}</div>` : ''}`,
    true,
  );
}
function run() {
  return page === 'examrun' ? state.exam : state.practice;
}
function examDone(r) {
  return r.ids.filter((id) => r.picks[id]?.length).length;
}
function answerSheet(r, exam) {
  return `<div class="between section-head"><h2>答题卡</h2><small>${exam ? examDone(r) : r.done.length} / ${r.ids.length} 已答</small></div><div class="sheet">${r.ids
    .map((id, i) => {
      const sel = r.picks[id] || [],
        sub = r.done.includes(id);
      const cl = exam
        ? sel.length
          ? 'picked'
          : ''
        : sub
          ? ['bad', 'picked', 'good'][
              matches(byId.get(id), sel) === null ? 1 : matches(byId.get(id), sel) ? 2 : 0
            ]
          : '';
      return button(
        'jump',
        i + 1,
        `${cl} ${i === r.i ? 'cursor' : ''} ${r.flags.includes(id) ? 'marked' : ''}`,
        `data-i="${i}" aria-label="跳到第 ${i + 1} 题"`,
      );
    })
    .join(
      '',
    )}</div><div class="legend">${exam ? '<span class="picked">已答</span><span class="fl">标记</span>' : '<span class="good">答对</span><span class="bad">答错</span><span class="picked">未计分</span>'}<span>未答</span></div>`;
}
function runner() {
  const r = run(),
    exam = page === 'examrun',
    i = r.i,
    id = r.ids[i],
    q = byId.get(id),
    sel = r.picks[id] || [],
    sub = r.done.includes(id),
    order = r.orders[id],
    multi = q.type === 'multiple',
    last = i === r.ids.length - 1,
    flag = r.flags.includes(id),
    done = exam ? examDone(r) : r.done.length;
  const next = last ? (exam ? '检查交卷' : done < r.ids.length ? '继续未答' : '查看结果') : '下一题';
  const control = exam
    ? button('submitPaper', '交卷', 'btn primary compact')
    : button('pause', icon('Pause', 16) + ' 暂停练习', 'btn compact');
  return `<div class="between runner-top"><div class="row"><h2>${exam ? '模拟考试' : esc(r.label)}</h2><small>${i + 1} / ${r.ids.length}</small></div><div class="row">${exam ? `<span id="timer">${clock(r.end - Date.now())}</span>` : ''}${control}</div></div>${progress((done / r.ids.length) * 100)}
 <div class="setup-grid running"><section class="card question"><div class="between">${meta(q, exam)}${exam ? button('flag', icon('Flag', 16) + (flag ? ' 已标记' : ' 标记'), flag ? 'soft selected' : 'soft') : favorite(id)}</div><h1 class="stem">${esc(q.stem)}</h1><p class="caption">${exam ? '交卷前可修改答案。' : !gradeable(q) ? '本题仅记作答，不判对错。' : multi ? '选择全部正确选项，再提交。' : '选择后立即提交。'}${exam && multi ? ' 多选题需全部选对。' : ''}</p>
 ${optionsView(q, sel, order, sub)}${sub ? explain(q, sel, order) : ''}
 <div class="runner-footer"><div class="row">${button('prev', icon('ChevronLeft', 17) + ' 上一题', 'btn', i ? '' : 'disabled')}${button('sheet', icon('LayoutGrid', 17) + ' 答题卡', 'btn small-screen')}</div><div class="row">${exam && sel.length ? button('unpick', '清除', 'text') : ''}${!exam && !sub && multi ? button('submit', '提交答案', 'btn primary', sel.length ? '' : 'disabled') : button('next', next + icon('ChevronRight', 17), 'btn primary', !exam && !sub ? 'disabled' : '')}</div></div></section>
 <aside class="desktop-sheet"><section class="card">${answerSheet(r, exam)}</section>${exam ? button('abandon', '放弃本次考试', 'text muted') : button('finishPractice', '提前结束本轮', 'text muted')}<p class="caption keys">A–F 或数字键选择 · 方向键切换<br>Enter 提交或继续</p></aside></div>${exam ? button('abandon', '放弃本次考试', 'text muted small-screen exit') : button('finishPractice', '提前结束本轮', 'text muted small-screen exit')}`;
}
function renderRun(top = false) {
  save();
  render(top);
  const c = $('.desktop-sheet .cursor'),
    s = $('.desktop-sheet .sheet');
  if (c && s && s.scrollHeight > s.clientHeight) s.scrollTop = c.offsetTop - s.clientHeight / 2;
}
function pick(k) {
  const r = run(),
    id = r.ids[r.i],
    q = byId.get(id);
  if (r.done.includes(id) || !optionKeys(q).includes(k)) return;
  const sel = r.picks[id] || [];
  r.picks[id] = q.type === 'multiple' ? (sel.includes(k) ? sel.filter((x) => x !== k) : [...sel, k]) : [k];
  if (page === 'running' && q.type !== 'multiple') submit();
  else renderRun();
}
function submit() {
  const r = state.practice,
    id = r.ids[r.i],
    sel = r.picks[id];
  if (!sel?.length || r.done.includes(id)) return;
  r.done.push(id);
  record(id, sel, 'practice');
  renderRun();
  const fb = $('.feedback');
  if (fb.getBoundingClientRect().bottom > innerHeight - 75)
    fb.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
function jump(i) {
  const r = run();
  if (i < 0 || i >= r.ids.length) return;
  if (box.open) box.close();
  r.i = i;
  if (page === 'running') state.lastPracticeId = r.ids[i];
  renderRun(true);
}
function next() {
  const r = run();
  if (!r) return;
  if (page === 'running' && !r.done.includes(r.ids[r.i])) return;
  if (r.i < r.ids.length - 1) jump(r.i + 1);
  else if (page === 'examrun') askSubmit();
  else if (r.done.length === r.ids.length) finishPractice();
  else jump(r.ids.findIndex((id) => !r.done.includes(id)));
}
function finishPractice() {
  finishedPractice = state.practice;
  state.practice = null;
  save();
  go('summary');
}
function practiceSummary() {
  const r = finishedPractice,
    ids = r.done,
    qs = ids.map((id) => byId.get(id)),
    n = qs.filter(gradeable).length,
    right = qs.filter((q) => matches(q, r.picks[q.id])).length;
  return `${title('本轮练习完成', `${esc(r.label)} · 已提交 ${ids.length} / ${r.ids.length} 题`)}<section class="card score"><div class="row">${ring(n ? (right / n) * 100 : 0, n ? Math.round((right / n) * 100) + '%' : '—', '正确率')}<div><h2>答对 ${right} 题 · 答错 ${n - right} 题</h2><p>未计分 ${ids.length - n} 题，未提交 ${r.ids.length - ids.length} 题。</p></div></div><div class="actions">${n > right ? button('redo', '重练本轮错题') : ''}${button('again', '再练一轮', 'btn primary')}${link('home', '回到首页')}</div></section><section class="card recent">${head('本轮明细')}${historyRows(qs.map((q) => ({ gid: q.id, selected: r.picks[q.id], correct: matches(q, r.picks[q.id]) })))}</section>`;
}
function askSubmit() {
  const r = state.exam;
  if (!r) return;
  const n = examDone(r);
  confirmAction(
    '确认交卷？',
    `已答 ${n} 题，未答 ${r.ids.length - n} 题，标记 ${r.flags.length} 题。未答题不得分。交卷后不能再修改。`,
    'grade',
    '确认交卷',
  );
}
// 交卷统一入账。空题只影响卷面分数，不写入个人作答历史。
function grade(auto = false) {
  const r = state.exam;
  if (!r) return;
  r.finished = Math.min(r.end, Date.now());
  for (const id of r.ids) if (r.picks[id]?.length) record(id, r.picks[id], 'exam', r.finished);
  state.papers.unshift(r);
  state.papers.length = Math.min(12, state.papers.length);
  state.exam = null;
  save();
  showPaper(0);
  if (auto) toast('考试时间到，已自动交卷');
}
function tick() {
  if (!state.exam) return;
  const ms = state.exam.end - Date.now();
  if (ms <= 0) {
    grade(true);
    return;
  }
  const t = $('#timer');
  if (t) {
    t.textContent = clock(ms);
    t.classList.toggle('red', ms <= 60000);
  }
}
function showPaper(i) {
  paperIndex = i;
  examFilter = 'all';
  go('result');
}
function examResult() {
  const r = state.papers[paperIndex],
    a = report(r),
    groups = {};
  for (const id of r.ids) {
    const name = shortName(byId.get(id));
    const g = (groups[name] ??= { n: 0, right: 0 });
    g.n++;
    if (a.right.includes(id)) g.right++;
  }
  return `${title('考试报告', `${dt(r.finished)} · ${esc(r.label)} · 共 ${r.ids.length} 题`, link('exam', '再考一次'))}<section class="card score"><div class="row">${ring(a.score, a.score, '得分')}<div><h2>答对 ${a.right.length} 题 · 答错 ${a.bad.length} 题</h2><p>未答 ${a.skipped.length} 题 · 用时 ${clock(r.finished - r.start)}</p></div></div>${a.bad.length + a.skipped.length ? button('redoExam', '练习错题与未答题', 'btn primary') : tag('全部答对', 'green')}</section><section class="card recent">${head('各章得分率')}<div class="chapter-grid">${Object.entries(
    groups,
  )
    .sort(([, a], [, b]) => a.right / a.n - b.right / b.n)
    .map(
      ([name, g]) =>
        `<div class="report-line"><div class="between"><strong>${name}</strong><small>${g.right} / ${g.n} · ${Math.round((g.right / g.n) * 100)}%</small></div>${progress((g.right / g.n) * 100)}</div>`,
    )
    .join(
      '',
    )}</div></section><section class="card recent">${head('逐题复盘', tabs({ all: '全部', missed: '错题与未答', flags: '标记' }, examFilter, 'paperTab'))}<div id="paper"></div></section>`;
}
function drawPaper() {
  const r = state.papers[paperIndex];
  $('#paper').innerHTML =
    r.ids
      .map((id, i) => {
        const q = byId.get(id),
          sel = r.picks[id] || [],
          ok = matches(q, sel);
        if ((examFilter === 'missed' && ok) || (examFilter === 'flags' && !r.flags.includes(id))) return '';
        return `<details><summary>${tag(sel.length ? outcome(ok) : '未答', ok ? 'green' : 'amber')} <span>${i + 1}. ${esc(q.stem)}</span>${icon('ChevronDown', 16)}</summary><div class="between">${meta(q)}${favorite(id)}</div>${optionsView(q, sel, r.orders[id], true)}${explain(q, sel, r.orders[id])}</details>`;
      })
      .join('') || empty('没有符合条件的题目');
}
function library() {
  const rev = page === 'review',
    due = dueIds(),
    r = state.review;
  const nextId = Object.keys(r)
    .filter((k) => r[k].due > Date.now())
    .sort((a, b) => r[a].due - r[b].due)[0];
  const titleBar = rev
    ? title(
        '复习本',
        '按到期时间巩固，或从错题、收藏和笔记中复习。',
        button('rules', icon('CircleHelp', 17) + ' 复习规则'),
      )
    : title(
        '题库浏览',
        `共 ${countText(bank.length)} 道 · ${countText(playable.length)} 道可练习`,
        button('sources', icon('Info', 17) + ' 题源说明'),
      );
  return `${titleBar}<section class="card form">${rev ? renderReviewTabs() : ''}
 ${reviewTab === 'due' && rev ? `<div class="notice">${due.length ? `有 ${due.length} 道题可以复习了。` : '暂无到期题。'}${nextId ? ` 下次复习：${dt(r[nextId].due)}。` : ' 作答可计分题后，会自动生成复习计划。'}</div>` : ''}
 ${searchField(query)}${rev ? '' : `<div class="fields thirds">${select('libScope', scopes, libScope, '题源或章节')}${select('libType', typeOpts, libType, '题型')}${select('libFilter', { ...statuses, blank: '缺少题干' }, libFilter, '学习状态')}</div>`}<div class="between list-head"><small id="total"></small><div class="row">${!rev ? button('randomOne', '随机一道', 'text') : ''}${button('practiceList', rev ? '开始复习' : '练习筛选结果', 'btn primary compact')}</div></div><div id="list"></div><div id="more"></div></section>`;
}
function listMatches() {
  if (page === 'library') return filterQs(bank, libScope, libType, libFilter, query);
  let ids =
    reviewTab === 'due'
      ? dueIds()
      : reviewTab === 'scheduled'
        ? Object.keys(state.review).sort((a, b) => state.review[a].due - state.review[b].due)
        : reviewTab === 'memo'
          ? Object.keys(state.memo)
          : state[reviewTab];
  return filterQs(ids.map((k) => byId.get(+k)).filter(Boolean), 'all', 'all', 'all', query);
}
// 列表分页渲染；搜索时仅刷新结果，避免失去中文输入焦点。
function drawList() {
  const list = listMatches(),
    n = list.filter((q) => q.canPractice).length;
  $('#total').textContent = `${list.length} 道题 · 可练 ${n} 道`;
  for (const b of document.querySelectorAll('[data-act="practiceList"],[data-act="randomOne"]'))
    b.disabled = !n;
  $('#list').innerHTML =
    list
      .slice(0, limit)
      .map((q) => {
        const a = state.answered[q.id],
          r = state.review[q.id];
        return `<div class="qrow"><div class="between">${meta(q)}${favorite(q.id)}</div>${button('detail', esc(q.stem), 'qtitle', `data-id="${q.id}"`)}<div class="between row-end"><div class="row">${a ? tag(outcome(a.correct), a.correct ? 'green' : a.correct === false ? 'rose' : '') : ''}${notes[q.id] ? tag('有解析', 'blue') : ''}${state.memo[q.id] ? tag('笔记') : ''}${page === 'review' && r ? `<small>${distance(r.due)}</small>` : ''}</div><div class="row">${page === 'review' && reviewTab === 'wrong' ? button('remove', '移出', 'text muted', `data-id="${q.id}"`) : ''}${button('detail', '详情', 'text', `data-id="${q.id}"`)}${q.canPractice ? button('one', '练这题' + icon('ChevronRight', 15), 'text', `data-id="${q.id}"`) : ''}</div></div></div>`;
      })
      .join('') ||
    empty(
      '这里暂时没有题目',
      query ? '换个关键词试试。' : '去练几道题，逐步建立自己的复习清单。',
      link('practice', '选择练习'),
    );
  $('#more').innerHTML =
    limit < list.length ? button('more', '加载更多' + icon('ChevronDown', 16), 'btn full') : '';
}
function historyRows(rows) {
  return rows.length
    ? rows
        .map((h) =>
          button(
            'detail',
            `<span class="${h.correct === null ? 'muted' : h.correct ? 'green-ink' : 'red'}">${icon(h.correct === null ? 'CircleDashed' : h.correct ? 'CircleCheck' : 'CircleX', 18)}</span><span class="truncate">${esc(byId.get(h.gid).stem)}</span><small>${h.at ? dt(h.at) : outcome(h.correct)}</small>`,
            'history',
            `data-id="${h.gid}" data-pick="${(h.selected || []).join('')}"`,
          ),
        )
        .join('')
    : empty('还没有作答记录', '提交第一题后，这里就会显示最近的练习。');
}
let histLimit = 20;
function records() {
  const a = latestStats(),
    days = Array.from({ length: 28 }, (_, i) => localDay(i - 27)),
    peak = Math.max(1, ...days.map((d) => state.daily[d] || 0));
  const rows = homeChapters
    .concat('none')
    .map((k) => [k, latestStats(chapterRows[k])])
    .filter(([, a]) => a.done)
    .sort(([, a], [, b]) => (a.graded ? a.right / a.graded : 2) - (b.graded ? b.right / b.graded : 2));
  const errors = {};
  state.history.filter((h) => h.correct === false).forEach((h) => (errors[h.gid] = (errors[h.gid] || 0) + 1));
  const trend = days.slice(-14).map((d) => {
    const attempts = state.history.filter((h) => stamp(h.at) === d && h.correct !== null);
    return [
      d,
      attempts.length ? Math.round((attempts.filter((h) => h.correct).length / attempts.length) * 100) : null,
    ];
  });
  const dates = Object.keys(state.daily)
      .filter((d) => state.daily[d] > 0)
      .sort()
      .slice(-14),
    mean = dates.reduce((sum, d) => sum + state.daily[d], 0) / dates.length,
    remain = playable.length - a.done;
  return `${title('学习记录', '统计仅来自此浏览器。可导出记录，在其他设备上恢复。', link('settings', icon('HardDriveDownload', 17) + ' 备份与设置'))}
 <div class="home-grid"><section class="card">${head('近 28 天活跃度', `<small>累计 ${Object.values(state.daily).reduce((a, b) => a + b, 0)} 次作答</small>`)}<div class="heat">${days.map((d) => `<span style="--v:${state.daily[d] ? 0.2 + (0.8 * state.daily[d]) / peak : 0}" class="${(state.daily[d] || 0) / peak > 0.5 ? 'bright' : ''}" title="${d} · ${state.daily[d] || 0} 次">${+d.slice(-2)}</span>`).join('')}</div><p class="caption">颜色越深，作答越多。${dates.length && remain ? `按近 ${dates.length} 个学习日的平均作答量，若只做新题，约需 ${Math.ceil(remain / mean)} 个学习日完成。` : remain ? '尚有 ' + remain + ' 道未练。' : '已完成全部可练题。'}</p></section>
 <section class="card">${head('近 14 天正确率', button('accuracy', icon('Info', 16), 'icon', 'aria-label="统计规则"'))}<div class="bars">${trend.map(([d, v]) => `<div title="${d} · ${v === null ? '无计分作答' : v + '%'}"><div><i style="height:${v === null ? 0 : Math.max(2, v)}%"></i></div><small>${+d.slice(-2)}</small></div>`).join('')}</div><p class="caption">按每天的可计分作答次数计算。</p></section></div>
 <div class="home-grid lower"><section class="card">${head('章节正确率', '<small>优先显示薄弱章节</small>')}<div class="ranking">${rows.map(([k, s]) => button('chapter', `<span>${esc(scopes[k])}</span><small>${s.right} / ${s.graded} 题</small><b>${s.acc}</b>`, 'rank', `data-value="${k}"`)).join('') || empty('暂无章节数据')}</div></section>
 <section class="card">${head('高频错题', button('wrong', '错题本' + icon('ChevronRight', 15), 'text'))}<div class="ranking">${
   Object.entries(errors)
     .sort((a, b) => b[1] - a[1])
     .slice(0, 50)
     .map(([id, n]) =>
       button(
         'detail',
         `<span class="truncate">${esc(byId.get(+id).stem)}</span><small>${n} 次</small>`,
         'history',
         `data-id="${id}"`,
       ),
     )
     .join('') || empty('暂无答错记录')
 }</div></section></div>
 <section id="past" class="card recent">${head('模拟考试', `<small>保留最近 12 份报告</small>`)}${state.papers.map((r, i) => button('report', `<span class="stretch">${esc(r.label)} · ${r.ids.length} 题</span><small>${dt(r.finished)}</small><b>${report(r).score} 分</b>` + icon('ChevronRight', 16), 'history', `data-i="${i}"`)).join('') || '<p>完成一次模拟考试后，可以在这里回看试卷。</p>'}</section>
 <section class="card recent">${head('答题明细', `<small>最多保留最近 5,000 次作答</small>`)}${historyRows(state.history.slice(0, histLimit))}${histLimit < state.history.length ? button('historyMore', '加载更多', 'btn full') : ''}</section>`;
}
function settings() {
  return `${title('设置与备份', '学习数据仅保存在当前设备的浏览器里，不会自动同步。')}
 <div class="setup-grid"><div><section class="card prose">${head('学习偏好')}${goalForm()}<div class="actions">${button('saveGoal', '保存设置', 'btn primary')}${button('theme', icon(state.theme === 'dark' ? 'Sun' : 'Moon') + (state.theme === 'dark' ? '浅色模式' : '深色模式'))}</div></section>
 <section class="card prose recent">${head('数据管理')}<p>备份包含答题历史、收藏、错题、复习计划、笔记和考试记录。支持导入原版题库导出的 JSON。导入会替换本机的 V2 进度，建议先导出一份。</p><div class="actions">${button('export', icon('Download', 16) + ' 导出记录')}${button('import', icon('Upload', 16) + ' 导入记录')}${button('reset', icon('Trash2', 16) + ' 清空 V2 记录', 'text red')}</div></section></div>
 <aside><section class="card prose">${head('题库与离线')}<p>生化研习室 V2 · ${bank.length} 道题<br>${marked.length} 道可计分，${numNotes} 道附学习解析。</p><div class="stack">${button('offline', icon('CloudCheck') + ' 离线与安装')}${button('sources', icon('BookOpen') + ' 题源与复核')}${button('rules', icon('CalendarClock') + ' 复习规则')}</div></section></aside></div>`;
}
function goalForm() {
  return `<div class="fields"><label>每日目标（1–500 题）<input id="goal" type="number" min="1" max="500" required value="${state.goal}"></label><label>考试日期（可选）<input type="date" id="examDate" value="${esc(state.examDate)}"></label></div><p class="caption">按提交次数统计，重复练习也计入目标。每日练习每轮最多 50 题。</p>`;
}
function promptSources() {
  modal(
    '题源与复核',
    `<div class="prose"><p>两套题库共 1,235 条记录，去重为 1,093 道。11 道缺少题干，仅供浏览。章节名根据题目内容归纳，原始章节号保留。</p><p>“原库官方答案”表示原整理稿的标记，不代表经过独立审定。原标注 792 道中，有 3 道发现表述疑点，暂不计分。其余 ${marked.length} 道可用于模拟考试。</p><p>学习解析由 AI 辅助整理，和题库原答案分开保存，供复习参考。延伸阅读为相关概念材料，不代表原题出处。请以教材和教师意见为准。</p></div>${[
      ['flagged', '原题存疑'],
      ['conflict', '来源冲突'],
      ['ref', '个人参考'],
      ['missing', '暂无答案'],
      ['blank', '缺少题干'],
      ['notes', '有学习解析'],
    ]
      .map(([k, t]) =>
        button(
          'kind',
          `<span class="stretch">${t}</span><small>${bank.filter((q) => statusMatch(q, k)).length} 道</small>` +
            icon('ChevronRight', 15),
          'history',
          `data-value="${k}"`,
        ),
      )
      .join('')}`,
  );
}
function updateConnection() {
  const file = standaloneFile,
    s = file ? '单文件版' : cacheOK ? '离线就绪' : cacheFailed ? '仅当前页' : '准备离线';
  $('#connection').textContent = s;
  $('#offline').classList.toggle('ready', file || cacheOK);
  $('#offline').setAttribute('aria-label', s + ' · 查看离线与安装说明');
}
function offline() {
  modal(
    '离线与安装',
    `<div class="prose"><p>${standaloneFile ? '这是独立文件，题目和资源已打包。断网时可直接打开文件。不同浏览器对本地文件的存储支持不同，建议定期导出备份。' : cacheOK ? '本版本已完成缓存。可断网刷新或从同一浏览器再次打开此网址。清除网站数据会同时移除缓存和进度。' : '尚未确认离线缓存。请使用 HTTPS 或 localhost，在联网状态下重新打开页面，等到出现“离线就绪”。'}</p><p>安装到桌面：在 HTTPS 站点用浏览器菜单选择“安装应用”或“添加到主屏幕”。iPhone 可在 Safari 的分享菜单中添加。延伸阅读需要联网。</p>${installEvent ? button('install', '安装到桌面', 'btn primary') : ''}</div>`,
  );
}
function exportState() {
  const u = URL.createObjectURL(
    new Blob([JSON.stringify({ ...state, exportedAt: new Date().toISOString() })], {
      type: 'application/json',
    }),
  );
  const a = document.createElement('a');
  a.href = u;
  a.download = '生化研习室-' + stamp() + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 5000);
}
async function importState(f) {
  if (!f) return;
  try {
    if (f.size > 1e7) throw Error();
    const x = normalize(JSON.parse((await f.text()).replace(/^\uFEFF/, '')));
    queued = () => {
      state = x;
      histLimit = 20;
      const ok = save();
      go(x.exam ? 'examrun' : 'records');
      toast(ok ? '已导入学习记录' : '仅本次会话中可用');
    };
    confirmAction(
      '导入并替换当前记录？',
      `备份含 ${Object.keys(x.answered).length} 道已练题、${x.wrong.length} 道错题、${x.favorites.length} 道收藏。当前 V2 记录将被替换，不会改动旧版存储。`,
      'replace',
      '确认导入',
    );
  } catch {
    toast('导入失败，请选择原版或 V2 导出的有效 JSON 备份。');
  } finally {
    $('#file').value = '';
  }
}
function changeReview(k) {
  page = 'review';
  query = '';
  limit = 20;
  reviewTab = k;
  if (box.open) box.close();
  render();
}
function setupFor(k, filter = 'all') {
  setup = { scope: k, type: 'all', status: filter, order: 'seq', limit: '20', query: '', mix: false };
  go('practice');
}
function doAction(b) {
  const { act, value } = b.dataset,
    i = +b.dataset.i,
    id = +b.dataset.id;
  switch (act) {
    case 'close':
      box.close();
      break;
    case 'replace': {
      const fn = queued;
      queued = null;
      box.close();
      fn?.();
      break;
    }
    case 'theme':
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      theme();
      save();
      if (page === 'settings') {
        $('main [data-act=theme]').innerHTML =
          icon(state.theme === 'dark' ? 'Sun' : 'Moon') + (state.theme === 'dark' ? '浅色模式' : '深色模式');
      }
      break;
    case 'offline':
      offline();
      break;
    case 'install':
      installEvent?.prompt();
      installEvent = null;
      box.close();
      break;
    case 'goal':
      modal(
        '学习目标',
        goalForm() + `<div class="actions end">${button('saveGoal', '保存设置', 'btn primary')}</div>`,
      );
      break;
    case 'saveGoal': {
      const n = int($('#goal').value, 1, 500, 0);
      if (!n || !$('#examDate').checkValidity()) {
        if (!n) $('#goal').reportValidity();
        else $('#examDate').reportValidity();
        break;
      }
      state.goal = n;
      state.examDate = $('#examDate').value;
      save();
      box.close();
      render(false);
      toast('已更新学习目标');
      break;
    }
    case 'daily':
      daily();
      break;
    case 'resume':
      if (state.practice) go('running');
      else
        startPractice(
          playable.slice(playable.findIndex((q) => q.id === state.lastPracticeId)),
          '继续上次',
          20,
        );
      break;
    case 'expand':
      showAll = !showAll;
      render(false);
      break;
    case 'chapter':
      setupFor(value);
      break;
    case 'unassigned':
      setupFor('none');
      break;
    case 'openLibrary':
      go('library');
      $('#query').focus();
      break;
    case 'kind':
      libFilter = value;
      libScope = libType = 'all';
      query = '';
      limit = 20;
      page = 'library';
      box.close();
      render();
      break;
    case 'sources':
      promptSources();
      break;
    case 'annotated':
      setupFor('all', 'notes');
      break;
    case 'wrong':
    case 'favorites':
    case 'due':
      changeReview(act);
      break;
    case 'reviewTab':
      changeReview(value);
      break;
    case 'exam':
      go('exam');
      break;
    case 'new':
      startPractice(
        playable.filter((q) => !state.answered[q.id]),
        '未做题',
        20,
      );
      break;
    case 'random':
      startPractice(shuffle(playable), '随机练习', 20);
      break;
    case 'accuracy':
      modal(
        '统计规则',
        '<p>首页和章节正确率按每道题最近一次可计分的作答计算；每日正确率按当天计分作答次数计算。重复答题、未计分题都记入今日学习量。趋势与高频错题取自最近 5,000 次作答。</p>',
      );
      break;
    case 'rules':
      modal(
        '复习规则',
        '<div class="prose"><p>仅可计分题会生成计划。答错后 10 分钟复习，答对后依次间隔 1、3、7、15、30 天，之后保持 30 天。</p><p>提前重复答对不跳级，答错会重新开始。到期后从“复习本”进入，或在每日练习里优先复习。保留错题是为了方便回顾，移出错题本不会清除间隔计划。</p><p>未核实题仅记录选项，既不判分，也不会自动进入错题本。</p></div>',
      );
      break;
    case 'order':
      setup.order = value;
      render(false);
      break;
    case 'clearSetup':
      setupFor('all');
      break;
    case 'start': {
      const qs = updateMatches(),
        rand = setup.order === 'random';
      startPractice(
        rand ? shuffle(qs) : qs,
        setup.scope !== 'all'
          ? scopes[setup.scope]
          : setup.status === 'notes'
            ? '解析专练'
            : rand
              ? '随机练习'
              : '顺序练习',
        setup.limit === 'all' ? qs.length : +setup.limit,
        setup.mix,
      );
      break;
    }
    case 'startExam':
      startExam();
      break;
    case 'practiceList':
    case 'randomOne': {
      let qs = listMatches().filter((q) => q.canPractice);
      if (act === 'randomOne') qs = shuffle(qs).slice(0, 1);
      startPractice(
        qs,
        page === 'review'
          ? {
              due: '到期复习',
              wrong: '错题重练',
              favorites: '收藏练习',
              scheduled: '计划复习',
              memo: '笔记复习',
            }[reviewTab]
          : '题库筛选',
      );
      break;
    }
    case 'more':
      limit += 30;
      drawList();
      break;
    case 'detail':
      detail(id, b.dataset.pick ? [...b.dataset.pick] : undefined);
      break;
    case 'one':
      startPractice([byId.get(id)], '单题练习');
      break;
    case 'remove':
      state.wrong = state.wrong.filter((v) => v !== id);
      save();
      drawList();
      $('#app .tabs').outerHTML = renderReviewTabs();
      toast('已移出错题本');
      break;
    case 'favorite': {
      const on = state.favorites.includes(id);
      if (on) state.favorites = state.favorites.filter((v) => v !== id);
      else state.favorites.unshift(id);
      save();
      document.querySelectorAll(`.fav[data-id="${id}"]`).forEach((el) => (el.outerHTML = favorite(id)));
      if (page === 'review') render(false);
      else if (page === 'library' && libFilter === 'favorites') drawList();
      toast(on ? '已取消收藏' : '已加入收藏');
      break;
    }
    case 'note': {
      const from = box.open;
      modal(
        '我的笔记 · #' + id,
        `<textarea id="note" maxlength="1800" aria-label="我的笔记" placeholder="记下错因、教材页码或自己的理解…">${esc(state.memo[id])}</textarea><div class="actions end">${button('saveNote', '保存笔记', 'btn primary', `data-id="${id}" data-from="${from ? '1' : ''}"`)}</div>`,
      );
      $('#note').focus();
      break;
    }
    case 'saveNote': {
      const txt = $('#note').value.trim();
      if (txt) state.memo[id] = txt;
      else delete state.memo[id];
      save();
      if (b.dataset.from) {
        if (page === 'review' || page === 'library') render(false);
        detail(id, detailSelection);
      } else {
        box.close();
        if (page === 'result') {
          const indexes = [...document.querySelectorAll('#paper details')].map((x) => x.open);
          drawPaper();
          document.querySelectorAll('#paper details').forEach((x, i) => (x.open = indexes[i]));
        } else render(false);
      }
      toast(txt ? '笔记已保存' : '笔记已清空');
      break;
    }
    case 'jump':
      jump(i);
      break;
    case 'pick':
      pick(value);
      break;
    case 'unpick': {
      const r = run();
      r.picks[r.ids[r.i]] = [];
      renderRun();
      break;
    }
    case 'prev':
      jump(run().i - 1);
      break;
    case 'next':
      next();
      break;
    case 'submit':
      submit();
      break;
    case 'pause':
      go('home');
      break;
    case 'sheet':
      modal('本轮进度', answerSheet(run(), page === 'examrun'));
      box.querySelector('.cursor')?.scrollIntoView({ block: 'center' });
      break;
    case 'flag': {
      const r = run(),
        k = r.ids[r.i];
      r.flags = r.flags.includes(k) ? r.flags.filter((x) => x !== k) : [...r.flags, k];
      renderRun();
      break;
    }
    case 'finishPractice':
      confirmAction('结束本轮练习？', '已提交的作答会保留，未提交的选择将丢弃。', 'complete', '结束练习');
      break;
    case 'complete':
      finishPractice();
      break;
    case 'redo':
    case 'again': {
      const r = finishedPractice;
      startPractice(
        r.ids
          .map((id) => byId.get(id))
          .filter((q) => act === 'again' || (r.done.includes(q.id) && matches(q, r.picks[q.id]) === false)),
        r.label,
        r.ids.length,
        r.mix,
      );
      break;
    }
    case 'submitPaper':
      askSubmit();
      break;
    case 'grade':
      grade();
      break;
    case 'abandon':
      confirmAction(
        '放弃本次考试？',
        '本次试卷和选择将被丢弃，不会判分，也不会写入学习记录。',
        'abandonYes',
        '放弃考试',
        true,
      );
      break;
    case 'abandonYes':
      state.exam = null;
      save();
      go('exam');
      break;
    case 'report':
      showPaper(i);
      break;
    case 'paperTab':
      examFilter = value;
      render(false);
      break;
    case 'redoExam': {
      const a = report(state.papers[paperIndex]);
      startPractice(
        [...a.bad, ...a.skipped].map((id) => byId.get(id)),
        '考后巩固',
      );
      break;
    }
    case 'past':
      go('records');
      $('#past').scrollIntoView({ block: 'center' });
      break;
    case 'historyMore':
      histLimit += 30;
      render(false);
      break;
    case 'export':
      exportState();
      break;
    case 'import':
      $('#file').click();
      break;
    case 'reset':
      confirmAction(
        '清空本机 V2 记录？',
        '本机的练习、考试、复习计划、笔记和收藏将被清空，无法撤销。旧版数据不受影响。',
        'resetYes',
        '确认清空',
        true,
      );
      break;
    case 'resetYes':
      state = { ...defaults(), theme: state.theme };
      save();
      go('settings');
      toast('已清空本机 V2 记录');
      break;
  }
}
function renderReviewTabs() {
  return tabs(
    {
      due: '到期 ' + dueIds().length,
      wrong: '错题 ' + state.wrong.length,
      favorites: '收藏 ' + state.favorites.length,
      memo: '笔记 ' + Object.keys(state.memo).length,
      scheduled: '计划 ' + Object.keys(state.review).length,
    },
    reviewTab,
    'reviewTab',
  );
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  if (state.exam && Date.now() >= state.exam.end) {
    tick();
    return;
  }
  if (state.exam && b.closest('header') && b.dataset.act !== 'theme') return;
  if (b.dataset.go) go(b.dataset.go);
  else doAction(b);
});
document.addEventListener('input', (e) => {
  if (!app.contains(e.target)) return;
  if (page === 'practice' || page === 'exam') updateMatches();
  if (page === 'library' || page === 'review') {
    query = $('#query').value;
    if (page === 'library') {
      libFilter = $('#libFilter').value;
      libType = $('#libType').value;
      libScope = $('#libScope').value;
    }
    limit = 20;
    drawList();
  }
});
box.addEventListener('close', () => {
  if (!box.open) box.replaceChildren();
});
$('#file').addEventListener('change', (e) => importState(e.target.files[0]));
document.addEventListener('keydown', (e) => {
  if (
    box.open ||
    !['running', 'examrun'].includes(page) ||
    e.repeat ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    e.target.matches('input,textarea,select')
  )
    return;
  if (state.exam && Date.now() >= state.exam.end) {
    tick();
    return;
  }
  const r = run(),
    id = r.ids[r.i],
    k = e.key.toUpperCase();
  if (k === 'ENTER' && e.target.matches('button')) return;
  const idx = /^[A-F]$/.test(k) ? k.charCodeAt(0) - 65 : /^[1-6]$/.test(k) ? +k - 1 : -1;
  if (idx >= 0 && r.orders[id][idx]) pick(r.orders[id][idx]);
  else if (k === 'ARROWLEFT') jump(r.i - 1);
  else if (k === 'ARROWRIGHT') next();
  else if (k === 'ENTER') {
    if (page === 'running' && !r.done.includes(id)) submit();
    else next();
  } else return;
  e.preventDefault();
});
let timeKey = stamp() + '-' + dueIds().length;
function refreshTime() {
  const k = stamp() + '-' + dueIds().length;
  if (k !== timeKey) {
    timeKey = k;
    if (!box.open && page === 'home') render(false);
    else if (!box.open && page === 'review' && reviewTab === 'due' && !$('#query')?.matches(':focus'))
      render(false);
  }
}
setInterval(() => {
  if (state.exam) tick();
  else refreshTime();
}, 1000);
// 只在一个标签页写进度。其他标签页的写入会使当前副本只读，避免旧状态覆盖新记录。
window.addEventListener('storage', (event) => {
  if (event.key !== key || !persistent || event.newValue === JSON.stringify(state)) return;
  persistent = false;
  warnStorage();
  $('#warning').textContent = '另一个窗口更新了学习记录，本页已暂停保存。请刷新后再继续，避免覆盖新进度。';
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    tick();
    refreshTime();
  }
});
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
});
if (migrated) save();
warnStorage();
go(state.exam ? 'examrun' : 'home');
if (migrated) toast('已从同一浏览器复制旧版记录，原记录不变');
if (!standaloneFile && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .register('./sw.js', { updateViaCache: 'none' })
    .then(() => navigator.serviceWorker.ready)
    .then(async (reg) => {
      const notify = () => {
        const ch = new MessageChannel();
        ch.port1.onmessage = (e) => {
          cacheOK = e.data === 'ready';
          cacheFailed = !cacheOK;
          updateConnection();
        };
        reg.active?.postMessage('verify', [ch.port2]);
      };
      notify();
      navigator.serviceWorker.addEventListener('controllerchange', notify);
    })
    .catch(() => {
      cacheFailed = true;
      updateConnection();
    });
} else {
  cacheFailed = true;
  updateConnection();
}
