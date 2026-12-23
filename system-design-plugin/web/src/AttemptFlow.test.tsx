import { act, render as renderDom, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { render as renderBridge } from './bridge';
import { makeState } from './testState';

describe('Attempts and follow-ups', () => {
  const sent: unknown[] = [];

  beforeEach(() => {
    sent.length = 0;
    Element.prototype.scrollIntoView = vi.fn();
    window.designSend = vi.fn((raw: string) => {
      sent.push(JSON.parse(raw));
    });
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
    await user.click(nameInput);
    await user.paste('Redis + Counter');
    await user.click(screen.getByRole('button', { name: 'Save name' }));
    expect(sent).toContainEqual({ type: 'renameAttempt', id: 'url-shortener-a1', label: 'Redis + Counter' });

    await user.click(screen.getByRole('button', { name: 'Storage' }));
    expect(sent).toContainEqual({ type: 'manageStorage' });
    await user.click(screen.getByRole('button', { name: 'Restore diagram' }));
    expect(sent).toContainEqual({ type: 'recoverDiagram', id: 'url-shortener-a1' });
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByText(/recovery snapshots/)).toBeVisible();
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
    await user.click(followUpBox);
    await user.paste('Pull celebrity posts at read time and merge.');
    await user.click(screen.getByRole('button', { name: 'Submit follow-up answers' }));
    expect(sent).toContainEqual({
      type: 'submitFollowUp',
      id: 'url-shortener-a1',
      answers: 'Pull celebrity posts at read time and merge.',
    });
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
    await user.click(screen.getByLabelText('Follow-up answers'));
    await user.paste('Keep hot keys in local L1 cache.');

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
});
