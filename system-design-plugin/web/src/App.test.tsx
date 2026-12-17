import { act, render as renderDom, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App, rootFontSizePx } from './App';
import { render as renderBridge } from './bridge';
import { formatClock, phaseForElapsedSeconds } from './InterviewTimer';
import { selfCheckItemsForLevel } from './practiceLevels';
import type { PageState } from './types';

function makeState(overrides: Partial<PageState> = {}): PageState {
  const latestReview = {
    parsed: true,
    verdict: 'Hire',
    summary: 'Clean architecture; dig deeper into hot-key sharding.',
    dimensions: [
      {
        name: 'Requirements and scope',
        score: 3,
        strengths: ['Scoped latency'],
        gaps: ['Clarify retention'],
      },
    ],
    followUpQuestions: ['How would you isolate a celebrity account?'],
    missedExpectations: ['Hot-key cache replication'],
    raw: '',
    model: 'gpt-test',
    createdAt: '2026-01-15T10:30:00Z',
    level: 'Senior',
    round: 'initial',
    followUpAnswers: '',
    stale: false,
  };
  return {
    theme: {
      dark: true,
      background: '#2b2d30',
      foreground: '#dfe1e5',
      secondary: '#868a91',
      border: '#393b40',
      accent: '#548af7',
      fontFamily: 'sans-serif',
      fontSize: 13,
    },
    levels: ['Mid-Level', 'Senior', 'Staff+', 'Senior Staff'],
    targetLevel: 'Senior',
    tracks: [
      {
        id: 'core-foundations',
        title: 'Core Infrastructure Foundations',
        summary: 'Storage, caching, and rate limiting.',
        problemIds: ['url-shortener'],
        recency: null,
      },
      {
        id: 'realtime-and-social',
        title: 'Real-Time & High-Fanout Systems',
        summary: 'Live fan-out and feeds.',
        problemIds: ['news-feed'],
        recency: null,
      },
    ],
    guides: [
      {
        id: 'delivery-framework',
        title: 'The 45-Minute Interview Roadmap',
        summary: 'Pace your system design interview.',
        bodyHtml: '<h4>1. Requirements</h4><p>Focus on top capabilities.</p>',
        relatedProblemIds: ['news-feed'],
      },
    ],
    dimensionSummary: [],
    problems: [
      {
        id: 'url-shortener',
        title: 'Link Shortening Service',
        difficulty: 'Easy',
        summary: 'Turn long links into short codes.',
        tracks: ['core-foundations'],
        reviewed: true,
        verdict: 'Hire',
        selected: true,
      },
      {
        id: 'news-feed',
        title: 'Social News Feed',
        difficulty: 'Hard',
        summary: 'Ranked home feed at scale.',
        tracks: ['realtime-and-social'],
        reviewed: false,
        verdict: '',
        selected: false,
      },
    ],
    selected: {
      id: 'url-shortener',
      title: 'Link Shortening Service',
      difficulty: 'Easy',
      promptHtml: '<p>Design a short-link service.</p>',
      statementHtml: '<p>Design a short-link service.</p><p>Scale: 50M links/month.</p>',
      hintsHtml: ['Size the key space first.'],
      hintCount: 3,
      attempts: [{ id: 'url-shortener-a1', label: 'Attempt 1 (Jan 15, 10:00)', customLabel: '' }],
      selectedAttempt: 'url-shortener-a1',
    },
    running: false,
    reviews: [latestReview],
    feedback: latestReview,
    stale: false,
    error: '',
    ...overrides,
  };
}

describe('App and InterviewTimer', () => {
  const sent: unknown[] = [];

  beforeEach(() => {
    sent.length = 0;
    Element.prototype.scrollIntoView = vi.fn();
    window.designSend = vi.fn((raw: string) => {
      sent.push(JSON.parse(raw));
    });
  });

  it('connects weak areas to practice, compares attempts and requests references only on click', async () => {
    const user = userEvent.setup();
    const state = makeState();
    state.dimensionSummary = [{ name: 'Requirements and scope', averageScore: 2, reviewedCount: 2,
      guideId: 'delivery-framework', guideTitle: 'Delivery' }];
    state.selected!.attempts.unshift({ id: 'first', label: 'First pass', customLabel: '',
      latest: { level: 'Senior', verdict: 'Lean hire', scores: { 'Requirements and scope': 2 }, createdAt: 't1' } });
    state.reviews[0].nextSteps = ['Measure latency'];
    state.reviews[0].dimensions[0].gaps = ['Optional: Model retention'];
    state.reviews[0].followUpQuestions.push('Second question?');
    renderDom(<App />);
    act(() => renderBridge(state));
    await user.click(screen.getByRole('button', { name: 'Next: Social News Feed' }));
    expect(sent).toContainEqual({ type: 'selectProblem', id: 'news-feed' });
    await user.click(screen.getByRole('tab', { name: /Feedback/ }));
    expect(screen.getByText(/Now meets bar: Requirements and scope/)).toBeVisible();
    expect(screen.getByText('Optional')).toBeVisible();
    expect(screen.getByText('Measure latency')).toBeVisible();
    expect(screen.queryByText('Second question?')).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Coach' }));
    expect(sent).not.toContainEqual(expect.objectContaining({ type: 'askCoach' }));
    await user.click(screen.getByRole('button', { name: 'Compare two reference designs' }));
    expect(sent).toContainEqual({ type: 'askCoach', id: 'url-shortener',
      message: expect.stringContaining('two contrasting Senior reference designs') });
    act(() => renderBridge(makeState({ reviews: [], feedback: null })));
    expect(screen.queryByText('Compare two reference designs')).not.toBeInTheDocument();
  });

  it('filters problems by search query and switches between Guides and Problems', async () => {
    const user = userEvent.setup();
    renderDom(<App />);
    act(() => renderBridge(makeState()));

    expect(screen.getByLabelText('Readiness summary')).toHaveTextContent('Reviewed 1 / 2 · Passing (Hire+): 1');
    await user.click(screen.getByRole('button', { name: 'Surprise me' }));
    expect(sent).toContainEqual({ type: 'selectProblem', id: 'news-feed' });

    await user.click(screen.getByText('Ambiguous prompt'));
    expect(screen.queryByText('Scale: 50M links/month.')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Reveal requirements/i }));
    expect(screen.getByText('Scale: 50M links/month.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Show checklist' }));
    await user.click(screen.getByLabelText(/Scoped top 3–4/i));
    expect(screen.getByText('Pre-review self-check (1/5)')).toBeInTheDocument();

    // Problem picker is collapsed by default when a problem is selected; opening it reveals search and filters.
    expect(screen.queryByLabelText('Search problems')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Change problem' }));
    expect(screen.getByText('Social News Feed')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Search problems'), 'news');
    expect(screen.queryByRole('button', { name: /Link Shortening Service/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Social News Feed/i }));
    expect(sent).toContainEqual({ type: 'selectProblem', id: 'news-feed' });
    // Selecting a problem collapses the picker again.
    expect(screen.queryByLabelText('Search problems')).not.toBeInTheDocument();

    await user.click(screen.getByText('Guides (1)'));
    expect(screen.getByRole('heading', { name: 'The 45-Minute Interview Roadmap' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Social News Feed/i }));
    expect(sent).toContainEqual({ type: 'selectProblem', id: 'news-feed' });
  });

  it('renames and deletes attempts and submits interactive follow-up answers as plain text', async () => {
    const user = userEvent.setup();
    renderDom(<App />);
    act(() => renderBridge(makeState()));

    const rename = screen.getByRole('button', { name: 'Rename' });
    const coach = screen.getByRole('tab', { name: 'Coach' });
    expect(coach.compareDocumentPosition(rename) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(rename);
    expect(screen.getByLabelText('Attempt name')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(rename).toHaveFocus();
    await user.click(rename);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(rename).toHaveFocus();
    await user.click(rename);
    const nameInput = screen.getByLabelText('Attempt name');
    await user.type(nameInput, 'Redis + Counter');
    await user.click(screen.getByRole('button', { name: 'Save name' }));
    expect(sent).toContainEqual({ type: 'renameAttempt', id: 'url-shortener-a1', label: 'Redis + Counter' });

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByRole('button', { name: 'Keep attempt' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus();
    expect(sent).not.toContainEqual(expect.objectContaining({ type: 'deleteAttempt' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Confirm delete' }));
    expect(sent).toContainEqual({ type: 'deleteAttempt', id: 'url-shortener-a1' });

    await user.click(screen.getByRole('tab', { name: /Hints \(1\/3\)/i }));
    expect(screen.getByText(/Size the key space first\./i)).toBeVisible();

    await user.click(screen.getByRole('tab', { name: /Feedback \(1 · Hire\)/i }));
    const followUpBox = screen.getByLabelText('Follow-up answers');
    await user.type(followUpBox, 'Pull celebrity posts at read time and merge.');
    await user.click(screen.getByRole('button', { name: 'Submit follow-up answers' }));
    expect(sent).toContainEqual({
      type: 'submitFollowUp',
      id: 'url-shortener-a1',
      answers: 'Pull celebrity posts at read time and merge.',
    });
  });

  it('computes interview clock formatting and delivery phases accurately', () => {
    expect(formatClock(45 * 60)).toBe('45:00');
    expect(formatClock(65)).toBe('01:05');
    expect(phaseForElapsedSeconds(120).label).toContain('Requirements');
    expect(phaseForElapsedSeconds(6 * 60).label).toContain('Core entities');
    expect(phaseForElapsedSeconds(10 * 60).label).toContain('API');
    expect(phaseForElapsedSeconds(15 * 60).label).toContain('High-level');
    expect(phaseForElapsedSeconds(30 * 60).label).toContain('Deep dives');
    expect(phaseForElapsedSeconds(46 * 60).label).toContain('Time up');
  });

  it('announces hiring verdicts accessibly and styles unparsed reviews as gray rather than teal', async () => {
    const user = userEvent.setup();
    renderDom(<App />);
    act(() =>
      renderBridge(
        makeState({
          problems: [
            {
              id: 'url-shortener',
              title: 'Link Shortening Service',
              difficulty: 'Easy',
              summary: 'Turn long links into short codes.',
              tracks: ['core-foundations'],
              reviewed: true,
              verdict: 'Strong hire',
              selected: true,
            },
            {
              id: 'news-feed',
              title: 'Social News Feed',
              difficulty: 'Hard',
              summary: 'Ranked home feed at scale.',
              tracks: ['realtime-and-social'],
              reviewed: true,
              verdict: '',
              selected: false,
            },
          ],
        }),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Change problem' }));
    const strongHireBadge = screen.getByLabelText('Verdict: Strong hire');
    const unparsedBadge = screen.getByLabelText('Reviewed (unparsed)');
    expect(strongHireBadge).toHaveTextContent('Strong hire');
    expect(unparsedBadge).toHaveTextContent('Reviewed');
    expect(unparsedBadge.getAttribute('style')).toContain('gray');
    expect(unparsedBadge.getAttribute('style')).not.toContain('teal');
  });

  it('preserves mock state across Guides tab switches and resets attempt-scoped state on non-empty attempt switch', async () => {
    const user = userEvent.setup();
    renderDom(<App />);

    // Cold-start on an unattempted problem preserves timer and Ambiguous prompt when first attempt arrives.
    const base = makeState();
    act(() =>
      renderBridge(
        makeState({
          selected: {
            ...base.selected!,
            attempts: [],
            selectedAttempt: '',
          },
          reviews: [],
          feedback: null,
        }),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Start 45m timer' }));
    await user.click(screen.getByText('Ambiguous prompt'));
    expect(screen.getByRole('button', { name: 'Pause timer' })).toBeInTheDocument();
    expect(screen.queryByText('Scale: 50M links/month.')).not.toBeInTheDocument();

    act(() => renderBridge(makeState()));
    expect(screen.getByRole('button', { name: 'Pause timer' })).toBeInTheDocument();
    expect(screen.queryByText('Scale: 50M links/month.')).not.toBeInTheDocument();

    // Reveal scope, check a self-check item, type follow-up draft on Feedback tab, then visit Guides and return.
    await user.click(screen.getByRole('button', { name: /Reveal requirements/i }));
    expect(screen.getByText('Scale: 50M links/month.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show checklist' }));
    await user.click(screen.getByLabelText(/Scoped top 3–4/i));
    expect(screen.getByText('Pre-review self-check (1/5)')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Feedback/i }));
    await user.type(screen.getByLabelText('Follow-up answers'), 'Keep hot keys in local L1 cache.');

    await user.click(screen.getByText('Guides (1)'));
    expect(screen.getByRole('heading', { name: 'The 45-Minute Interview Roadmap' })).toBeInTheDocument();
    await user.click(screen.getByText('Problems (2)'));

    expect(screen.getByRole('button', { name: 'Pause timer' })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Keep hot keys in local L1 cache.')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Problem' }));
    expect(screen.getByText('Pre-review self-check (1/5)')).toBeInTheDocument();

    // Switching from non-empty a1 -> a2 resets timer, scopeRevealed, and checkedItems while keeping Ambiguous mode.
    act(() =>
      renderBridge(
        makeState({
          selected: {
            ...base.selected!,
            attempts: [
              { id: 'url-shortener-a1', label: 'Attempt 1', customLabel: '' },
              { id: 'url-shortener-a2', label: 'Attempt 2', customLabel: '' },
            ],
            selectedAttempt: 'url-shortener-a2',
          },
        }),
      ),
    );

    expect(screen.getByRole('button', { name: 'Start 45m timer' })).toBeInTheDocument();
    expect(screen.getByText('Pre-review self-check (0/5)')).toBeInTheDocument();
    expect(screen.queryByText('Scale: 50M links/month.')).not.toBeInTheDocument();
  });

  it('calibrates self-check items by target level and opens related concept guides from ProblemView', async () => {
    expect(selfCheckItemsForLevel('Mid-Level')).toHaveLength(5);
    expect(selfCheckItemsForLevel('Senior')).toHaveLength(5);
    expect(selfCheckItemsForLevel('Staff+')).toHaveLength(5);
    expect(selfCheckItemsForLevel('Mid-Level')[4]).not.toEqual(selfCheckItemsForLevel('Senior')[4]);
    expect(selfCheckItemsForLevel('Staff+').join(' ')).not.toMatch(/migration|multi-region/);

    const user = userEvent.setup();
    renderDom(<App />);
    act(() =>
      renderBridge(
        makeState({
          targetLevel: 'Mid-Level',
          guides: [
            {
              id: 'delivery-framework',
              title: 'The 45-Minute Interview Roadmap',
              summary: 'Pace your system design interview.',
              bodyHtml: '<h4>1. Requirements</h4><p>Focus on top capabilities.</p>',
              relatedProblemIds: ['news-feed'],
            },
            {
              id: 'scaling-data',
              title: 'Scaling Reads, Writes & Hot Keys',
              summary: 'Partitioning, caching, and hot-spot mitigation.',
              bodyHtml: '<h4>Sharding</h4><p>Hash by tenant or key.</p>',
              relatedProblemIds: ['url-shortener'],
            },
          ],
        }),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Show checklist' }));
    await user.click(screen.getByLabelText(/Scoped top 3–4/i));
    await user.click(screen.getByLabelText(/Diagram shows end-to-end request & data flow/i));
    expect(screen.getByText('Pre-review self-check (2/5)')).toBeInTheDocument();

    act(() =>
      renderBridge(
        makeState({
          targetLevel: 'Staff+',
          guides: [
            {
              id: 'delivery-framework',
              title: 'The 45-Minute Interview Roadmap',
              summary: 'Pace your system design interview.',
              bodyHtml: '<h4>1. Requirements</h4><p>Focus on top capabilities.</p>',
              relatedProblemIds: ['news-feed'],
            },
            {
              id: 'scaling-data',
              title: 'Scaling Reads, Writes & Hot Keys',
              summary: 'Partitioning, caching, and hot-spot mitigation.',
              bodyHtml: '<h4>Sharding</h4><p>Hash by tenant or key.</p>',
              relatedProblemIds: ['url-shortener'],
            },
          ],
        }),
      ),
    );

    expect(screen.getByText('Pre-review self-check (1/5)')).toBeInTheDocument();
    expect(screen.getByLabelText(/Scoped top 3–4/i)).toBeChecked();
    expect(screen.getByLabelText(/key ambiguity/i)).not.toBeChecked();
    expect(screen.getByLabelText(/ownership boundaries/i)).not.toBeChecked();
    expect(screen.getByLabelText(/simplest viable design against an alternative/i)).not.toBeChecked();
    expect(screen.getByLabelText(/limit impact and recover/i)).not.toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Scaling Reads, Writes & Hot Keys' }));
    expect(screen.getByRole('heading', { name: 'Scaling Reads, Writes & Hot Keys' })).toBeInTheDocument();
  });

  it('shows recency badges and sorts by Most recent when a track has recency ratings', async () => {
    const user = userEvent.setup();
    renderDom(<App />);
    act(() =>
      renderBridge(
        makeState({
          tracks: [
            {
              id: 'microsoft',
              title: 'Microsoft',
              summary: 'Microsoft system design patterns.',
              problemIds: ['url-shortener', 'news-feed'],
              recency: {
                updatedAt: '2026-12-11',
                note: 'Approximate study signal.',
                levels: {
                  'url-shortener': 'low',
                  'news-feed': 'high',
                },
              },
            },
          ],
          problems: [
            {
              id: 'url-shortener',
              title: 'Link Shortening Service',
              difficulty: 'Easy',
              summary: 'Turn long links into short codes.',
              tracks: ['microsoft'],
              reviewed: false,
              verdict: '',
              selected: false,
            },
            {
              id: 'news-feed',
              title: 'Social News Feed',
              difficulty: 'Hard',
              summary: 'Ranked home feed at scale.',
              tracks: ['microsoft'],
              reviewed: false,
              verdict: '',
              selected: false,
            },
          ],
        }),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Change problem' }));
    const sortInput = screen.getByDisplayValue('Default order');
    expect(sortInput).toBeDisabled();

    await user.click(screen.getByDisplayValue('All tracks'));
    await user.click(screen.getByText('Microsoft'));

    expect(sortInput).toBeEnabled();
    expect(screen.getByLabelText('Track recency note')).toHaveTextContent('Approximate study signal.');
    expect(screen.getByLabelText('Recency: Recent')).toBeInTheDocument();
    expect(screen.getByLabelText('Recency: Older')).toBeInTheDocument();

    const beforeSort = screen.getAllByRole('listitem').map((el) => el.textContent);
    expect(beforeSort[0]).toContain('Link Shortening Service');
    expect(beforeSort[1]).toContain('Social News Feed');

    await user.click(sortInput);
    await user.click(screen.getByText('Most recent'));

    const afterSort = screen.getAllByRole('listitem').map((el) => el.textContent);
    expect(afterSort[0]).toContain('Social News Feed');
    expect(afterSort[1]).toContain('Link Shortening Service');
  });

  it('floors root font size at 16px while scaling larger IDE fonts', () => {
    expect(rootFontSizePx(12)).toBe(16);
    expect(rootFontSizePx(13)).toBe(16);
    expect(rootFontSizePx(18)).toBe(20);

    renderDom(<App />);
    act(() => renderBridge(makeState()));
    expect(document.documentElement.style.fontSize).toBe('16px');

    act(() =>
      renderBridge(
        makeState({
          theme: {
            ...makeState().theme,
            fontSize: 18,
          },
        }),
      ),
    );
    expect(document.documentElement.style.fontSize).toBe('20px');
  });

  it('explains disabled sort and feedback controls, resets empty filter states, and announces review status', async () => {
    const user = userEvent.setup();
    renderDom(<App />);
    const base = makeState();
    act(() =>
      renderBridge(
        makeState({
          selected: {
            ...base.selected!,
            attempts: [],
            selectedAttempt: '',
          },
          reviews: [],
          feedback: null,
        }),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Change problem' }));
    const sortInput = screen.getByRole('combobox', { name: 'Sort order' });
    expect(sortInput).toBeDisabled();
    expect(sortInput).toHaveAccessibleDescription('Select a company track to sort by recency');
    const sortDescription = screen.getByText('Select a company track to sort by recency');
    expect(sortDescription).toBeVisible();
    expect(sortInput.compareDocumentPosition(sortDescription) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(sortDescription).toHaveStyle({ fontSize: 'var(--mantine-font-size-xs)' });

    const feedbackButton = screen.getByRole('button', { name: 'Get feedback (Senior)' });
    expect(feedbackButton).toBeDisabled();
    expect(feedbackButton).toHaveAccessibleDescription('Create an attempt to get feedback');

    // Filtering to zero results exposes Reset filters, which restores the list and focuses search.
    const searchInput = screen.getByLabelText('Search problems');
    await user.type(searchInput, 'no-such-problem-xyz');
    expect(screen.getByText('No problems match the current filters.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(searchInput).toHaveValue('');
    expect(searchInput).toHaveFocus();
    expect(screen.getByText('Social News Feed')).toBeInTheDocument();

    // Review cancellation clears status without falsely announcing Feedback ready.
    const startedState = makeState({ running: true });
    act(() => renderBridge(startedState));
    expect(screen.getByRole('status', { name: 'Review status' })).toHaveTextContent(
      'Interviewer is reviewing your design…',
    );
    act(() => renderBridge({ ...startedState, running: false }));
    expect(screen.getByRole('status', { name: 'Review status' })).toHaveTextContent('');

    // Completed review with a newly persisted review announces Feedback ready and switches to the Feedback tab.
    act(() => renderBridge(makeState({ running: true })));
    expect(screen.getByRole('status', { name: 'Review status' })).toHaveTextContent(
      'Interviewer is reviewing your design…',
    );
    const completedReview = {
      ...makeState().reviews[0],
      createdAt: '2026-01-15T10:35:00Z',
    };
    act(() =>
      renderBridge(
        makeState({
          running: false,
          reviews: [completedReview, ...makeState().reviews],
          feedback: completedReview,
        }),
      ),
    );
    expect(screen.getByRole('status', { name: 'Review status' })).toHaveTextContent('Feedback ready');
    expect(screen.getByRole('tab', { name: /Feedback \(2 · Hire\)/i })).toHaveAttribute('aria-selected', 'true');

    // Completed review still announces Feedback ready even when an unrelated error banner is retained.
    act(() =>
      renderBridge(
        makeState({
          running: true,
          error: 'Could not export diagram.',
          reviews: [completedReview, ...makeState().reviews],
          feedback: completedReview,
        }),
      ),
    );
    const secondCompletedReview = {
      ...makeState().reviews[0],
      createdAt: '2026-01-15T10:40:00Z',
    };
    act(() =>
      renderBridge(
        makeState({
          running: false,
          error: 'Could not export diagram.',
          reviews: [secondCompletedReview, completedReview, ...makeState().reviews],
          feedback: secondCompletedReview,
        }),
      ),
    );
    expect(screen.getByRole('status', { name: 'Review status' })).toHaveTextContent('Feedback ready');

    // Switching to another unreviewed attempt clears stale Feedback ready status text.
    act(() =>
      renderBridge(
        makeState({
          selected: {
            ...base.selected!,
            attempts: [
              { id: 'url-shortener-a1', label: 'Attempt 1', customLabel: '' },
              { id: 'url-shortener-a2', label: 'Attempt 2', customLabel: '' },
            ],
            selectedAttempt: 'url-shortener-a2',
          },
          running: false,
          reviews: [],
          feedback: null,
        }),
      ),
    );
    expect(screen.getByRole('status', { name: 'Review status' })).toHaveTextContent('');
  });
});
