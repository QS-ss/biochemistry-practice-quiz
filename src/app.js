(() => {
  'use strict';

  const DATA = QUIZ_DATA;
  const QUESTIONS = DATA.questions;
  const PRACTICEABLE_COUNT = QUESTIONS.filter((question) => question.canPractice !== false).length;
  const QUESTION_BY_ID = new Map(QUESTIONS.map((question) => [question.globalId, question]));
  const STORAGE_KEY = 'biochemistry-combined-offline-qbank-20261222-v1';
  const MAX_HISTORY = 1500;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const escapeHtml = (value) => String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
  const icon = (name, className = 'icon') => `<svg class="${className}"><use href="#i-${name}"></use></svg>`;

  function createDefaultState() {
    return {
      version: 1,
      theme: window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
      answered: {},
      history: [],
      wrong: [],
      favorites: [],
      daily: {},
      lastPracticeId: null
    };
  }

  function normalizeState(candidate) {
    const fresh = createDefaultState();
    if (!candidate || typeof candidate !== 'object') return fresh;
    const answered = {};
    if (candidate.answered && typeof candidate.answered === 'object') {
      for (const [key, value] of Object.entries(candidate.answered)) {
        if (QUESTION_BY_ID.has(Number(key)) && value && typeof value === 'object') {
          answered[Number(key)] = {
            selected: Array.isArray(value.selected) ? value.selected.map(String) : [],
            correct: value.correct === null ? null : Boolean(value.correct),
            attempts: Math.max(1, Number(value.attempts) || 1),
            firstAt: value.firstAt || new Date().toISOString(),
            lastAt: value.lastAt || new Date().toISOString()
          };
        }
      }
    }
    const uniqueKnownIds = (value) => [...new Set((Array.isArray(value) ? value : [])
      .map(Number)
      .filter((id) => QUESTION_BY_ID.has(id)))];
    const daily = {};
    if (candidate.daily && typeof candidate.daily === 'object') {
      for (const [key, value] of Object.entries(candidate.daily)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(key) && Number.isFinite(Number(value)) && Number(value) >= 0) {
          daily[key] = Number(value);
        }
      }
    }
    return {
      ...fresh,
      theme: candidate.theme === 'dark' ? 'dark' : candidate.theme === 'light' ? 'light' : fresh.theme,
      answered,
      wrong: uniqueKnownIds(candidate.wrong),
      favorites: uniqueKnownIds(candidate.favorites),
      daily,
      lastPracticeId: QUESTION_BY_ID.has(Number(candidate.lastPracticeId)) ? Number(candidate.lastPracticeId) : null,
      history: (Array.isArray(candidate.history) ? candidate.history : [])
        .filter((item) => item && QUESTION_BY_ID.has(Number(item.gid)))
        .slice(0, MAX_HISTORY)
        .map((item) => ({
          gid: Number(item.gid),
          selected: Array.isArray(item.selected) ? item.selected.map(String) : [],
          correct: item.correct === null ? null : Boolean(item.correct),
          at: item.at || new Date().toISOString()
        }))
    };
  }

  let storageEnabled = true;
  let state;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    state = stored ? normalizeState(JSON.parse(stored)) : createDefaultState();
  } catch (error) {
    storageEnabled = false;
    state = createDefaultState();
  }

  function saveState() {
    if (!storageEnabled) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      storageEnabled = false;
      updateStorageIndicator();
      toast('浏览器未允许保存记录，本次学习进度只保留在当前页面。', true);
    }
  }

  function updateStorageIndicator() {
    const indicator = $('#storageState');
    if (!indicator) return;
    indicator.innerHTML = storageEnabled
      ? '<span class="storage-dot"></span><span>学习记录保存在本机</span>'
      : '<span class="storage-dot" style="background:var(--coral)"></span><span>本浏览器无法持久保存</span>';
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    state.theme = theme;
    document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#10201d' : '#0f766e';
  }

  function dateKey(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function formatTime(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '--';
    const delta = Date.now() - date.getTime();
    if (delta < 60_000) return '刚刚';
    if (delta < 3_600_000) return `${Math.floor(delta / 60_000)} 分钟前`;
    if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)} 小时前`;
    return new Intl.DateTimeFormat('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }).format(date);
  }

  function formatShortDate(date) {
    return new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' }).format(date);
  }

  function sameAnswer(selected, answer) {
    const a = [...new Set(selected)].sort().join('');
    const b = [...new Set(String(answer).split(''))].sort().join('');
    return a === b;
  }

  function typeLabel(type) {
    if (type === 'multiple') return '多选题';
    if (type === 'truth') return '判断题';
    if (type === 'essay') return '论述题';
    return '单选题';
  }

  function isPracticeable(question) {
    return question.canPractice !== false;
  }

  function outcomeMeta(correct) {
    if (correct === true) return { className: 'correct', icon: 'check', label: '答对' };
    if (correct === false) return { className: 'incorrect', icon: 'wrong', label: '答错' };
    return { className: 'reference', icon: 'clock', label: '参考作答' };
  }

  function questionState(questionId) {
    return state.answered[questionId] || null;
  }

  function computedStats() {
    const answerEntries = Object.entries(state.answered);
    const answeredCount = answerEntries.length;
    const latestCorrect = answerEntries.filter(([, record]) => record.correct === true).length;
    const confirmedAnswers = answerEntries.filter(([, record]) => record.correct !== null).length;
    const referenceAnswers = answerEntries.filter(([, record]) => record.correct === null).length;
    const totalAttempts = answerEntries.reduce((sum, [, record]) => sum + record.attempts, 0);
    const accuracy = confirmedAnswers ? Math.round(latestCorrect / confirmedAnswers * 100) : null;
    const studyDays = Object.values(state.daily).filter((count) => count > 0).length;
    return {
      answeredCount,
      latestCorrect,
      totalAttempts,
      accuracy,
      confirmedAnswers,
      referenceAnswers,
      studyDays,
      wrongCount: state.wrong.length,
      favoriteCount: state.favorites.length,
      todayCount: state.daily[dateKey()] || 0
    };
  }

  function currentStreak() {
    let cursor = new Date();
    if (!(state.daily[dateKey(cursor)] > 0)) cursor.setDate(cursor.getDate() - 1);
    let streak = 0;
    while (state.daily[dateKey(cursor)] > 0) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  const SCOPE_LABELS = {
    legacy721: '721 综合原库',
    chapter514: '514 章节测验'
  };
  const chapterTags = [...new Set(QUESTIONS.flatMap((question) => question.chapters || []))]
    .sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }));

  function displaySources(question) {
    return (question.sourceLabels || []).join(' + ') || '未标注来源';
  }

  function matchesCollection(question, selector) {
    if (selector === 'all') return true;
    if (selector.startsWith('scope:')) {
      return (question.sourceScopes || []).includes(selector.slice(6));
    }
    if (selector.startsWith('chapter:')) {
      return (question.chapters || []).includes(selector.slice(8));
    }
    return false;
  }

  function populateChapterSelects() {
    const scopeOptions = Object.entries(SCOPE_LABELS)
      .map(([scope, label]) => `<option value="scope:${escapeHtml(scope)}">${escapeHtml(label)}（去重后）</option>`)
      .join('');
    const chapterOptions = chapterTags
      .map((chapter) => `<option value="chapter:${escapeHtml(chapter)}">章节 ${escapeHtml(chapter)}</option>`)
      .join('');
    const options = [
      '<option value="all">综合去重题库</option>',
      scopeOptions,
      `<optgroup label="514 章节测验">${chapterOptions}</optgroup>`
    ].join('');
    for (const selector of ['#practiceChapter', '#libraryChapter']) {
      const select = $(selector);
      if (select) select.innerHTML = options;
    }
  }

  function updateChrome() {
    const stats = computedStats();
    $('#headerTotal').textContent = `${QUESTIONS.length} 道题`;
    $('#sideTodayCount').textContent = `${stats.todayCount} 题`;
    $('#wrongNavCount').textContent = stats.wrongCount;
    $('#favoriteNavCount').textContent = stats.favoriteCount;
    $('#metricAnswered').textContent = stats.answeredCount;
    $('#metricTotalText').textContent = `/ ${PRACTICEABLE_COUNT} 可练`;
    $('#metricAccuracy').textContent = stats.accuracy == null ? '--' : `${stats.accuracy}%`;
    $('#metricCorrect').textContent = stats.confirmedAnswers
      ? `${stats.latestCorrect} 题最近答对${stats.referenceAnswers ? ` · ${stats.referenceAnswers} 题参考` : ''}`
      : '作答后显示';
    $('#metricWrong').textContent = stats.wrongCount;
    $('#metricStreak').textContent = currentStreak();
    $('#homeProgressPercent').textContent = `${Math.round(stats.answeredCount / PRACTICEABLE_COUNT * 100)}%`;
    $('#homeProgressOrb').style.setProperty('--progress', `${stats.answeredCount / PRACTICEABLE_COUNT * 360}deg`);
    $('#unansweredShortcutText').textContent = `${PRACTICEABLE_COUNT - stats.answeredCount} 道可练习题尚未作答`;
    $('#wrongShortcutText').textContent = stats.wrongCount ? `${stats.wrongCount} 道题等待巩固` : '答错后会自动收录';
    $('#favoriteShortcutText').textContent = stats.favoriteCount ? `${stats.favoriteCount} 道题已收藏` : '在答题页标记重点';
    $('#heroFootnote').textContent = stats.answeredCount
      ? `累计作答 ${stats.totalAttempts} 次 · 已学习 ${stats.studyDays} 天 · ${PRACTICEABLE_COUNT} 道可练习题`
      : `综合去重 ${QUESTIONS.length} 道题 · ${PRACTICEABLE_COUNT} 道可练习 · ${DATA.officialAnswers} 道官方答案`;
    const sourceStats = DATA.sourceStats;
    $('#sourceSummary').textContent = `由 ${sourceStats.sourceEntries} 条来源记录合并为 ${sourceStats.canonicalTotal} 道去重题；${sourceStats.officialAnswers} 道官方答案，${sourceStats.referenceOnly} 道个人参考，${sourceStats.answerConflicts} 道答案冲突，${sourceStats.noAnswers} 道暂无答案。另 ${sourceStats.blankStems} 道空题干只保留浏览。`;
    $('#practiceSourceNote').textContent = `当前 ${PRACTICEABLE_COUNT} 道可练；来源答案不一致的 ${DATA.answerConflicts} 道题会标为待核实，只记录作答，不自动判分或计入错题。`;
    updateStorageIndicator();
  }

  function renderHome() {
    updateChrome();
    const collectionRows = [
      { selector: 'scope:legacy721', label: '721 综合原库（去重后）' },
      { selector: 'scope:chapter514', label: '514 章节测验（去重后）' },
      ...chapterTags.map((chapter) => ({
        selector: `chapter:${chapter}`,
        label: `章节 ${chapter}`
      }))
    ]
      .map(({ selector, label }) => {
        const questions = QUESTIONS.filter(
          (question) => matchesCollection(question, selector) && isPracticeable(question)
        );
        const answered = questions.filter((question) => state.answered[question.globalId]).length;
        const percent = questions.length ? Math.round(answered / questions.length * 100) : 0;
        return { chapter: label, count: questions.length, answered, percent };
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
    $('#homeChapterList').innerHTML = collectionRows.map((row) => `
      <div class="chapter-row">
        <div class="chapter-info">
          <strong title="${escapeHtml(row.chapter)}">${escapeHtml(row.chapter)}</strong>
          <span>${row.answered}/${row.count}</span>
        </div>
        <div class="chapter-progress"><i style="width:${row.percent}%"></i></div>
        <span class="chapter-percent">${row.percent}%</span>
      </div>`).join('');

    const recent = state.history.slice(0, 5);
    $('#recentList').innerHTML = recent.length
      ? recent.map((item) => {
        const question = QUESTION_BY_ID.get(item.gid);
        const outcome = outcomeMeta(item.correct);
        return `<button class="recent-item" type="button" data-start-single="${item.gid}" style="width:100%;border-left:0;border-right:0;border-bottom:0;background:transparent;text-align:left;color:inherit">
          <span class="recent-status ${outcome.className}">${icon(outcome.icon)}</span>
          <span class="recent-main"><strong>${escapeHtml(question.stem)}</strong><span>${escapeHtml(displaySources(question))} · ${typeLabel(question.type)}</span></span>
          <span class="recent-time">${formatTime(item.at)}</span>
        </button>`;
      }).join('')
      : `<div class="empty-state" style="min-height:130px">
          <div><div class="empty-icon">${icon('clock')}</div><p>作答后，最近练习会显示在这里。</p></div>
        </div>`;
  }

  const practiceFilters = {
    search: '',
    chapter: 'all',
    type: 'all',
    status: 'all'
  };
  let practiceOrder = 'sequential';
  let session = null;

  function filterQuestions(filters) {
    const query = filters.search.trim().toLocaleLowerCase('zh-CN');
    return QUESTIONS.filter((question) => {
      if (query && !question.searchText.includes(query)) return false;
      if (filters.chapter !== 'all' && !matchesCollection(question, filters.chapter)) return false;
      if (filters.type !== 'all' && question.type !== filters.type) return false;
      const answer = state.answered[question.globalId];
      if (filters.status === 'unanswered' && answer) return false;
      if (filters.status === 'wrong' && !state.wrong.includes(question.globalId)) return false;
      if (filters.status === 'favorite' && !state.favorites.includes(question.globalId)) return false;
      if (filters.status === 'review' && !question.needsReview) return false;
      if (filters.status === 'mastered' && !(answer && answer.correct === true)) return false;
      return true;
    });
  }

  function practiceMatches() {
    return filterQuestions(practiceFilters).filter(isPracticeable);
  }

  function updatePracticeMatchCount() {
    const count = practiceMatches().length;
    const node = $('#matchCount');
    if (node) node.textContent = count;
    const startButton = $('#startPracticeButton');
    if (startButton) startButton.disabled = count === 0;
  }

  function updatePracticeFiltersFromControls() {
    practiceFilters.search = $('#practiceSearch').value;
    practiceFilters.chapter = $('#practiceChapter').value;
    practiceFilters.type = $('#practiceType').value;
    practiceFilters.status = $('#practiceStatus').value;
    updatePracticeMatchCount();
  }

  function shuffle(items) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function startSession(questions, label, limit = 'all') {
    const unique = [...new Map(questions.filter(isPracticeable).map((question) => [question.globalId, question])).values()];
    if (!unique.length) {
      toast('当前条件下没有可练习的题目。');
      return;
    }
    const prepared = limit === 'all' ? unique : unique.slice(0, Number(limit));
    session = {
      questions: prepared,
      index: 0,
      label,
      responses: new Map(),
      answered: 0,
      correct: 0,
      reference: 0
    };
    setView('practice', false);
    renderPractice();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function startDailyPractice() {
    const practiceable = QUESTIONS.filter(isPracticeable);
    const unanswered = shuffle(practiceable.filter((question) => !state.answered[question.globalId]));
    const reviewPriority = shuffle([
      ...practiceable.filter((question) => state.wrong.includes(question.globalId)),
      ...practiceable.filter((question) => question.needsReview)
    ]);
    const all = shuffle(practiceable);
    const daily = [...unanswered.slice(0, 16), ...reviewPriority.slice(0, 4), ...all]
      .filter((question, index, items) => items.findIndex((item) => item.globalId === question.globalId) === index)
      .slice(0, 20);
    startSession(daily, '每日练习');
  }

  function continuePractice() {
    setView('practice');
    if (session) {
      renderPractice();
      return;
    }
    const lastId = state.lastPracticeId;
    if (lastId && QUESTION_BY_ID.has(lastId)) {
      const practiceable = QUESTIONS.filter(isPracticeable);
      const index = Math.max(0, practiceable.findIndex((question) => question.globalId === lastId));
      session = {
        questions: practiceable,
        index: Math.max(0, index),
        label: '继续上次',
        responses: new Map(),
        answered: 0,
        correct: 0,
        reference: 0
      };
      renderPractice();
    } else {
      toast('还没有上次练习记录，先从顺序练习开始吧。');
    }
  }

  function startQuick(mode) {
    if (mode === 'random') {
      setView('practice');
      startSession(shuffle(QUESTIONS.filter(isPracticeable)), '随机练习', 20);
      return;
    }
    if (mode === 'wrong') {
      const questions = state.wrong.map((id) => QUESTION_BY_ID.get(id)).filter(Boolean);
      startSession(shuffle(questions), '错题重练');
      return;
    }
    if (mode === 'favorite') {
      const questions = state.favorites.map((id) => QUESTION_BY_ID.get(id)).filter(Boolean);
      startSession(shuffle(questions), '收藏练习');
      return;
    }
    if (mode === 'unanswered') {
      const questions = QUESTIONS.filter((question) => isPracticeable(question) && !state.answered[question.globalId]);
      setView('practice');
      startSession(questions, '未做题练习');
    }
  }

  function getSessionResponse(questionId) {
    if (!session) return null;
    if (!session.responses.has(questionId)) {
      session.responses.set(questionId, { selected: [], submitted: false });
    }
    return session.responses.get(questionId);
  }

  function renderPractice() {
    const setup = $('#practiceSetup');
    const runner = $('#practiceRunner');
    updatePracticeMatchCount();
    if (!session) {
      setup.hidden = false;
      runner.hidden = true;
      return;
    }
    setup.hidden = true;
    runner.hidden = false;
    if (session.index >= session.questions.length) {
      renderSessionComplete(runner);
      return;
    }
    const question = session.questions[session.index];
    state.lastPracticeId = question.globalId;
    const response = getSessionResponse(question.globalId);
    const answerKeys = String(question.answer).split('');
    const selected = response.selected;
    const submitted = response.submitted;
    const answerConfirmed = question.answerConfirmed !== false;
    const referenceAvailable = question.referenceAvailable !== false;
    const correct = submitted ? (answerConfirmed ? sameAnswer(selected, question.answer) : null) : false;
    const outcome = outcomeMeta(correct);
    const progress = ((session.index + 1) / session.questions.length) * 100;
    const answerText = question.answerText || answerKeys
      .map((key) => question.options.find((option) => option.key === key)?.text)
      .filter(Boolean)
      .join('；');
    const selectedText = selected
      .map((key) => question.options.find((option) => option.key === key)?.text)
      .filter(Boolean)
      .join('；');

    const options = question.options.map((option, index) => {
      const isSelected = selected.includes(option.key);
      const isCorrect = answerKeys.includes(option.key);
      let className = 'option';
      if (submitted && answerConfirmed && isCorrect) className += ' correct';
      if (submitted && answerConfirmed && isSelected && !isCorrect) className += ' incorrect';
      if (isSelected && (!submitted || !answerConfirmed)) className += ' selected';
      let mark = '';
      if (submitted && answerConfirmed && isCorrect) mark = icon('check');
      else if (submitted && answerConfirmed && isSelected && !isCorrect) mark = icon('wrong');
      else if (submitted && !answerConfirmed && isSelected) mark = icon('clock');
      return `<button class="${className}" type="button" data-option="${escapeHtml(option.key)}" ${submitted ? 'disabled' : ''} aria-pressed="${isSelected}">
        <span class="option-key">${escapeHtml(option.key)}</span>
        <span class="option-text">${escapeHtml(option.text)}</span>
        <span class="option-mark">${mark}</span>
      </button>`;
    }).join('');

    const feedback = submitted ? `
      <div class="feedback-panel">
        <div class="feedback-head ${outcome.className}">
          <span class="feedback-icon">${icon(outcome.icon)}</span>
          <div class="feedback-title">
            <strong>${correct === true ? '回答正确' : correct === false ? '这次没有答对' : question.answerConflict ? '作答已记录，来源答案存在冲突' : '作答已记录，官方答案尚未公布'}</strong>
            <span>${correct === true ? '判断准确，继续保持。' : correct === false ? '查看正确答案与解析，再练一次会更牢。' : question.answerConflict ? '两套来源的语义答案不同，请结合教材或教师答案核实。' : '下方保留原整理稿中的个人作答，仅供核对参考。'}</span>
          </div>
        </div>
        <div class="feedback-body">
          <p class="answer-line">${answerConfirmed
            ? `正确答案：<strong>${escapeHtml(`${question.answer} · ${answerText}`)}</strong>`
            : question.answerConflict
              ? `来源参考答案（存在冲突）：<strong>${escapeHtml(`${question.answer} · ${answerText}`)}</strong>`
            : referenceAvailable
              ? `参考作答（官方未公布）：<strong>${escapeHtml(`${question.answer} · ${answerText}`)}</strong>`
              : '暂无可用答案：原整理稿未提供个人作答或官方答案。'}</p>
          ${selectedText ? `<p class="answer-line" style="margin-bottom:0">你的选择：${escapeHtml(`${selected.sort().join('')} · ${selectedText}`)}</p>` : ''}
          <div class="explanation ${question.explanation.trim() ? '' : 'empty'}">
            <span class="explanation-label">${icon('info')}答案解析</span>
            <p>${escapeHtml(question.explanation.trim() || (answerConfirmed
              ? '原始题库未提供本题解析。答案来自原整理稿的官方答案标记，仍建议结合教材或课堂笔记复核。'
              : question.answerConflict
                ? '两套来源给出的语义答案不一致，系统不会擅自判定哪套答案正确。本题只记录作答，不进入错题或正确率。'
              : referenceAvailable
                ? '原整理稿未提供本题解析，且官方尚未公布答案。本题不会计入错题或正确率，请以教材和教师讲授为准。'
                : '原整理稿未提供本题解析，也没有可用答案。本次选择只会作为学习记录，不计入错题或正确率。'))}</p>
          </div>
        </div>
      </div>` : '';

    runner.innerHTML = `
      <div class="runner-topbar">
        <button class="runner-back" type="button" data-practice-setup>${icon('left')}<span>退出本轮</span></button>
        <div class="runner-progress-wrap"><i style="width:${progress}%"></i></div>
        <div class="runner-counter"><strong>${session.index + 1}</strong> / ${session.questions.length} · ${escapeHtml(session.label)}</div>
      </div>
      <article class="question-card">
        <div class="question-meta">
          <span class="tag type">${typeLabel(question.type)}</span>
          <span class="tag">第 ${question.globalId} 题</span>
          ${question.needsReview ? `<span class="tag warning">${icon('flag')}待复核</span>` : ''}
          ${state.favorites.includes(question.globalId) ? '<span class="tag favorite">已收藏</span>' : ''}
        </div>
        <h2 class="question-title">${escapeHtml(question.stem)}</h2>
        <p class="question-source-line">题目来源：${escapeHtml(displaySources(question))}${question.sourceRefs?.length ? ` · 来源编号：${escapeHtml(question.sourceRefs.map((ref) => `${ref.label} #${ref.id}`).join("、"))}` : ''}${question.chapters?.length ? ` · 章节：${escapeHtml(question.chapters.join("、"))}` : ''}</p>
        ${question.needsReview ? `<div class="review-notice">${icon('flag')}<div><strong>此题已标记待人工复核</strong>${escapeHtml(question.reviewNote || '原始数据存在格式或内容疑点。')}</div></div>` : ''}
        <div class="option-list" role="group" aria-label="请选择答案">${options}</div>
        ${feedback}
        <div class="question-actions">
          <button class="button secondary" type="button" data-prev ${session.index === 0 ? 'disabled' : ''}>${icon('left')}上一题</button>
          <button class="favorite-button ${state.favorites.includes(question.globalId) ? 'active' : ''}" type="button" data-favorite="${question.globalId}" aria-label="${state.favorites.includes(question.globalId) ? '取消收藏' : '收藏本题'}">${icon('star')}</button>
          <span class="spacer"></span>
          ${submitted
            ? `<button class="button primary" type="button" data-next>${session.index + 1 >= session.questions.length ? '查看结果' : '下一题'}${icon('arrow')}</button>`
            : '<button class="button primary" type="button" data-submit disabled>提交答案</button>'}
        </div>
      </article>`;
    const submit = $('[data-submit]', runner);
    if (submit) submit.disabled = selected.length === 0;
    updateChrome();
  }

  function renderSessionComplete(root) {
    const confirmedAnswers = session.answered - session.reference;
    const accuracy = confirmedAnswers ? Math.round(session.correct / confirmedAnswers * 100) : 0;
    root.innerHTML = `
      <div class="session-complete">
        <div class="complete-icon">${icon('check')}</div>
        <h2>本轮完成</h2>
        <p>${escapeHtml(session.label)}已结束。记录已经保存到本机。</p>
        <div class="complete-stats">
          <div class="complete-stat"><strong>${session.answered}</strong><span>本轮作答</span></div>
          <div class="complete-stat"><strong>${session.correct}</strong><span>回答正确</span></div>
          <div class="complete-stat"><strong>${session.reference ? `${accuracy}%*` : `${accuracy}%`}</strong><span>${session.reference ? `*另有 ${session.reference} 题参考作答` : '本轮正确率'}</span></div>
        </div>
        <div class="complete-actions">
          <button class="button primary" type="button" data-practice-again">${icon('shuffle')}再练一轮</button>
          <button class="button secondary" type="button" data-practice-setup>返回筛选</button>
          <button class="button secondary" type="button" data-nav="home">回到首页</button>
        </div>
      </div>`;
  }

  function selectOption(key) {
    if (!session || session.index >= session.questions.length) return;
    const question = session.questions[session.index];
    const response = getSessionResponse(question.globalId);
    if (response.submitted) return;
    if (question.type === 'single' || question.type === 'truth') {
      response.selected = [key];
      submitCurrentAnswer();
      return;
    } else if (response.selected.includes(key)) {
      response.selected = response.selected.filter((selected) => selected !== key);
    } else {
      response.selected = [...response.selected, key].sort();
    }
    renderPractice();
  }

  function submitCurrentAnswer() {
    if (!session || session.index >= session.questions.length) return;
    const question = session.questions[session.index];
    const response = getSessionResponse(question.globalId);
    if (response.submitted || !response.selected.length) return;
    response.submitted = true;
    const correct = question.answerConfirmed === false
      ? null
      : sameAnswer(response.selected, question.answer);
    const now = new Date().toISOString();
    const previous = state.answered[question.globalId];
    state.answered[question.globalId] = {
      selected: [...response.selected].sort(),
      correct,
      attempts: (previous?.attempts || 0) + 1,
      firstAt: previous?.firstAt || now,
      lastAt: now
    };
    if (correct === false && !state.wrong.includes(question.globalId)) state.wrong.push(question.globalId);
    state.history.unshift({
      gid: question.globalId,
      selected: [...response.selected].sort(),
      correct,
      at: now
    });
    state.history = state.history.slice(0, MAX_HISTORY);
    const today = dateKey();
    state.daily[today] = (state.daily[today] || 0) + 1;
    state.lastPracticeId = question.globalId;
    session.answered++;
    if (correct === true) session.correct++;
    if (correct === null) session.reference++;
    saveState();
    renderPractice();
    renderHome();
    $('#liveRegion').textContent = correct === true
      ? `回答正确。答案是 ${question.answer}，${question.answerText}`
      : correct === false
        ? `回答错误。正确答案是 ${question.answer}，${question.answerText}`
        : question.answerConflict
          ? '作答已记录。两套来源的语义答案存在冲突，不计入正确率或错题。'
          : '作答已记录。官方答案尚未公布，不计入正确率或错题。';
  }

  function nextQuestion() {
    if (!session) return;
    if (session.index + 1 < session.questions.length) {
      session.index++;
      renderPractice();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      session.index = session.questions.length;
      renderPractice();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function previousQuestion() {
    if (!session || session.index === 0) return;
    session.index--;
    renderPractice();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function resetPractice() {
    session = null;
    $('#practiceSetup').hidden = false;
    $('#practiceRunner').hidden = true;
    updatePracticeMatchCount();
  }

  function toggleFavorite(questionId) {
    const id = Number(questionId);
    const index = state.favorites.indexOf(id);
    if (index >= 0) {
      state.favorites.splice(index, 1);
      toast('已取消收藏');
    } else {
      state.favorites.push(id);
      toast('已收藏本题');
    }
    saveState();
    updateChrome();
    renderHome();
    if (session) renderPractice();
    if ($('#view-favorites').classList.contains('active')) renderCollection('favorites');
    if ($('#view-library').classList.contains('active')) renderLibrary();
  }

  function statusMarkup(questionId) {
    const answer = questionState(questionId);
    if (!answer) return `<span class="list-state">${icon('clock')}未作答</span>`;
    const outcome = outcomeMeta(answer.correct);
    return `<span class="list-state ${outcome.className}">${icon(outcome.icon)}${answer.correct === null ? '官方答案待公布' : `最近${outcome.label}`}</span>`;
  }

  function renderQuestionCards(questions, options = {}) {
    if (!questions.length) {
      const emptyTitle = options.emptyTitle || '暂时没有题目';
      const emptyText = options.emptyText || '换一个搜索条件试试。';
      return `<div class="empty-state">
        <div><div class="empty-icon">${icon(options.emptyIcon || 'library')}</div><h3>${escapeHtml(emptyTitle)}</h3><p>${escapeHtml(emptyText)}</p></div>
      </div>`;
    }
    return questions.map((question) => `
      <article class="question-list-card">
        <div class="list-card-head">
          <div class="list-card-tags">
            <span class="tag type">${typeLabel(question.type)}</span>
            ${question.needsReview ? `<span class="tag warning">${icon('flag')}待复核</span>` : ''}
            ${state.favorites.includes(question.globalId) ? `<span class="tag favorite">${icon('star')}已收藏</span>` : ''}
          </div>
          <span class="list-index">#${question.globalId}</span>
        </div>
        <h3>${escapeHtml(question.stem)}</h3>
        <div class="list-source">${escapeHtml(displaySources(question))}${question.chapters?.length ? ` · 章节 ${escapeHtml(question.chapters.join("、"))}` : ''}</div>
        <div class="list-card-footer">
          ${statusMarkup(question.globalId)}
          <div class="card-actions">
            <button class="mini-button" type="button" data-favorite="${question.globalId}" aria-label="${state.favorites.includes(question.globalId) ? '取消收藏' : '收藏'}">${icon('star')}</button>
            ${options.showRemoveWrong ? `<button class="mini-button delete-wrong" type="button" data-remove-wrong="${question.globalId}" aria-label="移出错题本">移出</button>` : ''}
            <button class="mini-button" type="button" data-start-single="${question.globalId}">${icon('play')}练这题</button>
          </div>
        </div>
      </article>`).join('');
  }

  const collectionVisible = { wrong: 30, favorites: 30 };

  function collectionQuestions(type) {
    const ids = type === 'wrong' ? state.wrong : state.favorites;
    const search = $(type === 'wrong' ? '#wrongSearch' : '#favoriteSearch').value.trim().toLocaleLowerCase('zh-CN');
    return ids
      .map((id) => QUESTION_BY_ID.get(id))
      .filter(Boolean)
      .filter((question) => !search || question.searchText.includes(search));
  }

  function renderCollection(type) {
    const questions = collectionQuestions(type);
    const visible = questions.slice(0, collectionVisible[type]);
    const container = $(type === 'wrong' ? '#wrongList' : '#favoriteList');
    let html = renderQuestionCards(visible, type === 'wrong'
      ? {
        showRemoveWrong: true,
        emptyTitle: '错题本还是空的',
        emptyText: '答错的题会自动出现在这里；也可以在练习页主动把重点题加入错题本。',
        emptyIcon: 'wrong'
      }
      : {
        emptyTitle: '还没有收藏题目',
        emptyText: '进入任意练习，点击题目下方的星标即可收藏。',
        emptyIcon: 'star'
      });
    if (questions.length > visible.length) {
      html += `<div class="load-more-wrap" style="grid-column:1/-1"><button class="button secondary" type="button" data-load-collection="${type}">加载更多（剩余 ${questions.length - visible.length} 道）</button></div>`;
    }
    container.innerHTML = html;
    const startButton = $(type === 'wrong' ? '#startWrongButton' : '#startFavoriteButton');
    startButton.disabled = questions.length === 0;
  }

  function startCollectionPractice(type) {
    const questions = collectionQuestions(type);
    startSession(shuffle(questions), type === 'wrong' ? '错题练习' : '收藏练习');
  }

  function removeFromWrong(questionId) {
    const id = Number(questionId);
    state.wrong = state.wrong.filter((item) => item !== id);
    saveState();
    updateChrome();
    renderHome();
    renderCollection('wrong');
    toast('已移出错题本');
  }

  function renderRecords() {
    const stats = computedStats();
    $('#recordMetrics').innerHTML = `
      <div class="record-card"><span>累计作答次数</span><strong>${stats.totalAttempts}</strong><small>每次提交均计入</small></div>
      <div class="record-card"><span>去重已答题</span><strong>${stats.answeredCount}</strong><small>覆盖 ${Math.round(stats.answeredCount / PRACTICEABLE_COUNT * 100)}% 可练习题</small></div>
      <div class="record-card"><span>最近正确率</span><strong>${stats.accuracy == null ? '--' : `${stats.accuracy}%`}</strong><small>按每题最近一次作答</small></div>
      <div class="record-card"><span>学习天数</span><strong>${stats.studyDays}</strong><small>当前连续 ${currentStreak()} 天</small></div>`;

    const days = [];
    for (let offset = 13; offset >= 0; offset--) {
      const date = new Date();
      date.setHours(12, 0, 0, 0);
      date.setDate(date.getDate() - offset);
      const key = dateKey(date);
      days.push({ date, key, count: state.daily[key] || 0 });
    }
    const max = Math.max(1, ...days.map((day) => day.count));
    $('#activityChart').innerHTML = days.map((day) => `
      <div class="day-column" title="${day.key}：${day.count} 题">
        <em>${day.count || ''}</em>
        <div class="day-bar-wrap"><i class="day-bar" style="height:${Math.max(3, day.count / max * 100)}%"></i></div>
        <span>${formatShortDate(day.date)}</span>
      </div>`).join('');

    $('#historyList').innerHTML = state.history.length
      ? state.history.slice(0, 30).map((item) => {
        const question = QUESTION_BY_ID.get(item.gid);
        const outcome = outcomeMeta(item.correct);
        return `<button class="history-row" type="button" data-start-single="${item.gid}" style="width:100%;border-left:0;border-right:0;border-bottom:0;background:transparent;text-align:left;color:inherit">
          <span class="history-status ${outcome.className}">${icon(outcome.icon)}</span>
          <span class="history-question">${escapeHtml(question.stem)}</span>
          <span class="history-type">${typeLabel(question.type)}</span>
          <span class="history-time">${formatTime(item.at)}</span>
        </button>`;
      }).join('')
      : `<div class="empty-state" style="min-height:170px"><div><div class="empty-icon">${icon('chart')}</div><p>完成第一道题后，这里会显示详细记录。</p></div></div>`;
  }

  const libraryFilters = {
    search: '',
    chapter: 'all',
    type: 'all',
    status: 'all'
  };
  let libraryVisible = 40;

  function libraryMatches() {
    return filterQuestions(libraryFilters);
  }

  function renderLibrary(resetLimit = false) {
    if (resetLimit) libraryVisible = 40;
    const matches = libraryMatches();
    const visible = matches.slice(0, libraryVisible);
    $('#libraryCount').textContent = matches.length;
    $('#libraryList').innerHTML = renderQuestionCards(visible, {
      emptyTitle: '没有找到匹配题目',
      emptyText: '尝试缩短关键词，或把来源、章节和显示状态改回“全部”。',
      emptyIcon: 'search'
    });
    const more = $('#libraryLoadMore');
    more.hidden = matches.length <= visible.length;
    more.textContent = `加载更多（剩余 ${Math.max(0, matches.length - visible.length)} 道）`;
  }

  function updateLibraryFilters(resetLimit = true) {
    libraryFilters.search = $('#librarySearch').value;
    libraryFilters.chapter = $('#libraryChapter').value;
    libraryFilters.type = $('#libraryType').value;
    libraryFilters.status = $('#libraryStatus').value;
    renderLibrary(resetLimit);
  }

  function setView(view, scroll = true) {
    $$('.view').forEach((section) => section.classList.toggle('active', section.id === `view-${view}`));
    $$('.nav-item').forEach((button) => button.classList.toggle('active', button.dataset.nav === view));
    if (view === 'home') renderHome();
    if (view === 'practice') renderPractice();
    if (view === 'wrong') renderCollection('wrong');
    if (view === 'favorites') renderCollection('favorites');
    if (view === 'records') renderRecords();
    if (view === 'library') renderLibrary();
    if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function toast(message, isError = false) {
    const region = $('#toastRegion');
    const node = document.createElement('div');
    node.className = `toast${isError ? ' error' : ''}`;
    node.textContent = message;
    region.append(node);
    setTimeout(() => {
      node.style.opacity = '0';
      node.style.transform = 'translateY(6px)';
      setTimeout(() => node.remove(), 250);
    }, 2300);
  }

  function exportRecords() {
    const blob = new Blob([JSON.stringify({ ...state, exportedAt: new Date().toISOString() }, null, 2)], {
      type: 'application/json;charset=utf-8'
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `医学生物化学学习记录-${dateKey()}.json`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    toast('学习记录已导出');
  }

  async function importRecords(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object') throw new Error('invalid');
      if (!window.confirm('导入会替换当前浏览器中的学习记录。确定继续吗？')) return;
      state = normalizeState(parsed);
      applyTheme(state.theme);
      saveState();
      populateChapterSelects();
      renderHome();
      renderRecords();
      setView('records', false);
      toast('学习记录导入成功');
    } catch (error) {
      toast('导入失败：文件不是有效的学习记录 JSON。', true);
    } finally {
      $('#importFile').value = '';
    }
  }

  function resetRecords() {
    if (!window.confirm('确定清空所有答题进度、错题和收藏吗？此操作无法撤销。')) return;
    const theme = state.theme;
    state = createDefaultState();
    state.theme = theme;
    session = null;
    saveState();
    renderHome();
    renderPractice();
    renderRecords();
    toast('学习记录已清空');
  }

  function attachEvents() {
    $('#themeButton').addEventListener('click', () => {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
      saveState();
      toast(state.theme === 'dark' ? '已切换为深色主题' : '已切换为浅色主题');
    });

    $('#startDailyButton').addEventListener('click', startDailyPractice);
    $('#continueButton').addEventListener('click', continuePractice);

    for (const input of ['#practiceSearch', '#practiceChapter', '#practiceType', '#practiceStatus']) {
      const node = $(input);
      node.addEventListener(input === '#practiceSearch' ? 'input' : 'change', updatePracticeFiltersFromControls);
    }

    $$('[data-order]').forEach((button) => {
      button.addEventListener('click', () => {
        practiceOrder = button.dataset.order;
        $$('[data-order]').forEach((item) => item.classList.toggle('selected', item === button));
      });
    });

    $('#startPracticeButton').addEventListener('click', () => {
      const limit = $('#practiceLimit').value;
      let questions = practiceMatches();
      if (practiceOrder === 'random') questions = shuffle(questions);
      startSession(questions, practiceOrder === 'random' ? '随机筛选练习' : '顺序筛选练习', limit);
    });

    for (const input of ['#librarySearch', '#libraryChapter', '#libraryType', '#libraryStatus']) {
      const node = $(input);
      node.addEventListener(input === '#librarySearch' ? 'input' : 'change', () => updateLibraryFilters(true));
    }
    $('#libraryLoadMore').addEventListener('click', () => {
      libraryVisible += 40;
      renderLibrary();
    });
    $('#randomFromLibrary').addEventListener('click', () => {
      const questions = libraryMatches().filter(isPracticeable);
      if (!questions.length) {
        toast('没有符合当前筛选条件的题目。');
        return;
      }
      startSession([shuffle(questions)[0]], '随机练一题');
    });

    $('#wrongSearch').addEventListener('input', () => {
      collectionVisible.wrong = 30;
      renderCollection('wrong');
    });
    $('#favoriteSearch').addEventListener('input', () => {
      collectionVisible.favorites = 30;
      renderCollection('favorites');
    });
    $('#startWrongButton').addEventListener('click', () => startCollectionPractice('wrong'));
    $('#startFavoriteButton').addEventListener('click', () => startCollectionPractice('favorites'));

    $('#exportButton').addEventListener('click', exportRecords);
    $('#importButton').addEventListener('click', () => $('#importFile').click());
    $('#importFile').addEventListener('change', (event) => importRecords(event.target.files[0]));
    $('#resetButton').addEventListener('click', resetRecords);

    document.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const nav = target.closest('[data-nav]');
      if (nav) {
        setView(nav.dataset.nav);
        return;
      }
      const quick = target.closest('[data-quick]');
      if (quick) {
        startQuick(quick.dataset.quick);
        return;
      }
      const single = target.closest('[data-start-single]');
      if (single) {
        const question = QUESTION_BY_ID.get(Number(single.dataset.startSingle));
        if (question) startSession([question], '单题练习');
        return;
      }
      const favorite = target.closest('[data-favorite]');
      if (favorite) {
        toggleFavorite(favorite.dataset.favorite);
        return;
      }
      const removeWrong = target.closest('[data-remove-wrong]');
      if (removeWrong) {
        removeFromWrong(removeWrong.dataset.removeWrong);
        return;
      }
      const more = target.closest('[data-load-collection]');
      if (more) {
        const type = more.dataset.loadCollection;
        collectionVisible[type] += 30;
        renderCollection(type);
        return;
      }
      const option = target.closest('[data-option]');
      if (option && !option.disabled) {
        selectOption(option.dataset.option);
        return;
      }
      if (target.closest('[data-submit]')) {
        submitCurrentAnswer();
        return;
      }
      if (target.closest('[data-next]')) {
        nextQuestion();
        return;
      }
      if (target.closest('[data-prev]')) {
        previousQuestion();
        return;
      }
      if (target.closest('[data-practice-setup]')) {
        resetPractice();
        return;
      }
      if (target.closest('[data-practice-again]')) {
        const questions = session?.questions || [];
        const label = session?.label || '练习';
        startSession(shuffle(questions), label);
      }
    });

    document.addEventListener('keydown', (event) => {
      const tag = event.target?.tagName?.toLowerCase();
      if (['input', 'select', 'textarea'].includes(tag) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (!$('#view-practice').classList.contains('active') || !session || session.index >= session.questions.length) return;
      const question = session.questions[session.index];
      const response = getSessionResponse(question.globalId);
      if (response.submitted) {
        if (event.key === 'Enter' || event.key === 'ArrowRight') {
          event.preventDefault();
          nextQuestion();
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          previousQuestion();
        }
        return;
      }
      const letter = event.key.length === 1 && /^[a-fA-F]$/.test(event.key)
        ? event.key.toUpperCase()
        : /^[1-6]$/.test(event.key)
          ? String.fromCharCode(64 + Number(event.key))
          : null;
      if (letter && question.options.some((option) => option.key === letter)) {
        event.preventDefault();
        selectOption(letter);
      } else if (event.key === 'Enter' && response.selected.length) {
        event.preventDefault();
        submitCurrentAnswer();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        previousQuestion();
      }
    });
  }

  function init() {
    applyTheme(state.theme);
    populateChapterSelects();
    attachEvents();
    renderHome();
    updatePracticeMatchCount();
    updateStorageIndicator();
  }

  init();
})();
