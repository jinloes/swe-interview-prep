(() => {
  const DEFAULT_TRACK = 'microsoft-core-values';
  const DEFAULT_COMPETENCY = 'all';
  const DEFAULT_SORT = 'recent';

  let state = null;
  let query = '';
  let trackFilter = DEFAULT_TRACK;
  let competencyFilter = DEFAULT_COMPETENCY;
  let sortOrder = DEFAULT_SORT;
  let timerSeconds = 300;
  let timerRunning = false;
  let timerExpiredAnnounced = false;
  let timerId = null;
  let timerDisplayEl = null;
  let timerToggleBtn = null;
  let pendingDeleteId = null;
  let pendingFollowUp = null;
  let prevRunning = false;
  let runningStartReview = null;
  const followUpDrafts = new Map();

  const RECENCY_LABELS = { high: 'Recent', medium: 'Moderate', low: 'Older' };
  const RECENCY_RANK = { high: 0, medium: 1, low: 2 };

  function announce(message) {
    const statusEl = document.getElementById('status');
    if (statusEl) {
      statusEl.textContent = message;
    }
  }

  function send(event) {
    if (typeof window.behavioralSend === 'function') {
      window.behavioralSend(JSON.stringify(event));
    }
  }

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null) continue;
      if (k === 'className') node.className = v;
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'disabled' || k === 'selected') node[k] = Boolean(v);
      else if (k === 'value') node.value = v;
      else node.setAttribute(k, String(v));
    }
    for (const child of children) {
      if (child == null) continue;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }

  function rootFontSizePx(fontSize) {
    const base = Number.isFinite(fontSize) ? fontSize : 13;
    return Math.max(16, Math.round(base + 2));
  }

  function parseHexRgb(hex) {
    if (typeof hex !== 'string') return null;
    const raw = hex.trim().replace(/^#/, '');
    if (raw.length === 3) {
      const r = parseInt(raw[0] + raw[0], 16);
      const g = parseInt(raw[1] + raw[1], 16);
      const b = parseInt(raw[2] + raw[2], 16);
      return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : [r, g, b];
    }
    if (raw.length === 6) {
      const r = parseInt(raw.slice(0, 2), 16);
      const g = parseInt(raw.slice(2, 4), 16);
      const b = parseInt(raw.slice(4, 6), 16);
      return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : [r, g, b];
    }
    return null;
  }

  function relativeLuminance(rgb) {
    const [r, g, b] = rgb.map((channel) => {
      const c = channel / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function contrastRatio(lumA, lumB) {
    const light = Math.max(lumA, lumB);
    const dark = Math.min(lumA, lumB);
    return (light + 0.05) / (dark + 0.05);
  }

  function primaryForegroundFor(accent) {
    const rgb = parseHexRgb(accent);
    if (!rgb) return '#111827';
    const lum = relativeLuminance(rgb);
    if (contrastRatio(1, lum) >= 4.5) return '#ffffff';
    if (contrastRatio(relativeLuminance([17, 24, 39]), lum) >= 4.5) return '#111827';
    return '#000000';
  }

  function applyTheme(theme) {
    if (!theme) return;
    const html = document.documentElement;
    html.setAttribute('data-theme', theme.dark ? 'dark' : 'light');
    const root = html.style;
    root.setProperty('--bg', theme.background);
    root.setProperty('--fg', theme.foreground);
    root.setProperty('--muted', theme.secondary);
    root.setProperty('--border', theme.border);
    root.setProperty('--accent', theme.accent);
    root.setProperty('--primary-fg', primaryForegroundFor(theme.accent));
    root.setProperty('--font', theme.fontFamily);
    root.setProperty('--font-size', `${rootFontSizePx(theme.fontSize)}px`);
  }

  function formatTimer(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function updateTimerUi() {
    const expired = timerSeconds === 0;
    if (timerDisplayEl) {
      timerDisplayEl.textContent = `STAR Timer: ${formatTimer(timerSeconds)}`;
      timerDisplayEl.className = expired ? 'timer-expired' : 'muted';
    }
    if (timerToggleBtn) {
      timerToggleBtn.textContent = timerRunning ? 'Pause' : 'Start 5m';
    }
    if (expired && !timerExpiredAnnounced) {
      timerExpiredAnnounced = true;
      announce("Time's up");
    }
  }

  function toggleTimer() {
    if (timerRunning) {
      clearInterval(timerId);
      timerId = null;
      timerRunning = false;
    } else {
      if (timerSeconds === 0) {
        timerSeconds = 300;
        timerExpiredAnnounced = false;
        announce('');
      }
      timerRunning = true;
      timerId = setInterval(() => {
        if (timerSeconds > 0) {
          timerSeconds -= 1;
          if (timerSeconds === 0) {
            clearInterval(timerId);
            timerId = null;
            timerRunning = false;
          }
        } else {
          clearInterval(timerId);
          timerId = null;
          timerRunning = false;
        }
        updateTimerUi();
      }, 1000);
    }
    updateTimerUi();
  }

  function resetTimer() {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
    timerRunning = false;
    timerSeconds = 300;
    timerExpiredAnnounced = false;
    announce('');
    updateTimerUi();
  }

  function hasNonDefaultFilters() {
    return query.trim() !== ''
      || trackFilter !== DEFAULT_TRACK
      || competencyFilter !== DEFAULT_COMPETENCY
      || sortOrder !== DEFAULT_SORT;
  }

  function resetFilters() {
    query = '';
    trackFilter = DEFAULT_TRACK;
    competencyFilter = DEFAULT_COMPETENCY;
    sortOrder = DEFAULT_SORT;
    render('search');
  }

  function filteredQuestions(activeRecency, effectiveSort) {
    const qLower = query.trim().toLowerCase();
    let filtered = state.questions.filter((q) => {
      if (trackFilter !== 'all' && !q.tracks.includes(trackFilter)) return false;
      if (competencyFilter !== 'all' && q.competency !== competencyFilter) return false;
      if (qLower && !`${q.title} ${q.competency} ${q.summary}`.toLowerCase().includes(qLower)) return false;
      return true;
    });
    if (effectiveSort === 'recent' && activeRecency) {
      filtered = [...filtered].sort((a, b) => {
        const ra = RECENCY_RANK[activeRecency.levels[a.id]] ?? 3;
        const rb = RECENCY_RANK[activeRecency.levels[b.id]] ?? 3;
        return ra - rb;
      });
    }
    return filtered;
  }

  function populateQuestionList(listEl, activeRecency, effectiveSort) {
    listEl.textContent = '';
    const filtered = filteredQuestions(activeRecency, effectiveSort);
    if (filtered.length === 0) {
      listEl.appendChild(el('div', { className: 'row-between', style: 'padding:10px' },
        el('span', { className: 'muted' }, 'No questions match current filters.'),
        hasNonDefaultFilters() ? el('button', {
          'data-focus-key': 'reset-filters',
          onClick: resetFilters,
        }, 'Reset filters') : null
      ));
      return;
    }
    for (const q of filtered) {
      const levelKey = activeRecency ? activeRecency.levels[q.id] : null;
      const badges = el('div', { className: 'badges' },
        levelKey ? el('span', { className: `badge badge-${levelKey}` }, RECENCY_LABELS[levelKey]) : null,
        q.reviewed ? el('span', { className: 'badge badge-verdict' }, q.verdict || 'Reviewed') : null,
        el('span', { className: 'badge' }, q.competency)
      );
      listEl.appendChild(el('button', {
        className: `q-item${q.selected ? ' active' : ''}`,
        'data-focus-key': `q:${q.id}`,
        onClick: () => {
          pendingDeleteId = null;
          send({ type: 'selectQuestion', id: q.id });
        },
      },
        el('div', {},
          el('div', { className: 'q-title' }, q.title),
          el('div', { className: 'muted' }, q.summary)
        ),
        badges
      ));
    }
  }

  function captureFocusState(root) {
    const active = document.activeElement;
    const listEl = root.querySelector('.q-list');
    const listScrollTop = listEl ? listEl.scrollTop : 0;
    const docScrollTop = document.documentElement ? document.documentElement.scrollTop : 0;
    let focusKey = null;
    let selectionStart = null;
    let selectionEnd = null;
    if (active && root.contains(active) && typeof active.getAttribute === 'function') {
      focusKey = active.getAttribute('data-focus-key');
      if (focusKey && ('selectionStart' in active)) {
        try {
          selectionStart = active.selectionStart;
          selectionEnd = active.selectionEnd;
        } catch (_) {
          selectionStart = null;
          selectionEnd = null;
        }
      }
    }
    return { focusKey, selectionStart, selectionEnd, listScrollTop, docScrollTop };
  }

  function restoreFocusState(root, snapshot, focusOverrideKey) {
    const listEl = root.querySelector('.q-list');
    if (listEl) {
      listEl.scrollTop = snapshot.listScrollTop;
    }
    if (document.documentElement) {
      document.documentElement.scrollTop = snapshot.docScrollTop;
    }
    const targetKey = focusOverrideKey || snapshot.focusKey;
    if (!targetKey) return;
    const candidates = root.querySelectorAll('[data-focus-key]');
    let target = null;
    for (const node of candidates) {
      if (node.getAttribute('data-focus-key') === targetKey) {
        target = node;
        break;
      }
    }
    if (!target || target.disabled) return;
    try {
      target.focus({ preventScroll: true });
    } catch (_) {
      target.focus();
    }
    if (!focusOverrideKey && snapshot.selectionStart !== null && typeof target.setSelectionRange === 'function') {
      try {
        target.setSelectionRange(snapshot.selectionStart, snapshot.selectionEnd ?? snapshot.selectionStart);
      } catch (_) {
        // Ignore elements that do not support selection ranges.
      }
    }
  }

  const coach = window.createCoach(el, send, render, announce, formatTimer);

  function render(focusOverrideKey = null) {
    const root = document.getElementById('app');
    if (!root || !state) return;
    const focusSnapshot = captureFocusState(root);
    applyTheme(state.theme);
    root.textContent = '';
    timerDisplayEl = null;
    timerToggleBtn = null;
    if (coach.active()) {
      root.appendChild(coach.session(state));
      restoreFocusState(root, focusSnapshot, focusOverrideKey);
      return;
    }

    const activeTrack = state.tracks.find((t) => t.id === trackFilter) || null;
    const activeRecency = activeTrack ? activeTrack.recency : null;
    const effectiveSort = activeRecency ? sortOrder : 'default';

    const competencies = Array.from(new Set(state.questions.map((q) => q.competency))).sort();

    const reviewedCount = state.questions.filter((q) => q.reviewed).length;
    const passingCount = state.questions.filter((q) => q.verdict === 'Strong hire' || q.verdict === 'Hire').length;

    const levelSelect = el('select', {
      'aria-label': 'Target level',
      'data-focus-key': 'level',
      style: 'width:auto',
      onChange: (e) => send({ type: 'selectLevel', level: e.target.value }),
    }, ...state.levels.map((lvl) => el('option', { value: lvl, selected: lvl === state.targetLevel }, lvl)));

    const header = el('div', { className: 'row-between' },
      el('div', { className: 'muted' }, `Reviewed ${reviewedCount}/${state.questions.length} · Hire+: ${passingCount}`),
      el('div', { className: 'row' },
        coach.profile(state), levelSelect,
        el('button', { 'data-focus-key': 'settings', onClick: () => send({ type: 'openSettings' }) }, 'Settings')
      )
    );

    const list = el('div', { className: 'q-list' });
    populateQuestionList(list, activeRecency, effectiveSort);

    const searchInput = el('input', {
      'aria-label': 'Search questions',
      'data-focus-key': 'search',
      placeholder: 'Search behavioral prompts or competencies...',
      value: query,
      onInput: (e) => {
        query = e.target.value;
        populateQuestionList(list, activeRecency, effectiveSort);
      },
    });

    const trackSelect = el('select', {
      'aria-label': 'Track filter',
      'data-focus-key': 'track',
      onChange: (e) => { trackFilter = e.target.value; render(); },
    },
      el('option', { value: 'all', selected: trackFilter === 'all' }, 'All tracks'),
      ...state.tracks.map((t) => el('option', { value: t.id, selected: t.id === trackFilter }, t.title))
    );

    const compSelect = el('select', {
      'aria-label': 'Competency filter',
      'data-focus-key': 'competency',
      onChange: (e) => { competencyFilter = e.target.value; render(); },
    },
      el('option', { value: 'all', selected: competencyFilter === 'all' }, 'All competencies'),
      ...competencies.map((c) => el('option', { value: c, selected: c === competencyFilter }, c))
    );

    const sortDisabled = !activeRecency;
    const sortReasonId = 'sort-disabled-reason';
    const sortSelect = el('select', {
      'aria-label': 'Sort order',
      'aria-describedby': sortDisabled ? sortReasonId : null,
      'data-focus-key': 'sort',
      disabled: sortDisabled,
      onChange: (e) => { sortOrder = e.target.value; render(); },
    },
      el('option', { value: 'default', selected: effectiveSort === 'default' }, 'Default order'),
      el('option', { value: 'recent', selected: effectiveSort === 'recent' }, 'Most recent')
    );

    const children = [
      header,
      coach.dashboard(state),
      searchInput,
      el('div', { className: 'grid-2' }, trackSelect, compSelect),
      el('div', { className: 'row-between' },
        el('div', { className: 'muted' }, activeTrack ? activeTrack.summary : 'All behavioral questions'),
        el('div', { style: 'min-width:130px' }, sortSelect)
      ),
      sortDisabled ? el('div', { id: sortReasonId, className: 'muted' }, 'Select a company track to sort by recency') : null,
      activeRecency ? el('div', { className: 'muted' }, `${activeRecency.note} (Updated ${activeRecency.updatedAt})`) : null,
      state.error ? el('div', { className: 'card error', role: 'alert' }, state.error) : null,
      list,
    ];

    if (state.selected) {
      const sel = state.selected;
      const attemptSelect = sel.attempts.length > 0
        ? el('select', {
            'aria-label': 'Story draft',
            'data-focus-key': 'attempt',
            style: 'width:auto;min-width:180px',
            onChange: (e) => {
              pendingDeleteId = null;
              send({ type: 'selectAttempt', id: e.target.value });
            },
          }, ...sel.attempts.map((a) => el('option', { value: a.id, selected: a.id === sel.selectedAttempt }, a.label)))
        : null;

      timerDisplayEl = el('span', { className: timerSeconds === 0 ? 'timer-expired' : 'muted' }, `STAR Timer: ${formatTimer(timerSeconds)}`);
      timerToggleBtn = el('button', { 'data-focus-key': 'timer-toggle', onClick: toggleTimer }, timerRunning ? 'Pause' : 'Start 5m');

      const confirmingDelete = Boolean(sel.selectedAttempt && pendingDeleteId === sel.selectedAttempt);

      const selectedCard = el('div', { className: 'card stack' },
        el('div', { className: 'row-between' },
          el('h2', {}, sel.title),
          el('span', { className: 'badge' }, `${sel.competency} · ${sel.level}`)
        ),
        el('div', {}, sel.prompt),
        coach.controls(state, resetTimer),
        el('div', { className: 'row-between' },
          el('div', { className: 'row' },
            timerDisplayEl,
            timerToggleBtn,
            el('button', { 'data-focus-key': 'timer-reset', onClick: resetTimer }, 'Reset Timer')
          ),
          el('button', {
            className: 'primary',
            'data-focus-key': 'new-attempt',
            onClick: () => {
              pendingDeleteId = null;
              send({ type: 'newAttempt', id: sel.id });
            },
          }, '+ New Story Draft')
        ),
        sel.attempts.length > 0 ? el('div', { className: 'row' },
          attemptSelect,
          el('button', { 'data-focus-key': 'open-story', onClick: () => send({ type: 'openAttempt', id: sel.selectedAttempt }) }, 'Open story.md'),
          el('button', {
            'data-focus-key': 'reveal-hint',
            disabled: sel.hints.length >= sel.hintCount,
            onClick: () => send({ type: 'revealHint', id: sel.selectedAttempt }),
          }, `Hint (${sel.hints.length}/${sel.hintCount})`),
          el('button', {
            className: 'primary',
            'data-focus-key': 'request-feedback',
            disabled: state.running,
            onClick: () => send({ type: 'requestFeedback', id: sel.selectedAttempt }),
          }, state.running ? 'Reviewing...' : 'Ask Copilot Interviewer'),
          state.running ? el('button', { 'data-focus-key': 'cancel-feedback', onClick: () => send({ type: 'cancelFeedback' }) }, 'Cancel') : null,
          !confirmingDelete ? el('button', {
            'data-focus-key': 'delete-attempt',
            onClick: () => {
              pendingDeleteId = sel.selectedAttempt;
              render('keep-story');
            },
          }, 'Delete') : null
        ) : el('div', { className: 'muted' }, 'Click "+ New Story Draft" to open a STAR+R template in the editor.'),
        confirmingDelete ? el('div', { className: 'row' },
          el('span', {}, 'Delete this story draft and its feedback?'),
          el('button', {
            className: 'danger',
            'data-focus-key': 'confirm-delete',
            onClick: (e) => {
              const targetId = sel.selectedAttempt;
              if (!targetId || pendingDeleteId !== targetId) {
                return;
              }
              pendingDeleteId = null;
              if (e && e.currentTarget) {
                e.currentTarget.disabled = true;
              }
              render();
              send({ type: 'deleteAttempt', id: targetId });
            },
          }, 'Delete Story'),
          el('button', {
            'data-focus-key': 'keep-story',
            onClick: () => {
              pendingDeleteId = null;
              render('delete-attempt');
            },
          }, 'Keep Story')
        ) : null,
        sel.hints.length > 0 ? el('div', {},
          el('h3', {}, 'Coaching Hints'),
          el('ul', {}, ...sel.hints.map((h) => el('li', {}, h)))
        ) : null,
        el('div', {},
          el('h3', {}, 'Likely Interviewer Follow-Ups'),
          el('ul', {}, ...sel.followUps.map((f) => el('li', {}, f)))
        )
      );
      children.push(selectedCard);

      if (state.reviews.length > 0) {
        const latest = state.reviews[0];
        const draftKey = [sel.selectedAttempt, state.targetLevel, state.profile].join(':');
        const followUpInput = el('textarea', {
          'aria-label': 'Follow-up answer',
          'data-focus-key': 'follow-up-input',
          placeholder: 'Draft your spoken response to the interviewer follow-up questions...',
          value: followUpDrafts.get(draftKey) || '',
          onInput: (e) => { followUpDrafts.set(draftKey, e.target.value); },
        });
        const fbCard = el('div', { className: 'card stack' },
          el('div', { className: 'row-between' },
            el('h3', {}, `Latest Feedback (${latest.level} · ${latest.round})`),
            el('span', { className: 'badge badge-verdict' }, latest.verdict || 'Unparsed')
          ),
          latest.stale ? el('div', { className: 'muted' }, 'Story edited since this review — re-run to refresh.') : null,
          el('div', {}, latest.parsed ? latest.summary : latest.raw),
          latest.dimensions.length > 0 ? el('div', { className: 'stack' },
            ...latest.dimensions.map((d) => el('div', { className: 'card stack' },
              el('div', { className: 'row-between' },
                el('strong', {}, d.name),
                el('span', { className: 'badge' }, `${d.score}/4`)
              ),
              d.evidence ? el('div', {}, `Evidence: “${d.evidence}”`) : null,
              d.nextStep ? el('div', {}, `Next step: ${d.nextStep}`) : null,
              d.strengths.length ? el('div', { className: 'muted' }, `Strengths: ${d.strengths.join('; ')}`) : null,
              d.gaps.length ? el('div', { className: 'muted' }, `Gaps: ${d.gaps.join('; ')}`) : null
            ))
          ) : null,
          latest.missedSignals.length > 0 ? el('div', {},
            el('h3', {}, 'Missed Signals'),
            el('ul', {}, ...latest.missedSignals.map((m) => el('li', {}, m)))
          ) : null,
          !latest.stale && latest.followUpQuestions.length > 0 ? el('div', { className: 'stack' },
            el('h3', {}, 'Interviewer Follow-Up Probes'),
            el('ul', {}, ...latest.followUpQuestions.map((q) => el('li', {}, q))),
            followUpInput,
            el('button', {
              className: 'primary',
              'data-focus-key': 'submit-follow-up',
              disabled: state.running,
              onClick: () => {
                const answers = followUpDrafts.get(draftKey) || '';
                if (!answers.trim()) return announce('Enter a follow-up answer first.');
                pendingFollowUp = {
                  attemptId: sel.selectedAttempt, draftKey,
                  answers,
                  prevCreatedAt: latest.createdAt || null,
                  seenRunning: false,
                };
                send({ type: 'submitFollowUp', id: sel.selectedAttempt, answers });
              },
            }, 'Submit Follow-Up Response')
          ) : null
        );
        children.push(fbCard);
      }
    }

    root.appendChild(el('div', { className: 'stack' }, ...children));
    restoreFocusState(root, focusSnapshot, focusOverrideKey);
  }

  window.behavioralRender = (nextState) => {
    coach.receive(nextState);
    const nextSelectedAttempt = nextState && nextState.selected ? nextState.selected.selectedAttempt : null;
    if (pendingDeleteId && pendingDeleteId !== nextSelectedAttempt) {
      pendingDeleteId = null;
    }

    if (pendingFollowUp && nextState) {
      if (nextState.running) {
        pendingFollowUp.seenRunning = true;
      } else if (nextSelectedAttempt === pendingFollowUp.attemptId) {
        const latest = Array.isArray(nextState.reviews) && nextState.reviews.length > 0 ? nextState.reviews[0] : null;
        const confirmedSaved = Boolean(
          latest
          && latest.createdAt !== pendingFollowUp.prevCreatedAt
          && latest.round === 'follow-up'
          && latest.followUpAnswers === pendingFollowUp.answers
        );
        if (confirmedSaved) {
          const currentDraft = followUpDrafts.get(pendingFollowUp.draftKey) || '';
          if (currentDraft === pendingFollowUp.answers) {
            followUpDrafts.delete(pendingFollowUp.draftKey);
          }
          pendingFollowUp = null;
        } else if (pendingFollowUp.seenRunning || Boolean(nextState.error)) {
          pendingFollowUp = null;
        }
      }
    }

    const nextReviews = Array.isArray(nextState && nextState.reviews) ? nextState.reviews : [];
    const nextLatestCreatedAt = nextReviews.length > 0 ? (nextReviews[0].createdAt || '') : '';
    const nextRunning = Boolean(nextState && nextState.running);
    if (!prevRunning && nextRunning) {
      runningStartReview = {
        attemptId: nextSelectedAttempt,
        count: nextReviews.length,
        latestCreatedAt: nextLatestCreatedAt,
      };
      announce('Review started');
    } else if (prevRunning && !nextRunning) {
      const hasNewReview = Boolean(
        runningStartReview
        && nextSelectedAttempt === runningStartReview.attemptId
        && nextReviews.length > 0
        && (nextReviews.length > runningStartReview.count
          || nextLatestCreatedAt !== runningStartReview.latestCreatedAt)
      );
      runningStartReview = null;
      announce(hasNewReview ? 'Review ready' : '');
    }
    prevRunning = nextRunning;

    state = nextState;
    render();
  };
})();
