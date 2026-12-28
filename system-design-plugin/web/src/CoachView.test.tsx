import { act, fireEvent, render as renderDom, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { render as renderBridge } from './bridge';
import type { CoachTurn, PageState } from './types';

function makeCoachState(overrides: Partial<PageState> = {}): PageState {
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
    tracks: [],
    guides: [],
    dimensionSummary: [],
    problems: [
      {
        id: 'url-shortener',
        title: 'Link Shortening Service',
        difficulty: 'Easy',
        summary: 'Turn long links into short codes.',
        tracks: [],
        reviewed: false,
        verdict: '',
        selected: true,
      },
    ],
    selected: {
      id: 'url-shortener',
      title: 'Link Shortening Service',
      difficulty: 'Easy',
      promptHtml: '<p>Design a short-link service.</p>',
      statementHtml: '<p>Design a short-link service.</p>',
      hintsHtml: [],
      hintCount: 3,
      attempts: [{ id: 'url-shortener-a1', label: 'Attempt 1', customLabel: '' }],
      selectedAttempt: 'url-shortener-a1',
    },
    running: false,
    reviews: [],
    feedback: null,
    stale: false,
    error: '',
    coach: {
      running: false,
      messages: [],
      error: '',
    },
    ...overrides,
  };
}

describe('System Design Coach tab', () => {
  const sent: unknown[] = [];

  beforeEach(() => {
    sent.length = 0;
    Element.prototype.scrollIntoView = vi.fn();
    window.designSend = vi.fn((raw: string) => {
      sent.push(JSON.parse(raw));
    });
  });

  describe('Interview opening', () => {
    it('only sends on explicit input and recognizes repeated questions at the shared history limit', async () => {
      const user = userEvent.setup();
      const pair: CoachTurn[] = [
        { role: 'user', mode: 'clarify', text: 'Retention?', html: '' },
        { role: 'assistant', mode: 'clarify', text: '30 days', html: '' },
      ];
      const coaching: CoachTurn[] = [
        { role: 'user', mode: 'coach', text: 'Review', html: '' },
        { role: 'assistant', mode: 'coach', text: 'Coach only', html: '' },
      ];
      const update = (messages: CoachTurn[]) => act(() => renderBridge(makeCoachState({
        coach: { running: false, messages, error: '' },
      })));
      renderDom(<App />);
      const middle = Array(9).fill(coaching).flat();
      update([...pair, ...middle]);
      await user.click(screen.getByText('Ambiguous prompt'));
      const input = screen.getByLabelText('Ask a clarifying question');
      expect(input).toHaveAttribute('maxlength', '4000');
      await user.type(input, 'Retention?{Enter}');
      fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true, isComposing: true });
      expect(sent).toEqual([]);
      fireEvent.keyDown(input, { key: 'Enter', metaKey: true });
      expect(sent).toEqual([{ type: 'askClarify', id: 'url-shortener', message: 'Retention?' }]);
      update([...pair, ...middle]);
      expect(input).toHaveValue('Retention?\n');
      update([...middle, ...pair]);
      expect(input).toHaveValue('');
      expect(screen.getByText('30 days')).toBeVisible();
      await user.click(screen.getByText('Full prompt'));
      await user.click(screen.getByText('Ambiguous prompt'));
      expect(screen.queryByText('30 days')).toBeNull();
      expect(sent).toHaveLength(1);
    });

    it('chooses the short prompt before selection and keeps it when opening another problem', async () => {
      const user = userEvent.setup();
      const state = makeCoachState();
      const selected = { ...state.selected!, statementHtml: '<p>Full requirements</p>' };
      renderDom(<App />);
      act(() => renderBridge({ ...state, selected: null }));
      expect(screen.getByText(state.problems[0].summary)).toBeVisible();
      await user.click(screen.getByText('Ambiguous prompt'));
      expect(screen.queryByText(state.problems[0].summary)).toBeNull();
      expect(sent).toEqual([]);
      await user.click(screen.getByRole('button', { name: 'Surprise me' }));
      expect(sent).toEqual([{ type: 'selectProblem', id: selected.id }]);
      act(() => renderBridge({ ...state, selected }));
      expect(screen.getByText('Design a short-link service.')).toBeVisible();
      expect(screen.queryByText('Full requirements')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Scale & traffic' })).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Reveal requirements & scale' }));
      expect(screen.getByText('Full requirements')).toBeVisible();
      expect(document.activeElement).toHaveTextContent('Full requirements');
      act(() => renderBridge({ ...state, selected: { ...selected, id: 'next-problem' } }));
      expect(screen.queryByText('Full requirements')).toBeNull();
      expect(screen.getByLabelText('Ask a clarifying question')).toBeVisible();
      expect(sent).toHaveLength(1);
    });

    it('keeps saved answers tucked away and preserves the question through cancellation and retry', async () => {
      const user = userEvent.setup();
      const state = makeCoachState();
      const messages = [
        { role: 'user', text: 'Old question', html: '', mode: 'clarify' },
        { role: 'assistant', text: 'Old answer', html: '', mode: 'clarify' },
      ] as const;
      const update = (running: boolean, error = '') => act(() => renderBridge({
        ...state, coach: { running, error, messages: [...messages] },
      }));
      renderDom(<App />);
      update(false);
      await user.click(screen.getByText('Ambiguous prompt'));
      const input = screen.getByLabelText('Ask a clarifying question');
      expect(screen.queryByText('Old answer')).toBeNull();
      await user.click(input);
      await user.paste('Who creates links?');
      await user.click(screen.getByRole('button', { name: 'Question ideas' }));
      expect(sent).toEqual([]);
      await user.click(screen.getByRole('button', { name: 'Functional scope' }));
      update(true);
      expect(input).toBeDisabled();
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      update(false);
      expect(input).toHaveValue('Who creates links?');
      await user.click(input);
      await user.keyboard('{Control>}{Enter}{/Control}');
      update(true);
      update(false, 'Timed out');
      expect(screen.getByRole('alert')).toHaveTextContent('Timed out');
      expect(input).toHaveValue('Who creates links?');
      await user.click(screen.getByRole('button', { name: 'Ask interviewer' }));
      update(false);
      update(true);
      act(() => renderBridge({ ...state, coach: { running: false, error: '', messages: [
        ...messages,
        { role: 'user', text: 'Who creates links?', html: '', mode: 'clarify' },
        { role: 'assistant', text: 'Registered users', html: '', mode: 'clarify' },
      ] } }));
      expect(input).toHaveValue('');
      expect(screen.getByText('Registered users')).toBeVisible();
      expect(screen.queryByText('Old answer')).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Earlier answers (1)' }));
      expect(screen.getByText('Old answer')).toBeVisible();
      expect(sent.slice(1)).toEqual([
        { type: 'cancelCoach' },
        { type: 'askClarify', id: 'url-shortener', message: 'Who creates links?' },
        { type: 'askClarify', id: 'url-shortener', message: 'Who creates links?' },
      ]);
    });
  });

  it('scrolls to the start of the newest reply, even when history rolls over', async () => {
    const user = userEvent.setup();
    const scroll = vi.mocked(Element.prototype.scrollIntoView);
    const exchange = (answer: string): CoachTurn[] => [
      { role: 'user', text: 'Explain caching', html: '' },
      { role: 'assistant', text: answer, html: `<p>${answer}</p>` },
    ];
    const update = (messages: CoachTurn[]) => act(() => renderBridge(makeCoachState({
      coach: { running: false, messages, error: '' },
    })));
    renderDom(<App />);
    update([]);
    await user.click(screen.getByRole('tab', { name: 'Coach' }));
    const history = Array.from({ length: 9 }, () => exchange('Earlier reply')).flat();
    for (const answer of ['First explanation', 'Updated explanation']) {
      scroll.mockClear();
      update([...history, ...exchange(answer)]);
      expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }));
      expect(scroll.mock.contexts.at(-1)).toHaveTextContent(answer);
      update([...history, ...exchange(answer)]);
      expect(scroll).toHaveBeenCalledTimes(1);
    }
  });

  it('asks for a worked tradeoff and a plain-language critique led by the interviewer’s top fixes', async () => {
    const user = userEvent.setup();
    renderDom(<App />);
    act(() => renderBridge(makeCoachState()));
    await user.click(screen.getByRole('tab', { name: 'Coach' }));
    await user.click(screen.getByRole('button', { name: 'Deep-dive tradeoffs' }));
    expect(sent.at(-1)).toMatchObject({
      type: 'askFreshCoach',
      message: expect.stringMatching(/latest review says I have not defended.*explain what each one is.*do the analysis for me.*one request through each option, including a failure.*accept my choice, help me make it stronger.*better option separately.*Which is better here/),
    });
    await user.click(screen.getByRole('button', { name: 'Work out the numbers' }));
    expect(sent.at(-1)).toMatchObject({
      type: 'askFreshCoach',
      message: expect.stringMatching(/Check any I already have.*one step at a time.*what it decides.*10x/),
    });
    await user.click(screen.getByRole('button', { name: 'Critique & level up' }));
    expect(sent.at(-1)).toMatchObject({
      type: 'askFreshCoach',
      message: expect.stringMatching(/^Critique my design.*latest interviewer review.*Senior.*like I'm five.*main reason.*overcomplicated and what to remove.*accept my choice, keep it.*better option separately.*top fixes.*diagrams.*after the fix.*whiteboard.*Work out the estimates.*every other open point.*already fixed.*follow-up question.*ordered list of edits.*no review/),
    });
    act(() => renderBridge(makeCoachState({ coach: { running: true, messages: [], error: '' } })));
    expect(screen.getByText(/writing your critique, then double-checking it/)).toBeVisible();
  });

  it('sends quick-start prompts, freeform questions, cancels active requests, and confirms clearing chat', async () => {
    const user = userEvent.setup();
    renderDom(<App />);
    act(() => renderBridge(makeCoachState()));

    await user.click(screen.getByRole('tab', { name: 'Coach' }));
    await user.click(screen.getByRole('button', { name: 'Key patterns & techniques' }));
    expect(sent).toContainEqual(
      expect.objectContaining({
        type: 'askFreshCoach',
        id: 'url-shortener',
        message: expect.stringContaining('core system design patterns'),
      }),
    );

    const input = screen.getByLabelText('Ask the system design coach');
    await user.type(input, 'Why use consistent hashing here?');
    await user.click(screen.getByRole('button', { name: 'Ask Coach' }));
    expect(sent).toContainEqual({
      type: 'askCoach',
      id: 'url-shortener',
      message: 'Why use consistent hashing here?',
    });

    // Running state announces thinking and allows cancellation.
    act(() =>
      renderBridge(
        makeCoachState({
          coach: { running: true, messages: [], error: '' },
        }),
      ),
    );
    expect(screen.getByRole('status', { name: 'Coach status' })).toHaveTextContent('Coach is thinking…');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(sent).toContainEqual({ type: 'cancelCoach' });

    // Completed exchange renders escaped assistant HTML, announces reply, and supports two-step Clear chat.
    act(() =>
      renderBridge(
        makeCoachState({
          coach: {
            running: false,
            messages: [
              { role: 'user', text: 'Why consistent hashing?', html: '' },
              {
                role: 'assistant',
                text: '## Consistent Hashing\n\n- Minimizes key movement.',
                html: '<h4>Consistent Hashing</h4><ul><li>Minimizes key movement.</li></ul>',
              },
            ],
            error: '',
          },
        }),
      ),
    );
    expect(screen.getByRole('status', { name: 'Coach status' })).toHaveTextContent('Coach replied');
    expect(screen.getByRole('tab', { name: 'Coach (2)' })).toBeInTheDocument();
    expect(screen.getByText('Minimizes key movement.')).toBeVisible();

    expect(screen.queryByRole('button', { name: 'Delivery plan' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'New topic' }));
    expect(screen.getByRole('button', { name: 'Delivery plan' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'New chat' }));
    expect(sent.at(-1)).toEqual({ type: 'newCoach', id: 'url-shortener' });
    act(() => renderBridge(makeCoachState({
      coach: { running: false, error: '', messages: [
        { role: 'user', mode: 'coach', text: 'Old question', html: '', archived: true },
      ] },
    })));
    expect(screen.queryByRole('button', { name: 'New topic' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delivery plan' })).toBeVisible();
    await user.click(screen.getByText(/Earlier coaching messages/));
    expect(screen.getByText(/Old question/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Clear chat' }));
    expect(screen.getByRole('button', { name: 'Keep' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    expect(sent).not.toContainEqual({ type: 'clearCoach', id: 'url-shortener' });

    await user.click(screen.getByRole('button', { name: 'Clear chat' }));
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(sent).toContainEqual({ type: 'clearCoach', id: 'url-shortener' });

    // Clarifying questions live directly on the Problem tab (and auto-open in Ambiguous prompt mode).
    await user.click(screen.getByRole('tab', { name: 'Problem' }));
    await user.click(screen.getByText('Ambiguous prompt'));
    await user.click(screen.getByRole('button', { name: 'Question ideas' }));
    await user.click(screen.getByRole('button', { name: 'Scale & traffic' }));
    expect(sent).toContainEqual(
      expect.objectContaining({
        type: 'askClarify',
        id: 'url-shortener',
        message: expect.stringContaining('DAU, read/write QPS'),
      }),
    );

    const clarifyInput = screen.getByLabelText('Ask a clarifying question');
    await user.click(clarifyInput);
    await user.paste('Do links expire?');
    await user.click(screen.getByRole('button', { name: 'Ask interviewer' }));
    expect(sent).toContainEqual({
      type: 'askClarify',
      id: 'url-shortener',
      message: 'Do links expire?',
    });

    // Clarifying replies appear inline on the Problem tab without inflating the Coach tab count.
    act(() =>
      renderBridge(
        makeCoachState({
          coach: {
            running: false,
            messages: [
              { role: 'user', text: 'Do links expire?', html: '', mode: 'clarify' },
              {
                role: 'assistant',
                text: 'Optional TTL up to 5 years.',
                html: '<p>Optional TTL up to 5 years.</p>',
                mode: 'clarify',
              },
            ],
            error: '',
          },
        }),
      ),
    );
    expect(screen.getByText('Optional TTL up to 5 years.')).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Coach' })).toBeInTheDocument();
  });
});
