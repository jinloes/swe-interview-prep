import { act, render as renderDom, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App, rootFontSizePx } from './App';
import { render as renderBridge } from './bridge';
import { formatClock, phaseForElapsedSeconds } from './InterviewTimer';
import { makeState } from './testState';

describe('App and InterviewTimer', () => {
  const sent: unknown[] = [];

  beforeEach(() => {
    sent.length = 0;
    Element.prototype.scrollIntoView = vi.fn();
    window.designSend = vi.fn((raw: string) => {
      sent.push(JSON.parse(raw));
    });
  });

  it('links to foundations after scope reveal and returns to the hard problem', async () => {
    const user = userEvent.setup();
    const state = makeState();
    const gateway = { ...state.problems[1], id: 'llm-inference-gateway', title: 'LLM Gateway', selected: true };
    const limiter = { ...state.problems[0], id: 'rate-limiter', title: 'Rate Limiter', difficulty: 'Medium', selected: false };
    const selected = state.selected!;
    renderDom(<App />);
    act(() => renderBridge({ ...state, problems: [gateway, limiter], selected: { ...selected, ...gateway } }));
    await user.click(screen.getByText('Ambiguous prompt'));
    expect(screen.queryByText(/Practice first/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Reveal requirements/i }));
    await user.click(screen.getByText('Practice first (1)'));
    expect(screen.getByText(/per-tenant request and token budgets/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Rate Limiter' }));
    expect(sent).toContainEqual({ type: 'selectProblem', id: limiter.id });
    act(() => renderBridge({ ...state, problems: [gateway, limiter], selected: { ...selected, ...limiter } }));
    await user.click(screen.getByRole('button', { name: 'Back to LLM Gateway' }));
    expect(sent).toContainEqual({ type: 'selectProblem', id: gateway.id });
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
});
