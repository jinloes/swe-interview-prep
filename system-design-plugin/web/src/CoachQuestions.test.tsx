import { act, fireEvent, render as renderDom, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { render as renderBridge } from './bridge';
import { compose, EXPLAIN, lineFor, linesIn, parse, passageOf, SIMPLER, threadsOf } from './coachQuestions';
import { makeState } from './testState';
import type { CoachState, CoachTurn, QuestionsState } from './types';

const SLICE = 'The scheduler takes a slice, then jumps.';
const REPLY = `<h3>Fix 1</h3><p>Be fair before Kafka.</p><ul><li>${SLICE}</li><li>Permits expire.</li></ul>`
  + '<table><tbody><tr><td>#6 hung worker</td><td>Nobody notices.</td></tr></tbody></table>';
const idle: QuestionsState = { running: false, messages: [], pending: '', error: '' };
const pair = (question: string, answer: string, archived = false): CoachTurn[] => [
  { role: 'user', text: question, html: '', archived },
  { role: 'assistant', text: answer, html: `<p>${answer}</p>`, archived },
];
const critique: CoachTurn[] = [
  { role: 'user', text: 'Critique', html: '' },
  { role: 'assistant', text: 'Fix 1', html: REPLY },
];

describe('question threads', () => {
  it('round-trips a passage and groups follow-ups under it, newest thread first', () => {
    expect(parse(compose('one\n\ntwo', 'Why?'))).toEqual({ passage: 'one\n\ntwo', question: 'Why?' });
    expect(parse('Why?')).toEqual({ passage: '', question: 'Why?' });
    expect(parse('> only a quote')).toEqual({ passage: 'only a quote', question: '' });

    const threads = threadsOf({
      ...idle,
      messages: [
        ...pair('> old\n\nWhy?', 'Archived', true),
        ...pair('> slice\n\nWhy?', 'A turn.'),
        ...pair('What is a lease?', 'A timer.'),
      ],
      pending: compose('slice', SIMPLER),
    });
    expect(threads.map(({ key, turns, pending }) => [key, turns.length, pending])).toEqual([
      ['slice', 1, SIMPLER],
      ['What is a lease?', 1, ''],
    ]);
  });

  it('finds the line for a bullet, a table row, a diagram and a selection across lines', () => {
    const host = document.createElement('div');
    host.innerHTML = `<div class="statement">${REPLY}<figure class="diagram"><div></div><details><pre data-diagram="mermaid">A-->B</pre></details></figure><pre>key</pre></div>`;
    const lines = linesIn(host);
    expect(lines.map(passageOf)).toEqual([
      'Be fair before Kafka.', SLICE, 'Permits expire.', '#6 hung worker | Nobody notices.', 'Diagram:\nA-->B', 'key',
    ]);
    expect(lineFor(lines, 'takes a slice')).toBe(lines[1]);
    expect(lineFor(lines, 'then jumps.\nPermits expire.')).toBe(lines[2]);
    expect(lineFor(lines, `${SLICE}\nPermits`)).toBe(lines[1]);
    expect(lineFor(lines, 'Diagram:\nA-->B')).toBe(lines[4]);
    expect(lineFor(lines, 'something else')).toBeUndefined();
    expect(lineFor(lines, '')).toBeUndefined();
  });
});

describe.each([['beside', true], ['beneath', false]] as const)('asking about a reply, answers %s it', (_name, wide) => {
  const user = userEvent.setup();
  const sent: unknown[] = [];
  const matchMedia = window.matchMedia;
  const push = (questions: Partial<QuestionsState> = {}, coach: Partial<CoachState> = {}) => act(() => renderBridge(makeState({
    coach: { running: false, error: '', messages: critique, ...coach, questions: { ...idle, ...questions } },
  })));
  const openCoach = async (questions: Partial<QuestionsState> = {}) => {
    renderDom(<App />);
    push(questions);
    await user.click(screen.getByRole('tab', { name: /^Coach/ }));
  };
  // jsdom has no layout, so give each line its own 20px row.
  const point = (text: string) => {
    const lines = linesIn(document.querySelector('.coach-lines')!);
    lines.forEach((line, index) => {
      line.getBoundingClientRect = () => new DOMRect(0, index * 20 + 5, 100, 10);
    });
    const y = lines.findIndex((line) => line.textContent!.includes(text)) * 20 + 10;
    fireEvent.pointerMove(document.querySelector('.coach-lines')!, { clientY: y });
  };
  const box = () => screen.getByLabelText('Ask the system design coach');

  beforeEach(() => {
    sent.length = 0;
    window.designSend = (raw) => sent.push(JSON.parse(raw));
    window.matchMedia = (query) => ({ ...matchMedia(query), matches: query.includes('min-width') && wide });
    Element.prototype.scrollIntoView = vi.fn();
    window.getSelection()?.removeAllRanges();
  });
  afterEach(() => {
    window.matchMedia = matchMedia;
  });

  it('explains a line in one click, marks it, and shows the answer in place', async () => {
    await openCoach();
    expect(screen.queryByText('Your questions') !== null).toBe(wide);
    point('takes a slice');
    await user.click(screen.getByRole('button', { name: 'Explain' }));
    const message = compose(SLICE, EXPLAIN);
    expect(sent).toEqual([expect.objectContaining({ type: 'askQuestion', message })]);

    push({ running: true, pending: message });
    expect(screen.getByText('Explaining…')).toBeVisible();
    expect(screen.getByText(SLICE, { selector: 'li' })).toHaveClass('coach-asked');
    point('Permits expire');
    expect(screen.getByRole('button', { name: 'Explain' })).toBeDisabled();

    push({ messages: pair(message, 'A small turn.') });
    const answer = screen.getByText('A small turn.');
    expect(answer.closest('.coach-slot') === null).toBe(wide);
    if (!wide) expect(screen.getByText(SLICE, { selector: 'li' }).nextElementSibling).toContainElement(answer);
    expect(screen.getByRole('status', { name: 'Coach status' })).toHaveTextContent('Answer ready');
    point('takes a slice');
    await user.click(screen.getByRole('button', { name: 'Show answer' }));
    expect(sent).toHaveLength(1);
  });

  it('keeps a failed question with its line to retry or remove', async () => {
    const message = compose('Permits expire.', EXPLAIN);
    await openCoach({ pending: message, error: 'Timed out' });
    expect(screen.getByRole('alert')).toHaveTextContent('No answer: Timed out');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(sent.at(-1)).toEqual(expect.objectContaining({ type: 'askQuestion', message }));
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(sent.at(-1)).toEqual({ type: 'dismissQuestion' });
    push({ pending: message });
    expect(screen.getByText('Stopped before an answer.')).toBeVisible();
  });

  it('sends typed questions and follow-ups without touching the critique', async () => {
    await openCoach({ messages: pair(compose(SLICE, EXPLAIN), 'A small turn.') });
    await user.click(box());
    await user.paste('What is a lease?');
    await user.click(screen.getByRole('button', { name: 'Ask' }));
    expect(sent.at(-1)).toEqual(expect.objectContaining({ type: 'askQuestion', message: 'What is a lease?' }));
    expect(box()).toHaveValue('');

    await user.click(screen.getByRole('button', { name: 'Explain more simply' }));
    expect(sent.at(-1)).toEqual(expect.objectContaining({ message: compose(SLICE, SIMPLER) }));
    await user.click(screen.getByRole('button', { name: 'Ask a follow-up' }));
    expect(box()).toHaveFocus();
    await user.paste('How big?');
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(sent.at(-1)).toEqual(expect.objectContaining({ message: compose(SLICE, 'How big?') }));
    expect(sent).not.toContainEqual(expect.objectContaining({ type: 'askCoach' }));
  });

  it('works from the keyboard and narrows to a selection', async () => {
    await openCoach();
    const reply = screen.getByRole('group', { name: /^Coach reply/ });
    act(() => reply.focus());
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(sent.at(-1)).toEqual(expect.objectContaining({ message: compose(SLICE, EXPLAIN) }));

    const text = within(reply).getByText(SLICE, { selector: 'li' }).firstChild!;
    window.getSelection()!.setBaseAndExtent(text, 14, text, 27);
    fireEvent.mouseUp(document);
    await user.click(await screen.findByRole('button', { name: 'Explain selection' }));
    expect(sent.at(-1)).toEqual(expect.objectContaining({ message: compose('takes a slice', EXPLAIN) }));
  });

  it('hides the button when the pointer leaves and links the quote back to its line', async () => {
    await openCoach({ messages: pair(compose(SLICE, EXPLAIN), 'A small turn.') });
    point('Permits expire');
    fireEvent.pointerLeave(document.querySelector('.coach-lines')!);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Explain' })).toBeNull());
    if (wide) {
      await user.click(screen.getByTitle('Show this line in the reply'));
      expect(screen.getByText(SLICE, { selector: 'li' })).toHaveClass('coach-line');
    } else {
      await user.click(screen.getByRole('button', { name: 'Hide' }));
      expect(screen.queryByText('A small turn.')).toBeNull();
      point('takes a slice');
      await user.click(screen.getByRole('button', { name: 'Show answer' }));
      expect(screen.getByText('A small turn.')).toBeVisible();
    }
  });
});

it('names a shortcut instead of repeating its prompt', async () => {
  const user = userEvent.setup();
  const sent: { message?: string }[] = [];
  window.designSend = (raw) => sent.push(JSON.parse(raw));
  Element.prototype.scrollIntoView = vi.fn();
  renderDom(<App />);
  act(() => renderBridge(makeState({ coach: { running: false, error: '', messages: [] } })));
  await user.click(screen.getByRole('tab', { name: /^Coach/ }));
  await user.click(screen.getByRole('button', { name: 'Critique & level up' }));
  const text = sent.at(-1)!.message!;
  act(() => renderBridge(makeState({ targetLevel: 'Staff+', coach: { running: false, error: '', messages: [
    { role: 'user', text, html: '' }, critique[1],
  ] } })));
  expect(screen.getByText('Critique & level up')).toBeVisible();
  expect(screen.queryByText(text)).toBeNull();
});
