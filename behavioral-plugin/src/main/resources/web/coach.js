window.createCoach = (el, send, render, announce, formatTimer) => {
  const text = value => el('div', {}, value);
  const muted = value => el('div', { className: 'muted' }, value);
  const button = (label, onClick, disabled = false) =>
    el('button', { onClick, disabled, 'data-focus-key': label }, label);
  const option = (value, label, selected = false) => el('option', { value, selected }, label);
  const select = (label, ...options) => el('select', { 'aria-label': label, 'data-focus-key': label }, ...options);
  const details = (label, ...nodes) => el('details', {}, el('summary', {}, label),
    el('div', { className: 'stack' }, ...nodes));
  const passing = result => ['Strong hire', 'Hire'].includes(result?.verdict);
  const current = entry => entry.results.find(r => !r.stale);
  const newest = (a, b) => Date.parse(b.date) - Date.parse(a.date);
  let mock = null;
  let tick;
  const used = new Set();

  function profile(state) {
    const field = select('Interviewer profile', ...state.profiles.map(p => option(p, p, p === state.profile)));
    field.style.width = 'auto';
    field.onchange = () => send({ type: 'selectProfile', profile: field.value });
    return field;
  }

  function dashboard({ bank, questions, targetLevel }) {
    const competencies = [...new Set(questions.map(q => q.competency))];
    const families = new Map();
    const weak = new Map();
    const ready = new Set();
    const byQuestion = new Map(questions.map(q => [q.id, q]));
    for (const entry of bank) {
      if (!families.has(entry.family)) families.set(entry.family, new Map());
      const row = families.get(entry.family);
      const competency = byQuestion.get(entry.question).competency;
      const result = current(entry);
      const previous = row.get(competency);
      if (!previous || (result && (!previous.result || newest(result, previous.result) < 0))) {
        row.set(competency, { entry, result });
      }
      for (const [name, score] of Object.entries(result?.scores || {})) {
        if (score >= 3) continue;
        if (!weak.has(name)) weak.set(name, new Set());
        weak.get(name).add(entry.family);
      }
    }
    const counts = new Map(competencies.map(c => [c, 0]));
    const rows = [];
    for (const [family, row] of families) {
      const label = bank.find(e => e.id === family)?.label || row.values().next().value.entry.label;
      const cells = competencies.map(c => {
        const item = row.get(c);
        if (passing(item?.result)) {
          counts.set(c, counts.get(c) + 1);
          ready.add(family);
        }
        return el('td', {}, item ? item.result?.verdict || 'Draft' : '—');
      });
      rows.push(el('tr', {}, el('th', { scope: 'row' }, label), ...cells));
    }
    const covered = [...counts.values()].filter(n => n > 0).length;
    const backups = [...counts.values()].filter(n => n > 1).length;
    const gaps = [...weak].filter(([, ids]) => ids.size > 1).sort((a, b) => b[1].size - a[1].size);
    const recommendations = questions.map(q => {
      const result = bank.filter(e => e.question === q.id).map(current).filter(Boolean).sort(newest)[0];
      const gap = gaps.find(([name]) => result?.scores[name] < 3);
      const count = counts.get(q.competency);
      if (gap) return [0, q, `Rework ${gap[0]}`];
      if (result && !passing(result)) return [1, q, `Retry after ${result.verdict}`];
      if (!count) return [2, q, 'Cover a gap'];
      if (!result) return [3, q, 'Try a new framing'];
      return [count === 1 ? 4 : 5, q, count === 1 ? 'Add a backup' : 'Rehearse blind'];
    }).sort(([a], [b]) => a - b);
    const mocks = bank.flatMap(e => e.results).filter(r => r.round === 'mock'
      && Date.now() - Date.parse(r.date) < 30 * 86400000).length;
    return el('section', { className: 'card stack' },
      el('h2', {}, `${targetLevel} readiness`),
      text(`${covered}/${competencies.length} competencies at Hire+ · ${ready.size} distinct ready stories · ${backups} competencies with backups · ${mocks} mocks in 30 days`),
      ...gaps.slice(0, 3).map(([name, ids]) => muted(`${name}: below 3 in ${ids.size} stories`)),
      el('div', { className: 'row' }, ...recommendations.slice(0, 3).map(([, q, reason]) =>
        button(`${reason}: ${q.title}`, () => send({ type: 'selectQuestion', id: q.id })))),
      details('Story coverage and gaps', muted('Latest current review per experience and competency. Header badges show personal bests.'),
        ...competencies.map(c => text(`${c}: ${counts.get(c)} ready`)),
        el('div', { className: 'coverage', tabindex: '0' }, el('table', {},
          el('thead', {}, el('tr', {}, el('th', {}, 'Story'), ...competencies.map(c => el('th', { scope: 'col' }, c)))),
          el('tbody', {}, ...rows)))));
  }

  function history(state) {
    const results = state.bank.filter(e => e.question === state.selected.id)
      .flatMap(e => e.results.map(r => ({ ...r, label: e.label }))).sort(newest);
    if (!results.length) return null;
    const latest = results.find(r => !r.stale);
    return details(`Compare reviews · Latest: ${latest?.verdict || 'edited'} · Best: ${state.questions.find(q => q.id === state.selected.id).verdict || '—'}`,
      ...results.map((r, i) => {
        const previous = results[i + 1];
        return el('div', { className: 'card' },
          el('strong', {}, `${r.label} · ${r.round} · ${r.verdict}${r.stale ? ' (edited)' : ''}`),
          muted(new Date(r.date).toLocaleString()),
          ...Object.entries(r.scores).map(([name, score]) => {
            const prior = previous?.scores[name];
            return text(`${name}: ${prior ? `${prior} → ` : ''}${score}/4`);
          }));
      }),
      ...state.reviews.slice(1).map(r => details(`${r.createdAt} · ${r.round} · ${r.verdict || 'Unparsed'}`,
        text(r.followUpAnswers), text(r.summary || r.raw), ...r.dimensions.map(d => text(`${d.name}: ${d.gaps.join('; ')}`)))));
  }

  function controls(state, resetTimer) {
    const { bank, selected } = state;
    const source = select('Story to reframe', ...bank.map(e => option(e.id, e.label)));
    const minutes = select('Mock duration', ...[5, 10, 15, 30].map(n => option(String(n), `${n} min`, n === 15)));
    const family = select('Experience for mock', option('', 'New experience'),
      ...[...new Map(bank.map(e => [e.family, bank.find(b => b.id === e.family)?.label || e.label]))]
        .map(([id, label]) => option(id, label)));
    const warning = muted('');
    family.onchange = () => {
      warning.textContent = used.has(family.value) ? 'Already used in this practice loop. Consider a different story.' : '';
    };
    const name = el('input', { 'aria-label': 'Story name', placeholder: 'Name this experience',
      value: selected.attempts.find(a => a.id === selected.selectedAttempt)?.customLabel || '' });
    return el('div', { className: 'stack' },
      history(state), dictation(),
      bank.length ? details('Reuse or name a story', source,
        button('Copy into this question', () => {
          const from = bank.find(e => e.id === source.value);
          send({ type: 'reuse', source: from.question, id: from.id });
        }, state.running),
        selected.selectedAttempt ? el('div', { className: 'row' }, name,
          button('Save name', () => send({ type: 'renameAttempt', id: selected.selectedAttempt, label: name.value }))) : null) : null,
      details('Blind mock interview', minutes, family, warning,
        muted('Type or dictate from memory. Each request sends the transcript to Copilot. Finishing saves a separate draft.'),
        button('Start blind mock', () => {
          resetTimer();
          mock = { id: selected.id, family: family.value, question: selected.prompt, transcript: '', answer: '',
            deadline: Date.now() + Number(minutes.value) * 60000, pending: null };
          render('mock-answer');
        }, state.running),
        button('Reset practice loop', () => { used.clear(); warning.textContent = 'Loop reset.'; })));
  }

  function delivery(answer, ms) {
    const words = answer.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || [];
    const fillers = answer.match(/\b(?:um+|uh+|erm+|you know|basically|like)\b/gi) || [];
    return `${words.length} words · ${ms >= 1000 ? Math.round(words.length * 60000 / ms) + ' estimated wpm' : 'Too short to estimate pace'} · ${fillers.length} possible fillers`;
  }

  function receive(state) {
    if (!mock?.pending || state.running) return;
    if (state.finishedMock && mock.pending.finish) {
      used.add(mock.family || state.finishedMock);
      clearInterval(tick);
      mock = null;
      return;
    }
    if (state.probe && !mock.pending.finish) {
      mock.transcript = mock.pending.transcript;
      mock.question = state.probe;
      mock.answer = '';
      announce(state.probe);
    }
    mock.pending = null;
  }

  function session(state) {
    clearInterval(tick);
    const clock = el('strong', {});
    const input = el('textarea', { 'aria-label': 'Mock answer', 'data-focus-key': 'mock-answer',
      value: mock.answer, disabled: state.running, onInput: e => { mock.answer = e.target.value; } });
    function submit(finish) {
      if (mock.pending) return;
      const answer = mock.answer.trim();
      if (!answer && !(finish && mock.transcript)) {
        input.focus();
        input.required = true;
        input.reportValidity();
        return;
      }
      const transcript = mock.transcript + (answer ? `Interviewer: ${mock.question}\nCandidate: ${answer}\n` : '');
      mock.pending = { transcript, finish };
      input.disabled = true;
      send({ type: finish ? 'finishMock' : 'probe', id: mock.id, family: mock.family, transcript });
    }
    const next = button('Next question', () => submit(false));
    function update() {
      const left = Math.max(0, Math.ceil((mock.deadline - Date.now()) / 1000));
      clock.textContent = left ? formatTimer(left) : 'Time is up. Finish for feedback.';
      next.disabled = !left || state.running || Boolean(mock.pending);
      input.readOnly = !left;
      if (!left) clearInterval(tick);
    }
    tick = setInterval(update, 500);
    update();
    return el('section', { className: 'card stack' },
      el('div', { className: 'row-between' }, el('h2', {}, 'Blind mock'), clock),
      text(mock.question), muted('Use OS dictation or type. The clock includes interviewer response time.'),
      input, state.error ? el('div', { role: 'alert' }, state.error) : null,
      state.running ? button('Cancel request', () => send({ type: 'cancelFeedback' })) :
        el('div', { className: 'row' }, next, button('Finish and review', () => submit(true)),
          button('Discard mock', () => { if (!mock.pending) { clearInterval(tick); mock = null; render(); } })));
  }

  function dictation() {
    let start;
    const input = el('textarea', { 'aria-label': 'Dictated transcript', disabled: true });
    const stats = el('div', { role: 'status' });
    const action = button('Start delivery', () => {
      if (!start) {
        start = Date.now();
        input.value = '';
        input.disabled = false;
        input.focus();
        stats.textContent = '';
        action.textContent = 'Stop and analyze';
      } else {
        stats.textContent = delivery(input.value, Date.now() - start);
        input.disabled = true;
        start = null;
        action.textContent = 'Restart delivery';
      }
    });
    return details('Practice with OS dictation', muted('Start, dictate here, then stop. Local text only; not saved. Dictation may omit fillers.'),
      input, action, stats);
  }

  return { profile, dashboard, controls, session, receive, active: () => Boolean(mock) };
};
