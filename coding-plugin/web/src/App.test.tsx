import { act, render as renderDom, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { attachSend, render as pushState, resetBridgeForTest, send, snapshot } from './bridge';
import { renderSample } from './sample';
import type { Coach, PageState, Theme } from './types';

const THEME: Theme = {
  dark: true,
  background: '#2b2d30',
  foreground: '#dfe1e5',
  secondary: '#8c8f94',
  border: '#393b40',
  accent: '#548af7',
  fontFamily: 'Inter, sans-serif',
  codeFontFamily: 'JetBrains Mono, monospace',
  fontSize: 13,
};

function problemState(
  id: string,
  passed = true,
  hasAttempt = true,
  canRunExamples = true,
): PageState {
  return {
    theme: THEME,
    page: {
      kind: 'problem',
      problem: {
        id,
        title: id === 'pair-sum' ? 'Pair Sum' : 'Binary Search',
        topics: ['Arrays', 'Hash Maps'],
        difficulty: 'Easy',
        passed,
        statement: 'Find **two** indices.',
        examples: [
          {
            input: 'nums = [2, 7], target = 9',
            output: '[0, 1]',
            explanation: 'Indices `0` and `1` hold `2` and `7`, which add up to `9`.',
          },
        ],
        inputSyntax: 'Input: <nums> | <target>, for example: [2,7] | 9',
        sampleInput: '[2, 7] 9',
        intendedTime: 'O(n)',
        intendedSpace: 'O(n)',
        hasAttempt,
        canRunExamples,
        diagram: id === 'pair-sum'
          ? { dataUri: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', alt: 'Pair Sum diagram' }
          : null,
        similar: id === 'pair-sum'
          ? [{ id: 'sorted-pair-sum', title: 'Sorted Pair Sum', difficulty: 'Medium', passed: false }]
          : [],
        guides: [{ id: 'hash-maps', title: 'Hash Maps and Sets' }],
        tracks: [{ id: 'blind-75', title: 'Blind 75' }],
      },
    },
  };
}

function mockCoachPane({ roomy }: { roomy: boolean }) {
  const original = window.matchMedia;
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
    ...original(query),
    matches: roomy && query.includes('min-height'),
  }));
}

describe('bridge', () => {
  beforeEach(() => {
    resetBridgeForTest();
  });

  it('queues outgoing events before Java attaches practiceSend and flushes them in order', () => {
    const received: string[] = [];
    send({ type: 'selectGuide', id: 'hash-maps' });
    send({ type: 'selectExercise', id: 'pair-sum' });
    expect(received).toEqual([]);

    attachSend((message) => received.push(message));
    expect(received).toEqual([
      JSON.stringify({ type: 'selectGuide', id: 'hash-maps' }),
      JSON.stringify({ type: 'selectExercise', id: 'pair-sum' }),
    ]);

    send({ type: 'selectTrack', id: 'blind-75' });
    expect(received).toHaveLength(3);
  });
});

describe('App', () => {
  beforeEach(() => {
    resetBridgeForTest();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders problem metadata, resets accordion state across exercises, and forwards badge clicks', async () => {
    const user = userEvent.setup();
    const sent: unknown[] = [];
    attachSend((message) => sent.push(JSON.parse(message)));

    renderDom(<App />);
    expect(document.body.textContent).toBe('');

    act(() => {
      pushState(problemState('pair-sum'));
    });

    expect(screen.getByRole('heading', { name: 'Pair Sum' })).toBeInTheDocument();
    expect(screen.getByText('Arrays')).toBeInTheDocument();
    expect(screen.getByText('Hash Maps')).toBeInTheDocument();
    expect(screen.getByLabelText('Passed')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Pair Sum diagram' })).toBeInTheDocument();
    expect(screen.getByText('Explanation')).toBeInTheDocument();
    expect(screen.getByText(/which add up to/)).toBeInTheDocument();
    expect(screen.getByText('Similar problems')).toBeInTheDocument();
    expect(screen.getByText('Sorted Pair Sum')).toBeInTheDocument();
    expect(screen.getByText('Target: O(n) time, O(n) space')).toBeInTheDocument();
    expect(document.documentElement.style.fontSize).toBe('16px');

    act(() => {
      const base = problemState('pair-sum');
      if (base.page.kind === 'problem' && base.page.problem) {
        base.page.problem.acceptedTime = 'O(n^2)';
        base.page.problem.acceptedSpace = 'O(n)';
      }
      pushState(base);
    });
    expect(
      screen.getByText('Interview-accepted: O(n^2) time, O(n) space · Optimal: O(n) time, O(n) space'),
    ).toBeInTheDocument();

    act(() => {
      pushState({ ...problemState('pair-sum'), theme: { ...THEME, fontSize: 18 } });
    });
    expect(document.documentElement.style.fontSize).toBe('20px');

    const accordionButton = screen.getByRole('button', { name: 'Custom input format' });
    expect(accordionButton).toHaveAttribute('aria-expanded', 'false');
    await user.click(accordionButton);
    expect(accordionButton).toHaveAttribute('aria-expanded', 'true');

    act(() => {
      pushState(problemState('binary-search', false));
    });
    expect(screen.getByRole('heading', { name: 'Binary Search' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Passed')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Custom input format' })).toHaveAttribute('aria-expanded', 'false');

    await user.click(screen.getByRole('button', { name: 'Hash Maps and Sets' }));
    await user.click(screen.getByRole('button', { name: 'Blind 75' }));
    expect(sent).toEqual([
      { type: 'selectGuide', id: 'hash-maps' },
      { type: 'selectTrack', id: 'blind-75' },
    ]);

    act(() => {
      pushState({ theme: THEME, page: { kind: 'problem', problem: null } });
    });
    expect(screen.getByText('No exercises match these filters.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(sent).toContainEqual({ type: 'clearFilters' });
  });

  it('renders easier warm-up problems with topic filters and forwards exercise clicks', async () => {
    const user = userEvent.setup();
    const sent: unknown[] = [];
    attachSend((message) => sent.push(JSON.parse(message)));

    renderDom(<App />);
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'problem',
          problem: {
            id: 'sliding-window-maximum',
            title: 'Sliding Window Maximum',
            topics: ['Arrays', 'Sliding Window', 'Queues'],
            difficulty: 'Hard',
            passed: false,
            statement: 'Track window maximums.',
            examples: [{ input: '[1, 3, -1], 2', output: '[3, 3]' }],
            inputSyntax: 'Input: <nums> <k>, for example: [1,3,-1] 2',
            sampleInput: '[1,3,-1] 2',
            intendedTime: 'O(n)',
            intendedSpace: 'O(n)',
            hasAttempt: false,
            canRunExamples: false,
            easier: [
              { id: 'max-average-subarray', title: 'Maximum Average Subarray', difficulty: 'Easy', passed: true, topics: ['Sliding Window', 'Arrays'] },
              { id: 'max-tracking-queue', title: 'Max-Tracking Queue', difficulty: 'Medium', passed: false, topics: ['Data Structures', 'Queues'] },
            ],
            easierByTopic: {
              'Sliding Window': [
                { id: 'max-average-subarray', title: 'Maximum Average Subarray', difficulty: 'Easy', passed: true, topics: ['Sliding Window', 'Arrays'] },
              ],
              Queues: [
                { id: 'max-tracking-queue', title: 'Max-Tracking Queue', difficulty: 'Medium', passed: false, topics: ['Data Structures', 'Queues'] },
              ],
            },
            similar: [],
            guides: [],
            tracks: [],
          },
        },
      });
    });

    expect(screen.getByText('Easier warm-up problems')).toBeInTheDocument();
    expect(screen.getByText('Maximum Average Subarray')).toBeInTheDocument();
    expect(screen.getByText('Max-Tracking Queue')).toBeInTheDocument();

    const queuesChip = screen.getByRole('button', { name: 'Queues' });
    await user.click(queuesChip);
    expect(queuesChip).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('Maximum Average Subarray')).not.toBeInTheDocument();
    expect(screen.getByText('Max-Tracking Queue')).toBeInTheDocument();

    await user.click(screen.getByText('Max-Tracking Queue'));
    expect(sent).toContainEqual({ type: 'selectExercise', id: 'max-tracking-queue' });

    // Switching to an Easy exercise hides the easier section and resets chip state
    act(() => {
      pushState(problemState('pair-sum'));
    });
    expect(screen.queryByText('Easier warm-up problems')).not.toBeInTheDocument();
  });

  it('wires problem action buttons and sample input controls', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    const sent: unknown[] = [];
    attachSend((message) => sent.push(JSON.parse(message)));

    renderDom(<App />);
    act(() => {
      pushState(problemState('pair-sum', false, false, false));
    });

    expect(screen.getByRole('button', { name: 'Start Attempt' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Run Examples' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Start Attempt' }));
    expect(sent).toEqual([{ type: 'startOrOpen' }]);

    act(() => {
      pushState(problemState('pair-sum', false, true, false));
    });
    expect(screen.getByRole('button', { name: 'Open Solution.java' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Run Examples' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Custom input format' }));
    expect(screen.getByRole('button', { name: 'Run sample' })).toBeDisabled();

    act(() => {
      pushState(problemState('pair-sum', false, true, true));
    });
    expect(screen.getByRole('button', { name: 'Open Solution.java' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Run Examples' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Run Examples' }));

    expect(screen.getByText('[2, 7] 9')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Copy sample input' }));
    expect(writeText).toHaveBeenCalledWith('[2, 7] 9');
    expect(await screen.findByText('Copied')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Run sample' }));
    expect(sent).toEqual([
      { type: 'startOrOpen' },
      { type: 'runExamples' },
      { type: 'runSample' },
    ]);
  });

  it('falls back to execCommand when clipboard.writeText rejects and hides Copied when copy fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    const execCommand = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      writable: true,
      value: execCommand,
    });

    renderDom(<App />);
    act(() => {
      pushState(problemState('pair-sum'));
    });
    await user.click(screen.getByRole('button', { name: 'Custom input format' }));
    await user.click(screen.getByRole('button', { name: 'Copy sample input' }));
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(await screen.findByText('Copied')).toBeInTheDocument();

    execCommand.mockImplementation(() => {
      throw new Error('unsupported');
    });
    act(() => {
      pushState(problemState('binary-search'));
    });
    await user.click(screen.getByRole('button', { name: 'Custom input format' }));
    await user.click(screen.getByRole('button', { name: 'Copy sample input' }));
    await Promise.resolve();
    expect(screen.queryByText('Copied')).not.toBeInTheDocument();
  });

  it('renders study guides, practice tracks, and chooser states', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    attachSend(onSend);

    renderDom(<App />);
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'guide',
          guide: {
            id: 'blind-75',
            title: 'Blind 75',
            kind: 'track',
            summary: 'Original practice problems.',
            lesson: 'About this list',
            recencyUpdatedAt: '2026-12-02',
            recencyNote: 'Approximate public signal.',
            levels: [
              {
                level: 'Easy',
                exercises: [
                  { id: 'pair-sum', title: 'Pair Sum', topics: ['Arrays', 'Hash Maps'], passed: true, selected: true, recency: 'high' },
                  { id: 'move-zeroes', title: 'Move Zeroes', topics: ['Arrays', 'Two Pointers'], passed: false, selected: false, recency: 'medium' },
                ],
              },
              { level: 'Medium', exercises: [] },
              {
                level: 'Hard',
                exercises: [{ id: 'trapped-rainwater', title: 'Trapped Rainwater', topics: ['Arrays', 'Two Pointers'], passed: false, selected: false, recency: 'low' }],
              },
            ],
          },
        },
      });
    });

    expect(screen.getByText('Practice track')).toBeInTheDocument();
    expect(screen.getByText('Recency signal · updated 2026-12-02')).toBeInTheDocument();
    expect(screen.getByText('Approximate public signal.')).toBeInTheDocument();
    expect(screen.getAllByLabelText('Recency: Recent')).toHaveLength(2);
    expect(screen.getAllByLabelText('Recency: Moderate')).toHaveLength(2);
    expect(screen.getAllByLabelText('Recency: Older')).toHaveLength(2);
    expect(screen.getByText('1/3 passed')).toBeInTheDocument();
    expect(screen.getByText('1/2 passed')).toBeInTheDocument();
    expect(screen.getByText('0/1 passed')).toBeInTheDocument();
    expect(screen.getByText('No Medium problems in this track yet.')).toBeInTheDocument();

    await user.click(screen.getByText('Move Zeroes'));
    expect(onSend).toHaveBeenCalledWith(JSON.stringify({ type: 'selectExercise', id: 'move-zeroes' }));

    expect(screen.getByText('Sort problems')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Most recent' }));
    expect(screen.getByRole('heading', { name: 'Recent' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Moderate' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Older' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Medium' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Easy')).toHaveLength(2);
    expect(screen.getByText('Hard')).toBeInTheDocument();
    await user.click(screen.getByText('Trapped Rainwater'));
    expect(onSend).toHaveBeenCalledWith(JSON.stringify({ type: 'selectExercise', id: 'trapped-rainwater' }));

    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'guide',
          guide: {
            id: 'graphs',
            title: 'Graphs',
            kind: 'guide',
            summary: 'Graph traversals.',
            lesson: 'How it works',
            levels: [
              { level: 'Easy', exercises: [] },
              { level: 'Medium', exercises: [{ id: 'course-schedule', title: 'Course Schedule', topics: ['Graphs'], passed: false, selected: false }] },
              { level: 'Hard', exercises: [] },
            ],
          },
        },
      });
    });
    expect(screen.queryByText('Sort problems')).not.toBeInTheDocument();
    expect(screen.getByText('No Easy problems in this guide yet.')).toBeInTheDocument();

    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'chooser',
          selected: { title: 'Roman to Integer', guides: [], tracks: [] },
        },
      });
    });
    expect(screen.getByText('Not part of any guide yet.')).toBeInTheDocument();
  });

  it('renders locked and unlocked AI Coach states and dispatches coach events', async () => {
    mockCoachPane({ roomy: true });
    const user = userEvent.setup();
    const sent: unknown[] = [];
    attachSend((message) => sent.push(JSON.parse(message)));

    renderDom(<App />);
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'coach',
          coach: {
            exerciseId: 'coin-change',
            exerciseTitle: 'Coin Change',
            attemptId: 'att-1',
            unlocked: false,
            lockReason: 'Run Check on this attempt at least once to unlock the AI Coach.',
            running: false,
            checkSummary: 'Not checked yet',
            stale: false,
            error: '',
            modelLabel: 'CLI default',
            turns: [
              { role: 'user', markdown: 'Saved prior turn', createdAt: '2026-01-01T00:00:00Z' },
            ],
          },
        },
      });
    });

    expect(screen.getByRole('heading', { name: 'AI Coach — Coin Change' })).toBeInTheDocument();
    expect(screen.getByText('AI Coach is locked')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Diagnose my attempt' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Translate my approach' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Compare with optimal' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Clear chat' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Ask' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Settings' }));
    expect(sent).toEqual([{ type: 'coachSettings' }]);

    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'coach',
          coach: {
            exerciseId: 'coin-change',
            exerciseTitle: 'Coin Change',
            attemptId: 'att-1',
            unlocked: true,
            lockReason: '',
            running: false,
            checkSummary: 'Failed: wrong answer (3/5 tests)',
            stale: true,
            error: '',
            modelLabel: 'gpt-5',
            turns: [
              { role: 'user', markdown: 'Translate my approach', createdAt: '2026-01-01T00:00:00Z' },
              {
                role: 'assistant',
                markdown: [
                  '### State',
                  'Define **optimal** `dp[a]`.',
                  '',
                  '| Approach | Time |',
                  '| --- | --- |',
                  '| Bottom-up | O(n) |',
                  '',
                  '---',
                  '',
                  '```java',
                  'int[] dp = new int[amount + 1];',
                  '```',
                ].join('\n'),
                createdAt: '2026-01-01T00:00:05Z',
              },
            ],
          },
        },
      });
    });

    expect(screen.getByText('Model: gpt-5')).toBeInTheDocument();
    expect(screen.getByText('Edited since last check')).toBeInTheDocument();
    expect(screen.getByText(/interview-accepted and bonus optimal approaches/i)).toBeInTheDocument();
    expect(screen.getByText('int[] dp = new int[amount + 1];')).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText('Bottom-up')).toBeInTheDocument();
    expect(screen.getByText('optimal').tagName).toBe('STRONG');

    await user.click(screen.getByRole('button', { name: 'Guide me' }));
    await user.click(screen.getByRole('button', { name: 'Diagnose my attempt' }));
    await user.click(screen.getByRole('button', { name: 'Trace an example' }));
    await user.click(screen.getByRole('button', { name: 'Translate my approach' }));
    await user.click(screen.getByRole('button', { name: 'Compare with optimal' }));

    // Clear chat requires inline confirmation before sending coachClear.
    await user.click(screen.getByRole('button', { name: 'Clear chat' }));
    expect(screen.getByText('Clear this conversation?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep' })).toHaveFocus();
    expect(sent).not.toContainEqual({ type: 'coachClear' });
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    expect(screen.queryByText('Clear this conversation?')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear chat' }));
    await user.click(screen.getByRole('button', { name: 'Clear Chat' }));

    const textarea = screen.getByLabelText('Follow-up question');
    expect(textarea).toHaveAccessibleDescription(/Ctrl\+Enter/);
    await user.type(textarea, '  How do I pick the loop order?  ');
    await user.click(screen.getByRole('button', { name: 'Ask' }));

    expect(sent).toEqual([
      { type: 'coachSettings' },
      { type: 'coachGuide' },
      { type: 'coachDiagnose' },
      { type: 'coachTrace' },
      { type: 'coachTranslate' },
      { type: 'coachCompare' },
      { type: 'coachClear' },
      { type: 'coachFollowUp', text: 'How do I pick the loop order?' },
    ]);

    // Pre-submission coaching: Guide me, Trace, and Ask are enabled; Diagnose/Translate/Compare are disabled.
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'coach',
          coach: {
            exerciseId: 'coin-change',
            exerciseTitle: 'Coin Change',
            attemptId: 'att-pre',
            unlocked: true,
            hasChecked: false,
            lockReason: '',
            running: false,
            checkSummary: 'Not checked yet',
            stale: false,
            error: '',
            modelLabel: 'gpt-5',
            turns: [],
          },
        },
      });
    });
    expect(screen.getByText('Pre-submission coaching')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guide me' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Trace an example' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Diagnose my attempt' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Translate my approach' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Compare with optimal' })).toBeDisabled();

    // Unsent draft resets when switching between two attempts of the same exercise.
    const preTextarea = screen.getByLabelText('Follow-up question');
    await user.type(preTextarea, 'Unsent attempt-1 draft');
    expect(preTextarea).toHaveValue('Unsent attempt-1 draft');
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'coach',
          coach: {
            exerciseId: 'coin-change',
            exerciseTitle: 'Coin Change',
            attemptId: 'att-2',
            unlocked: true,
            lockReason: '',
            running: false,
            checkSummary: 'Passed (5/5 tests)',
            stale: false,
            error: '',
            modelLabel: 'gpt-5',
            turns: [],
          },
        },
      });
    });
    expect(screen.getByLabelText('Follow-up question')).toHaveValue('');

    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'coach',
          coach: {
            exerciseId: 'coin-change',
            exerciseTitle: 'Coin Change',
            attemptId: 'att-2',
            unlocked: true,
            lockReason: '',
            running: true,
            checkSummary: 'Passed (5/5 tests)',
            stale: false,
            error: 'Previous timeout',
            modelLabel: 'gpt-5',
            turns: [],
          },
        },
      });
    });

    expect(screen.getByText('AI Coach is analyzing your attempt...')).toBeInTheDocument();
    expect(screen.getByText('Previous timeout')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(sent).toContainEqual({ type: 'coachCancel' });
  });

  it('keeps a small Coach pane readable by moving actions beside the question box', async () => {
    mockCoachPane({ roomy: false });
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    const originalScrollIntoView = Element.prototype.scrollIntoView;
    const scrolled: { text: string | null; block?: string }[] = [];
    Element.prototype.scrollIntoView = function (this: Element, options) {
      scrolled.push({
        text: this.textContent,
        block: typeof options === 'object' ? options.block : undefined,
      });
    };
    const user = userEvent.setup();
    const sent: unknown[] = [];
    attachSend((message) => sent.push(JSON.parse(message)));
    const reply = { role: 'assistant', markdown: 'Track the subtree size.', createdAt: '2026-01-01T00:00:05Z' };
    const show = (coach: Partial<Coach>) =>
      act(() =>
        pushState({
          theme: THEME,
          page: {
            kind: 'coach',
            coach: {
              exerciseId: 'pair-sum',
              exerciseTitle: 'Pair Sum',
              attemptId: 'att-1',
              unlocked: true,
              hasChecked: false,
              lockReason: '',
              running: false,
              checkSummary: 'Not checked yet',
              stale: false,
              error: '',
              modelLabel: 'gpt-5',
              turns: [],
              ...coach,
            },
          },
        }),
      );

    try {
      renderDom(<App />);
      show({});
      expect(scrolled).toEqual([]);
      expect(screen.queryByRole('button', { name: 'Actions' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Guide me' }));
      expect(sent).toEqual([{ type: 'coachGuide' }]);

      // The clicked button is gone, so keyboard focus moves to the menu that replaced it.
      show({ running: true });
      expect(screen.queryByRole('button', { name: 'Guide me' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Actions' })).toHaveFocus();
      expect(screen.queryByRole('button', { name: 'Ask' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(sent).toContainEqual({ type: 'coachCancel' });

      // A finished reply is shown from its first line, not its last.
      show({ turns: [reply] });
      expect(scrolled.at(-1)).toEqual({ text: expect.stringContaining('Track the subtree size.'), block: 'start' });
      expect(screen.queryByText('Pre-submission coaching')).not.toBeInTheDocument();
      // Mantine hides a menu whose trigger has no size, which is every element in jsdom.
      await user.click(screen.getByRole('button', { name: 'Actions' }));
      expect(await screen.findByRole('menuitem', { name: 'Diagnose my attempt', hidden: true })).toBeDisabled();
      expect(screen.getByText('Run Check first to unlock these')).toBeInTheDocument();
      await user.click(screen.getByRole('menuitem', { name: 'Trace an example', hidden: true }));
      expect(sent).toContainEqual({ type: 'coachTrace' });

      show({ turns: [reply], hasChecked: true, stale: true });
      expect(screen.getByText('Edited since last check')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Actions' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Diagnose my attempt', hidden: true }));
      expect(sent).toContainEqual({ type: 'coachDiagnose' });

      show({ turns: [reply], unlocked: false, lockReason: 'Wait for the active check to finish.' });
      expect(screen.getByText('AI Coach is locked')).toBeInTheDocument();
      expect(screen.getByText(/Wait for the active check to finish/)).toBeInTheDocument();
    } finally {
      Element.prototype.scrollIntoView = originalScrollIntoView;
    }
  });

  it('renders progressive hints with Markdown and dispatches revealHint', async () => {
    const user = userEvent.setup();
    const sent: unknown[] = [];
    attachSend((message) => sent.push(JSON.parse(message)));

    renderDom(<App />);
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'hints',
          hints: {
            exerciseTitle: 'Pair Sum',
            hasAttempt: false,
            revealedCount: 0,
            totalCount: 3,
            revealedHints: [],
          },
        },
      });
    });

    expect(screen.getByText('Start or resume an attempt to reveal hints.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reveal Hint' })).toBeDisabled();

    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'hints',
          hints: {
            exerciseTitle: 'Pair Sum',
            hasAttempt: true,
            revealedCount: 1,
            totalCount: 3,
            revealedHints: ['Store **seen** indices in a `Map`.'],
          },
        },
      });
    });

    expect(screen.getByText('Hint 1 of 3')).toBeInTheDocument();
    expect(screen.getByText('seen').tagName).toBe('STRONG');
    await user.click(screen.getByRole('button', { name: 'Reveal Hint 2 of 3' }));
    expect(sent).toEqual([{ type: 'revealHint' }]);

    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'hints',
          hints: {
            exerciseTitle: 'Pair Sum',
            hasAttempt: true,
            revealedCount: 3,
            totalCount: 3,
            revealedHints: ['One', 'Two', 'Three'],
          },
        },
      });
    });
    expect(screen.getByRole('button', { name: 'All 3 Hints Revealed' })).toBeDisabled();
  });

  it('renders structured Results for passed scaling, failure diagnosis, and Ask AI Coach', async () => {
    const user = userEvent.setup();
    const sent: unknown[] = [];
    attachSend((message) => sent.push(JSON.parse(message)));

    renderDom(<App />);
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'passed',
            banner: 'Passed',
            checkedAt: '2026-11-24T21:34:55.720275Z',
            lastPassedAt: '2026-11-24T21:34:55.720275Z',
            stale: false,
            staleReason: '',
            askCoachEnabled: true,
            output: [
              'Managed attempt: tree-max-depth-44dce720dbbe44369a8ee7544eb0744a',
              'Full check: PASSED',
              'All 12 supplied cases passed. This does not prove optimal complexity.',
              '',
              'Measured scaling (per call)',
              '         n            time       allocated',
              '     32768           74 us           792 B',
              '     65536          186 us           792 B',
              '    524288         1193 us           792 B',
              '',
              'Time:  O(n) or O(n log n) (consistent with the intended O(n))',
              'Time basis: doubling n scaled runtime by 2.00x (ratios: 2.51x, 2.00x; 1.4x-2.6x -> O(n) or O(n log n))',
              'Space: O(1) (consistent with the intended O(1))',
              'Space basis: peak allocation 792 B is below the 8 KiB constant-space threshold',
              'Measured on this machine under load (empirical benchmark, not static code analysis); it indicates growth, not proof of complexity. Use Ask AI Coach for a line-by-line Big-O derivation.',
            ].join('\n'),
          },
        },
      });
    });

    expect(screen.getByRole('heading', { name: 'Passed' })).toBeInTheDocument();
    expect(screen.getByText('All 12 supplied cases passed. This does not prove optimal complexity.')).toBeInTheDocument();
    expect(screen.getByText('O(n) or O(n log n)')).toBeInTheDocument();
    expect(screen.getByText('Matches intended O(n)')).toBeInTheDocument();
    expect(screen.getByText('doubling n scaled runtime by 2.00x (ratios: 2.51x, 2.00x; 1.4x-2.6x -> O(n) or O(n log n))')).toBeInTheDocument();
    expect(screen.getByText('O(1)')).toBeInTheDocument();
    expect(screen.getByText('Matches intended O(1)')).toBeInTheDocument();
    expect(screen.getByText('peak allocation 792 B is below the 8 KiB constant-space threshold')).toBeInTheDocument();
    expect(screen.getByText('524,288')).toBeInTheDocument();
    expect(screen.getByText('1193 us')).toBeInTheDocument();
    expect(screen.getByText('Allocation (measured)')).toBeInTheDocument();
    expect(screen.getByText('Raw output')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ask AI Coach' }));
    expect(sent).toEqual([{ type: 'openCoach' }]);

    // AI Big-O cards: loading, ready, and error states.
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'passed',
            banner: 'Passed',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: true,
            output: 'Passed',
            aiComplexity: {
              status: 'loading',
              time: '',
              space: '',
              timeMatchesTarget: false,
              spaceMatchesTarget: false,
              summary: '',
              model: 'gpt-5',
              error: '',
            },
          },
        },
      });
    });
    expect(screen.getByText('Analyzing Big-O complexity with AI (gpt-5)...')).toBeInTheDocument();

    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'passed',
            banner: 'Passed',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: true,
            output: 'Passed',
            aiComplexity: {
              status: 'ready',
              time: 'O(n)',
              space: 'O(1)',
              timeMatchesTarget: true,
              spaceMatchesTarget: true,
              summary: 'Sliding window scans each character at most twice; HashSet is bounded by alphabet.',
              model: 'gpt-5',
              error: '',
            },
          },
        },
      });
    });
    expect(screen.getByText('Time (AI)')).toBeInTheDocument();
    expect(screen.getByText('Space (AI)')).toBeInTheDocument();
    expect(screen.getByText('O(n)')).toBeInTheDocument();
    expect(screen.getByText('O(1)')).toBeInTheDocument();
    expect(
      screen.getByText('Sliding window scans each character at most twice; HashSet is bounded by alphabet.'),
    ).toBeInTheDocument();

    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'passed',
            banner: 'Passed',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: true,
            output: 'Passed',
            aiComplexity: {
              status: 'error',
              time: '',
              space: '',
              timeMatchesTarget: false,
              spaceMatchesTarget: false,
              summary: '',
              model: '',
              error: 'Copilot CLI not found',
            },
          },
        },
      });
    });
    expect(screen.getByText('AI Big-O analysis unavailable: Copilot CLI not found')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(sent).toContainEqual({ type: 'aiRetry' });
    await user.click(screen.getByRole('button', { name: 'AI Coach Settings' }));
    expect(sent).toContainEqual({ type: 'coachSettings' });

    // Stale results suppress AI Retry so edited code cannot re-run against an old passing fingerprint.
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'passed',
            banner: 'Passed',
            checkedAt: '',
            lastPassedAt: '',
            stale: true,
            staleReason: 'Solution edited since check.',
            askCoachEnabled: true,
            output: 'Passed',
            aiComplexity: {
              status: 'error',
              time: '',
              space: '',
              timeMatchesTarget: false,
              spaceMatchesTarget: false,
              summary: '',
              model: '',
              error: 'Copilot CLI not found',
            },
          },
        },
      });
    });
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'AI Coach Settings' })).toBeInTheDocument();

    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'failed',
            banner: 'Failed: runtime error',
            checkedAt: '',
            lastPassedAt: '',
            stale: true,
            staleReason: 'solution was edited; run or check again.',
            askCoachEnabled: false,
            output: [
              'Failed on Example 1:',
              '  Input:    "A man, a plan, a canal: Panama"',
              '  Expected: true',
              '  Error:    java.lang.StringIndexOutOfBoundsException: Index 28',
              '  at Solution.isPalindrome(Solution.java:13)',
            ].join('\n'),
          },
        },
      });
    });

    expect(screen.getByText('Result may be out of date')).toBeInTheDocument();
    expect(screen.getByText('Failed on Example 1')).toBeInTheDocument();
    expect(screen.getByText('"A man, a plan, a canal: Panama"')).toBeInTheDocument();
    expect(screen.getByText('true')).toBeInTheDocument();
    expect(screen.getByText('at Solution.isPalindrome(Solution.java:13)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ask AI Coach' })).toBeDisabled();
  });

  it('exposes visible disabled reasons via aria-describedby on problem and hints views', async () => {
    const user = userEvent.setup();
    renderDom(<App />);

    act(() => {
      pushState(problemState('pair-sum', false, false, false));
    });
    const runExamples = screen.getByRole('button', { name: 'Run Examples' });
    expect(runExamples).toBeDisabled();
    expect(runExamples).not.toHaveAttribute('title');
    expect(runExamples).toHaveAttribute('aria-describedby');
    const runExamplesReasonEl = document.getElementById(runExamples.getAttribute('aria-describedby')!);
    expect(runExamplesReasonEl).toBeVisible();
    expect(runExamplesReasonEl).toHaveTextContent('Start an attempt to run examples');
    expect(runExamples).toHaveAccessibleDescription('Start an attempt to run examples');

    await user.click(screen.getByRole('button', { name: 'Custom input format' }));
    const runSample = screen.getByRole('button', { name: 'Run sample' });
    expect(runSample).toBeDisabled();
    expect(runSample).not.toHaveAttribute('title');
    expect(runSample).toHaveAttribute('aria-describedby');
    const runSampleReasonEl = document.getElementById(runSample.getAttribute('aria-describedby')!);
    expect(runSampleReasonEl).toBeVisible();
    expect(runSampleReasonEl).toHaveTextContent('Start an attempt to run examples');
    expect(runSample).toHaveAccessibleDescription('Start an attempt to run examples');

    // Active run in progress displays visible active-run reason linked via aria-describedby.
    act(() => {
      pushState(problemState('pair-sum', false, true, false));
    });
    const activeRunExamples = screen.getByRole('button', { name: 'Run Examples' });
    expect(activeRunExamples).toBeDisabled();
    expect(activeRunExamples).not.toHaveAttribute('title');
    const activeReasonEl = document.getElementById(activeRunExamples.getAttribute('aria-describedby')!);
    expect(activeReasonEl).toBeVisible();
    expect(activeReasonEl).toHaveTextContent('Wait for the active run to finish');
    expect(activeRunExamples).toHaveAccessibleDescription('Wait for the active run to finish');
    const activeRunSample = screen.getByRole('button', { name: 'Run sample' });
    expect(activeRunSample).toBeDisabled();
    expect(activeRunSample).toHaveAccessibleDescription('Wait for the active run to finish');

    act(() => {
      pushState(problemState('pair-sum', false, true, true));
    });
    expect(screen.queryByText('Start an attempt to run examples')).not.toBeInTheDocument();
    expect(screen.queryByText('Wait for the active run to finish')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Run Examples' })).not.toHaveAttribute('aria-describedby');

    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'hints',
          hints: {
            exerciseTitle: 'Pair Sum',
            hasAttempt: false,
            revealedCount: 0,
            totalCount: 2,
            revealedHints: [],
          },
        },
      });
    });
    const revealNoAttempt = screen.getByRole('button', { name: 'Reveal Hint' });
    expect(revealNoAttempt).toBeDisabled();
    expect(revealNoAttempt).not.toHaveAttribute('title');
    expect(revealNoAttempt).toHaveAttribute('aria-describedby');
    const revealNoAttemptReasonEl = document.getElementById(revealNoAttempt.getAttribute('aria-describedby')!);
    expect(revealNoAttemptReasonEl).toBeVisible();
    expect(revealNoAttemptReasonEl).toHaveTextContent('Start or resume an attempt to reveal hints');
    expect(revealNoAttempt).toHaveAccessibleDescription('Start or resume an attempt to reveal hints');

    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'hints',
          hints: {
            exerciseTitle: 'Pair Sum',
            hasAttempt: true,
            revealedCount: 2,
            totalCount: 2,
            revealedHints: ['One', 'Two'],
          },
        },
      });
    });
    const revealAllDone = screen.getByRole('button', { name: 'All 2 Hints Revealed' });
    expect(revealAllDone).toBeDisabled();
    expect(revealAllDone).not.toHaveAttribute('title');
    expect(revealAllDone).toHaveAttribute('aria-describedby');
    const revealAllDoneReasonEl = document.getElementById(revealAllDone.getAttribute('aria-describedby')!);
    expect(revealAllDoneReasonEl).toBeVisible();
    expect(revealAllDoneReasonEl).toHaveTextContent('All hints for this exercise have been revealed');
    expect(revealAllDone).toHaveAccessibleDescription('All hints for this exercise have been revealed');
  });

  it('announces async status transitions and respects prefers-reduced-motion in coach scrolling', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();

    renderDom(<App />);

    // Copy announcement in ProblemView keeps the same persistent polite live region mounted.
    act(() => {
      pushState(problemState('pair-sum'));
    });
    const copyStatusNode = screen.getByRole('status');
    expect(copyStatusNode).toHaveAttribute('aria-live', 'polite');
    expect(copyStatusNode).toHaveTextContent('');
    await user.click(screen.getByRole('button', { name: 'Custom input format' }));
    await user.click(screen.getByRole('button', { name: 'Copy sample input' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Copied to clipboard');
    expect(screen.getByRole('status')).toBe(copyStatusNode);

    // Run and AI complexity announcements in ResultsView
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'running',
            banner: 'Running examples…',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: false,
            output: '',
          },
        },
      });
    });
    expect(screen.getByRole('status')).toHaveTextContent('Running examples…');

    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'passed',
            banner: 'Passed (3/4)',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: true,
            output: '3 of 4 passed',
          },
        },
      });
    });
    expect(screen.getByRole('status')).toHaveTextContent('Results ready: 3 of 4 passed');

    // Running -> stale-running keeps announcing Running until final completion arrives.
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'running',
            banner: 'Running...',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: false,
            output: '',
          },
        },
      });
    });
    expect(screen.getByRole('status')).toHaveTextContent('Running examples…');
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'stale',
            banner: 'Running... (stale)',
            checkedAt: '',
            lastPassedAt: '',
            stale: true,
            staleReason: 'Unsaved edits.',
            askCoachEnabled: false,
            output: '',
          },
        },
      });
    });
    expect(screen.getByRole('status')).toHaveTextContent('Running examples…');
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'passed',
            banner: 'Passed (4/4)',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: true,
            output: '4 of 4 passed',
          },
        },
      });
    });
    expect(screen.getByRole('status')).toHaveTextContent('Results ready: 4 of 4 passed');

    // Failed case counts announce failure rather than passed, and clearing mid-run clears status.
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'running',
            banner: 'Running examples…',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: false,
            output: '',
          },
        },
      });
    });
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'failed',
            banner: 'Failed',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: true,
            output: '2 of 4 cases failed',
          },
        },
      });
    });
    expect(screen.getByRole('status')).toHaveTextContent('Results ready: 2 of 4 failed');

    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'running',
            banner: 'Running examples…',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: false,
            output: '',
          },
        },
      });
    });
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'idle',
            banner: '',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: false,
            output: '',
          },
        },
      });
    });
    expect(screen.getByRole('status')).toHaveTextContent('');

    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'passed',
            banner: 'Passed',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: true,
            output: 'Passed',
            aiComplexity: {
              status: 'loading',
              time: '',
              space: '',
              timeMatchesTarget: false,
              spaceMatchesTarget: false,
              summary: '',
              model: 'gpt-5',
              error: '',
            },
          },
        },
      });
    });
    expect(screen.getByRole('status')).toHaveTextContent('Analyzing complexity…');

    // Cancelled/cleared AI complexity analysis clears stale Analyzing message.
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'passed',
            banner: 'Passed',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: true,
            output: 'Passed',
            aiComplexity: null,
          },
        },
      });
    });
    expect(screen.getByRole('status')).toHaveTextContent('');

    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'passed',
            banner: 'Passed',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: true,
            output: 'Passed',
            aiComplexity: {
              status: 'loading',
              time: '',
              space: '',
              timeMatchesTarget: false,
              spaceMatchesTarget: false,
              summary: '',
              model: 'gpt-5',
              error: '',
            },
          },
        },
      });
    });
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'passed',
            banner: 'Passed',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: true,
            output: 'Passed',
            aiComplexity: {
              status: 'ready',
              time: 'O(n)',
              space: 'O(1)',
              timeMatchesTarget: true,
              spaceMatchesTarget: true,
              summary: 'Linear scan.',
              model: 'gpt-5',
              error: '',
            },
          },
        },
      });
    });
    expect(screen.getByRole('status')).toHaveTextContent('Complexity analysis ready');

    // Switching from a completed result to an idle exercise clears stale status text.
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'idle',
            banner: '',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: false,
            output: '',
            aiComplexity: null,
          },
        },
      });
    });
    expect(screen.getByRole('status')).toHaveTextContent('');

    // AI error status clears when AI complexity state is cleared.
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'passed',
            banner: 'Passed',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: true,
            output: 'Passed',
            aiComplexity: {
              status: 'loading',
              time: '',
              space: '',
              timeMatchesTarget: false,
              spaceMatchesTarget: false,
              summary: '',
              model: 'gpt-5',
              error: '',
            },
          },
        },
      });
    });
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'passed',
            banner: 'Passed',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: true,
            output: 'Passed',
            aiComplexity: {
              status: 'error',
              time: '',
              space: '',
              timeMatchesTarget: false,
              spaceMatchesTarget: false,
              summary: '',
              model: '',
              error: 'Request timed out',
            },
          },
        },
      });
    });
    expect(screen.getByRole('status')).toHaveTextContent('Complexity analysis unavailable');
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            tone: 'passed',
            banner: 'Passed',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: true,
            output: 'Passed',
            aiComplexity: null,
          },
        },
      });
    });
    expect(screen.getByRole('status')).toHaveTextContent('');

    // Switching attempts while running or loading AI analysis does not falsely announce the other attempt's old result.
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            attemptId: 'att-1',
            tone: 'running',
            banner: 'Running...',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: false,
            output: '',
            aiComplexity: null,
          },
        },
      });
    });
    expect(screen.getByRole('status')).toHaveTextContent('Running examples…');
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            attemptId: 'att-2',
            tone: 'passed',
            banner: 'Passed',
            checkedAt: '2026-11-24T21:34:55Z',
            lastPassedAt: '2026-11-24T21:34:55Z',
            stale: false,
            staleReason: '',
            askCoachEnabled: true,
            output: 'All 4 passed',
            aiComplexity: {
              status: 'ready',
              time: 'O(n)',
              space: 'O(1)',
              timeMatchesTarget: true,
              spaceMatchesTarget: true,
              summary: 'Cached.',
              model: 'gpt-5',
              error: '',
            },
          },
        },
      });
    });
    expect(screen.getByRole('status')).toHaveTextContent('');

    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            attemptId: 'att-3',
            tone: 'passed',
            banner: 'Passed',
            checkedAt: '',
            lastPassedAt: '',
            stale: false,
            staleReason: '',
            askCoachEnabled: true,
            output: 'Passed',
            aiComplexity: {
              status: 'loading',
              time: '',
              space: '',
              timeMatchesTarget: false,
              spaceMatchesTarget: false,
              summary: '',
              model: 'gpt-5',
              error: '',
            },
          },
        },
      });
    });
    expect(screen.getByRole('status')).toHaveTextContent('Analyzing complexity…');
    act(() => {
      pushState({
        theme: THEME,
        page: {
          kind: 'results',
          results: {
            attemptId: 'att-2',
            tone: 'passed',
            banner: 'Passed',
            checkedAt: '2026-11-24T21:34:55Z',
            lastPassedAt: '2026-11-24T21:34:55Z',
            stale: false,
            staleReason: '',
            askCoachEnabled: true,
            output: 'Passed',
            aiComplexity: {
              status: 'ready',
              time: 'O(n)',
              space: 'O(1)',
              timeMatchesTarget: true,
              spaceMatchesTarget: true,
              summary: 'Cached.',
              model: 'gpt-5',
              error: '',
            },
          },
        },
      });
    });
    expect(screen.getByRole('status')).toHaveTextContent('');

    // Coach live status and reduced-motion scrollIntoView behavior (both matches:true and matches:false).
    const originalScrollIntoView = Element.prototype.scrollIntoView;
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    let reduceMotionMatches = true;
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: reduceMotionMatches && query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      act(() => {
        pushState({
          theme: THEME,
          page: {
            kind: 'coach',
            coach: {
              exerciseId: 'pair-sum',
              exerciseTitle: 'Pair Sum',
              attemptId: 'att-1',
              unlocked: true,
              lockReason: '',
              running: true,
              checkSummary: 'Passed',
              stale: false,
              error: '',
              modelLabel: 'gpt-5',
              turns: [],
            },
          },
        });
      });
      expect(screen.getByRole('status')).toHaveTextContent('Coach is responding…');
      expect(scrollIntoView).toHaveBeenLastCalledWith({ behavior: 'auto', block: 'end' });

      // Clearing or cancelling a running chat without a new reply clears status rather than announcing Coach replied.
      act(() => {
        pushState({
          theme: THEME,
          page: {
            kind: 'coach',
            coach: {
              exerciseId: 'pair-sum',
              exerciseTitle: 'Pair Sum',
              attemptId: 'att-1',
              unlocked: true,
              lockReason: '',
              running: false,
              checkSummary: 'Passed',
              stale: false,
              error: '',
              modelLabel: 'gpt-5',
              turns: [],
            },
          },
        });
      });
      expect(screen.getByRole('status')).toHaveTextContent('');

      // With reduced-motion disabled, scrollIntoView uses smooth and a new assistant turn announces Coach replied.
      reduceMotionMatches = false;
      act(() => {
        pushState({
          theme: THEME,
          page: {
            kind: 'coach',
            coach: {
              exerciseId: 'pair-sum',
              exerciseTitle: 'Pair Sum',
              attemptId: 'att-1',
              unlocked: true,
              lockReason: '',
              running: true,
              checkSummary: 'Passed',
              stale: false,
              error: '',
              modelLabel: 'gpt-5',
              turns: [],
            },
          },
        });
      });
      expect(scrollIntoView).toHaveBeenLastCalledWith({ behavior: 'smooth', block: 'end' });

      act(() => {
        pushState({
          theme: THEME,
          page: {
            kind: 'coach',
            coach: {
              exerciseId: 'pair-sum',
              exerciseTitle: 'Pair Sum',
              attemptId: 'att-1',
              unlocked: true,
              lockReason: '',
              running: false,
              checkSummary: 'Passed',
              stale: false,
              error: '',
              modelLabel: 'gpt-5',
              turns: [{ role: 'assistant', markdown: 'Use a map.', createdAt: '2026-01-01T00:00:00Z' }],
            },
          },
        });
      });
      expect(screen.getByRole('status')).toHaveTextContent('Coach replied');

      // At the 20-turn cap (10 assistant turns), evicting oldest pair still announces Coach replied.
      const cappedBefore = Array.from({ length: 10 }, (_, idx) => [
        { role: 'user' as const, markdown: `Q${idx}`, createdAt: `2026-01-01T00:0${idx}:00Z` },
        { role: 'assistant' as const, markdown: `A${idx}`, createdAt: `2026-01-01T00:0${idx}:05Z` },
      ]).flat();
      const cappedAfter = [
        ...cappedBefore.slice(2),
        { role: 'user' as const, markdown: 'Q10', createdAt: '2026-01-01T00:10:00Z' },
        { role: 'assistant' as const, markdown: 'A10', createdAt: '2026-01-01T00:10:05Z' },
      ];
      act(() => {
        pushState({
          theme: THEME,
          page: {
            kind: 'coach',
            coach: {
              exerciseId: 'pair-sum',
              exerciseTitle: 'Pair Sum',
              attemptId: 'att-1',
              unlocked: true,
              lockReason: '',
              running: true,
              checkSummary: 'Passed',
              stale: false,
              error: '',
              modelLabel: 'gpt-5',
              turns: cappedBefore,
            },
          },
        });
      });
      expect(screen.getByRole('status')).toHaveTextContent('Coach is responding…');
      act(() => {
        pushState({
          theme: THEME,
          page: {
            kind: 'coach',
            coach: {
              exerciseId: 'pair-sum',
              exerciseTitle: 'Pair Sum',
              attemptId: 'att-1',
              unlocked: true,
              lockReason: '',
              running: false,
              checkSummary: 'Passed',
              stale: false,
              error: '',
              modelLabel: 'gpt-5',
              turns: cappedAfter,
            },
          },
        });
      });
      expect(screen.getByRole('status')).toHaveTextContent('Coach replied');

      // Clear confirmation resets when a new coach request starts running even while turns remain present.
      await user.click(screen.getByRole('button', { name: 'Clear chat' }));
      expect(screen.getByText('Clear this conversation?')).toBeInTheDocument();
      act(() => {
        pushState({
          theme: THEME,
          page: {
            kind: 'coach',
            coach: {
              exerciseId: 'pair-sum',
              exerciseTitle: 'Pair Sum',
              attemptId: 'att-1',
              unlocked: true,
              lockReason: '',
              running: true,
              checkSummary: 'Passed',
              stale: false,
              error: '',
              modelLabel: 'gpt-5',
              turns: cappedAfter,
            },
          },
        });
      });
      expect(screen.queryByText('Clear this conversation?')).not.toBeInTheDocument();

      // Clear confirmation dismisses if the coach becomes locked or an empty running request ends.
      act(() => {
        pushState({
          theme: THEME,
          page: {
            kind: 'coach',
            coach: {
              exerciseId: 'pair-sum',
              exerciseTitle: 'Pair Sum',
              attemptId: 'att-1',
              unlocked: true,
              lockReason: '',
              running: false,
              checkSummary: 'Passed',
              stale: false,
              error: '',
              modelLabel: 'gpt-5',
              turns: cappedAfter,
            },
          },
        });
      });
      await user.click(screen.getByRole('button', { name: 'Clear chat' }));
      expect(screen.getByText('Clear this conversation?')).toBeInTheDocument();
      act(() => {
        pushState({
          theme: THEME,
          page: {
            kind: 'coach',
            coach: {
              exerciseId: 'pair-sum',
              exerciseTitle: 'Pair Sum',
              attemptId: 'att-1',
              unlocked: false,
              lockReason: 'Run Check first.',
              running: false,
              checkSummary: 'Not checked',
              stale: false,
              error: '',
              modelLabel: 'gpt-5',
              turns: cappedAfter,
            },
          },
        });
      });
      expect(screen.queryByText('Clear this conversation?')).not.toBeInTheDocument();

      act(() => {
        pushState({
          theme: THEME,
          page: {
            kind: 'coach',
            coach: {
              exerciseId: 'pair-sum',
              exerciseTitle: 'Pair Sum',
              attemptId: 'att-1',
              unlocked: true,
              lockReason: '',
              running: true,
              checkSummary: 'Passed',
              stale: false,
              error: '',
              modelLabel: 'gpt-5',
              turns: [],
            },
          },
        });
      });
      await user.click(screen.getByRole('button', { name: 'Clear chat' }));
      expect(screen.getByText('Clear this conversation?')).toBeInTheDocument();
      act(() => {
        pushState({
          theme: THEME,
          page: {
            kind: 'coach',
            coach: {
              exerciseId: 'pair-sum',
              exerciseTitle: 'Pair Sum',
              attemptId: 'att-1',
              unlocked: true,
              lockReason: '',
              running: false,
              checkSummary: 'Passed',
              stale: false,
              error: '',
              modelLabel: 'gpt-5',
              turns: [],
            },
          },
        });
      });
      expect(screen.queryByText('Clear this conversation?')).not.toBeInTheDocument();
    } finally {
      Element.prototype.scrollIntoView = originalScrollIntoView;
    }
  });

  it('switches dev sample pages on hashchange using valid catalog IDs', () => {
    window.location.hash = '';
    renderSample();
    expect(snapshot()?.page.kind).toBe('problem');

    window.location.hash = '#guide';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    const guidePage = snapshot()?.page;
    expect(guidePage?.kind).toBe('guide');
    if (guidePage?.kind === 'guide') {
      expect(guidePage.guide.id).toBe('hash-maps');
    }

    window.location.hash = '#coach';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(snapshot()?.page.kind).toBe('coach');

    window.location.hash = '#chooser';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(snapshot()?.page.kind).toBe('chooser');
    window.location.hash = '';
  });
});
