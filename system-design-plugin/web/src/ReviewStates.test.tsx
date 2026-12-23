import { act, render as renderDom, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { render as renderBridge } from './bridge';
import { selfCheckItemsForLevel } from './practiceLevels';
import { makeState } from './testState';

describe('Review results and guidance', () => {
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
    expect(sent).toContainEqual({ type: 'askFreshCoach', id: 'url-shortener',
      message: expect.stringContaining('two contrasting Senior reference designs') });
    act(() => renderBridge(makeState({ reviews: [], feedback: null })));
    expect(screen.queryByText('Compare two reference designs')).not.toBeInTheDocument();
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
    await user.click(searchInput);
    await user.paste('no-such-problem-xyz');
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
