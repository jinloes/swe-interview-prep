import { act, render as renderDom, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { render as renderBridge } from './bridge';
import { discussionQuestion, priorityGap } from './reviewGap';
import type { Feedback, PageState } from './types';

function makeReview(overrides: Partial<Feedback>): Feedback {
  return {
    parsed: true,
    verdict: 'Hire',
    summary: 'Improved partitioning and capacity math.',
    dimensions: [
      { name: 'Capacity estimates', score: 2, strengths: ['QPS estimated'], gaps: ['Storage missed'] },
      { name: 'High-level architecture', score: 4, strengths: ['Clean flow'], gaps: [] },
      { name: 'Reliability and tradeoffs', score: 2, strengths: [], gaps: ['Single region'] },
    ],
    followUpQuestions: ['How do you fail over?'],
    missedExpectations: [],
    raw: '',
    model: 'gpt-test',
    createdAt: '2026-02-01T12:00:00Z',
    level: 'Senior',
    round: 'follow-up',
    followUpAnswers: 'Use active-passive failover.',
    stale: false,
    ...overrides,
  };
}

function makeCoachingState(overrides: Partial<PageState> = {}): PageState {
  const latest = makeReview({});
  const unparsedMiddle = makeReview({
    parsed: false,
    verdict: '',
    dimensions: [],
    raw: 'unparsed retry output',
    createdAt: '2026-02-01T11:30:00Z',
  });
  const initial = makeReview({
    verdict: 'Lean hire',
    round: 'initial',
    followUpAnswers: '',
    createdAt: '2026-02-01T11:00:00Z',
    dimensions: [
      { name: 'Capacity estimates', score: 3, strengths: ['Solid math'], gaps: [] },
      { name: 'High-level architecture', score: 3, strengths: ['Good boxes'], gaps: ['Cache missing'] },
      { name: 'Reliability and tradeoffs', score: 2, strengths: [], gaps: ['Single point of failure'] },
    ],
  });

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
    guides: [
      {
        id: 'delivery-framework',
        title: 'The 45-Minute Interview Roadmap',
        summary: 'Pace your system design interview.',
        bodyHtml: '<p>Roadmap body.</p>',
        relatedProblemIds: ['url-shortener'],
      },
      {
        id: 'numbers-that-matter',
        title: 'Back-of-the-Envelope Numbers',
        summary: 'Latency, QPS, storage, and bandwidth estimation.',
        bodyHtml: '<p>Numbers body.</p>',
        relatedProblemIds: ['url-shortener'],
      },
      {
        id: 'reliability-patterns',
        title: 'Reliability, Retries & Degradation',
        summary: 'Timeouts, idempotency, circuit breakers, and failover.',
        bodyHtml: '<p>Reliability body.</p>',
        relatedProblemIds: ['url-shortener'],
      },
    ],
    dimensionSummary: [
      {
        name: 'Capacity estimates',
        averageScore: 2.0,
        reviewedCount: 1,
        guideId: 'numbers-that-matter',
        guideTitle: 'Back-of-the-Envelope Numbers',
      },
      {
        name: 'High-level architecture',
        averageScore: 4.0,
        reviewedCount: 1,
        guideId: 'delivery-framework',
        guideTitle: 'The 45-Minute Interview Roadmap',
      },
    ],
    problems: [
      {
        id: 'url-shortener',
        title: 'Link Shortening Service',
        difficulty: 'Easy',
        summary: 'Turn long links into short codes.',
        tracks: [],
        reviewed: true,
        verdict: 'Hire',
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
    reviews: [latest, unparsedMiddle, initial],
    feedback: latest,
    stale: false,
    error: '',
    ...overrides,
  };
}

describe('ReadinessPanel and FeedbackView coaching loop', () => {
  beforeEach(() => {
    window.designSend = vi.fn();
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('keeps legacy Staff reviews separate from the Senior Staff target and uses labels in Coach', async () => {
    const user = userEvent.setup();
    const review = makeReview({ level: 'Staff+' });
    const state = makeCoachingState({ targetLevel: 'Staff+', reviews: [review], feedback: review });
    renderDom(<App />);
    act(() => renderBridge(state));
    const selector = screen.getByRole('combobox', { name: 'Target level' });
    expect(selector).toHaveValue('Staff');
    expect(screen.getByText(/^Staff · Reviewed/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Get feedback (Staff)' })).toBeVisible();
    await user.click(screen.getByRole('tab', { name: 'Coach' }));
    const critique = screen.getByRole('button', { name: 'Critique & level up' });
    await user.click(critique);
    expect(window.designSend).toHaveBeenLastCalledWith(expect.stringContaining('at the Staff bar'));
    await user.click(selector);
    await user.click(screen.getByText('Senior Staff'));
    expect(window.designSend).toHaveBeenCalledWith(JSON.stringify({ type: 'selectLevel', level: 'Senior Staff' }));
    act(() => renderBridge({ ...state, targetLevel: 'Senior Staff' }));
    await user.click(critique);
    expect(window.designSend).toHaveBeenLastCalledWith(expect.stringContaining('at the Senior Staff bar'));
    await user.click(screen.getByRole('tab', { name: /Feedback/ }));
    expect(screen.getByText(/Switch to Staff to continue .* at Senior Staff\./)).toBeVisible();
    expect(screen.queryByLabelText('Follow-up answers')).toBeNull();
    expect(screen.queryByText(/Staff\+/)).toBeNull();
    await user.click(screen.getByRole('tab', { name: 'Problem' }));
    await user.click(screen.getByRole('button', { name: 'Show checklist' }));
    expect(screen.getByText('Pre-review self-check (0/5)')).toBeVisible();
    expect(screen.getByLabelText(/adopt the change independently/)).toBeVisible();
    await user.click(selector);
    await user.click(screen.getByText('Staff', { selector: '[role="option"] span' }));
    expect(window.designSend).toHaveBeenCalledWith(JSON.stringify({ type: 'selectLevel', level: 'Staff+' }));
  });

  it('prioritizes actionable evidence, never optional improvements, and bounds quoted text', () => {
    const review = makeReview({});
    expect(priorityGap(review)).toMatchObject({ text: 'Storage missed', severity: 'Below target' });
    review.dimensions[0].gaps = ['Optional: Add diagrams', ' Important: Check skew'];
    expect(priorityGap(review)?.text).toBe('Check skew');
    review.dimensions[2].gaps = ['BLOCKER: Lost writes', 'Blocker: Lost reads'];
    expect(priorityGap(review)).toEqual({
      dimension: 'Reliability and tradeoffs', severity: 'Blocker', text: 'Lost writes',
    });
    review.dimensions[0].gaps = ['Optional: Add diagrams'];
    review.dimensions[2].gaps = ['Important:  ', '  '];
    expect(priorityGap(review)).toBeUndefined();
    expect(discussionQuestion({ dimension: 'Capacity', severity: 'Important', text: 'x'.repeat(4500) }).length)
      .toBeLessThan(4000);
  });

  it('puts the question before the rubric, keeps both drafts and sends only on request', async () => {
    const user = userEvent.setup();
    const state = makeCoachingState();
    const review = state.reviews[0];
    review.nextSteps = ['Replay a failed write', 'Measure recovery time'];
    review.dimensions[2].gaps = ['Blocker: Lost writes'];
    renderDom(<App />);
    act(() => renderBridge(state));
    const feedback = screen.getByRole('tab', { name: /Feedback/ });
    await user.click(feedback);
    const answer = screen.getByLabelText('Follow-up answers');
    expect(answer.compareDocumentPosition(screen.getByRole('table')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('Replay a failed write')).toBeVisible();
    expect(screen.getByText('Measure recovery time')).toBeVisible();
    await user.type(answer, 'Retry safely');
    await user.click(screen.getByRole('button', { name: 'Discuss in Coach' }));
    const input = screen.getByLabelText('Ask the system design coach');
    expect(input).toHaveFocus();
    expect(input.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'instant' });
    expect(input).toHaveDisplayValue(/Reliability and tradeoffs: Lost writes/);
    await user.clear(input);
    await user.click(screen.getByRole('button', { name: 'Draft a question' }));
    expect(input).toHaveDisplayValue(/Lost writes/);
    await user.clear(input);
    await user.click(input);
    await user.paste('What about retries?');
    await user.click(feedback);
    expect(answer).toHaveValue('Retry safely');
    await user.click(screen.getByRole('button', { name: 'Discuss in Coach' }));
    expect(input).toHaveValue('What about retries?');
    expect(window.designSend).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Ask Coach' }));
    expect(window.designSend).toHaveBeenCalledWith(JSON.stringify({
      type: 'askCoach', id: 'url-shortener', message: 'What about retries?',
    }));
    const running = { running: true, error: '', messages: [] };
    act(() => renderBridge({ ...state, coach: running }));
    act(() => renderBridge({ ...state, coach: { ...running, running: false, error: 'Timeout' } }));
    expect(input).toHaveValue('What about retries?');
    await user.click(screen.getByRole('button', { name: 'Ask Coach' }));
    act(() => renderBridge({ ...state, coach: running }));
    act(() => renderBridge({ ...state, coach: { running: false, error: '', messages: [
      { role: 'user', text: 'What about retries?', html: '' },
      { role: 'assistant', text: 'Use a request ID.', html: '' },
    ] } }));
    expect(input).toHaveValue('');
  });

  it('does not offer discussion for stale, mismatched, unparsed, busy or earlier reviews', async () => {
    const user = userEvent.setup();
    renderDom(<App />);
    act(() => renderBridge(makeCoachingState()));
    await user.click(screen.getByRole('tab', { name: /Feedback/ }));
    const discuss = () => screen.queryByRole('button', { name: 'Discuss in Coach' });
    for (const overrides of [{ stale: true }, { level: 'Staff+' }, { parsed: false }]) {
      act(() => renderBridge(makeCoachingState({ reviews: [makeReview(overrides)] })));
      expect(discuss()).toBeNull();
    }
    act(() => renderBridge(makeCoachingState({ running: true })));
    expect(discuss()).toBeNull();
    act(() => renderBridge(makeCoachingState()));
    expect(discuss()).toBeVisible();
    await user.click(screen.getByRole('combobox', { name: 'Review history' }));
    await user.click(screen.getByText('Review 1 — Lean hire'));
    expect(screen.getByText('Viewing an earlier review of this attempt.')).toBeVisible();
    expect(discuss()).toBeNull();
    expect(screen.queryByLabelText('Follow-up answers')).toBeNull();
  });

  it('hides ReadinessPanel when no dimensions are reviewed and jumps to targeted guide for weak dimensions', async () => {
    const user = userEvent.setup();
    renderDom(<App />);

    act(() =>
      renderBridge(
        makeCoachingState({
          dimensionSummary: [
            {
              name: 'Capacity estimates',
              averageScore: 0,
              reviewedCount: 0,
              guideId: 'numbers-that-matter',
              guideTitle: 'Back-of-the-Envelope Numbers',
            },
          ],
        }),
      ),
    );
    expect(screen.queryByRole('button', { name: 'Rubric readiness' })).not.toBeInTheDocument();

    act(() => renderBridge(makeCoachingState()));
    const toggle = screen.getByRole('button', { name: 'Rubric readiness' });
    expect(screen.getByText('1 focus area below 3.0')).toBeInTheDocument();
    await user.click(toggle);

    expect(screen.getByText('2.0 / 4')).toBeInTheDocument();
    expect(screen.getByText('4.0 / 4')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Study: The 45-Minute Interview Roadmap' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Study: Back-of-the-Envelope Numbers' }));
    expect(screen.getByRole('heading', { name: 'Back-of-the-Envelope Numbers' })).toBeInTheDocument();

    // Selecting another guide inside GuideView and then clicking Study again while already on Guides updates active guide.
    await user.click(screen.getByRole('button', { name: /The 45-Minute Interview Roadmap/i }));
    expect(screen.getByRole('heading', { name: 'The 45-Minute Interview Roadmap' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Study: Back-of-the-Envelope Numbers' }));
    expect(screen.getByRole('heading', { name: 'Back-of-the-Envelope Numbers' })).toBeInTheDocument();
  });

  it('renders verdict progression, +1/-1 score deltas across reviews, and weak-dimension Study guide links', async () => {
    const user = userEvent.setup();
    renderDom(<App />);
    act(() => renderBridge(makeCoachingState()));

    await user.click(screen.getByRole('tab', { name: /Feedback/i }));
    expect(screen.getByLabelText('Verdict progression')).toHaveTextContent('Lean hire → Hire');
    expect(screen.getByText('+1')).toBeInTheDocument();
    expect(screen.getByText('-1')).toBeInTheDocument();

    const studyButtons = screen.getAllByRole('button', { name: /^Study guide: .+/ });
    expect(studyButtons).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: /Study guide: Reliability/i }));
    expect(screen.getByRole('heading', { name: 'Reliability, Retries & Degradation' })).toBeInTheDocument();
  });
});
