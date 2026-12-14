import { act, render as renderDom, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { render as renderBridge } from './bridge';
import type { PageState } from './types';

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
    levels: ['Mid-Level', 'Senior', 'Staff+'],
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

  it('sends quick-start prompts, freeform questions, cancels active requests, and confirms clearing chat', async () => {
    const user = userEvent.setup();
    renderDom(<App />);
    act(() => renderBridge(makeCoachState()));

    await user.click(screen.getByRole('tab', { name: 'Coach' }));
    await user.click(screen.getByRole('button', { name: 'Key patterns & techniques' }));
    expect(sent).toContainEqual(
      expect.objectContaining({
        type: 'askCoach',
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
    await user.click(screen.getByRole('button', { name: 'Scale & traffic' }));
    expect(sent).toContainEqual(
      expect.objectContaining({
        type: 'askClarify',
        id: 'url-shortener',
        message: expect.stringContaining('DAU, read/write QPS'),
      }),
    );

    const clarifyInput = screen.getByLabelText('Ask a clarifying question');
    await user.type(clarifyInput, 'Do links expire?');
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
