import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Paper,
  Stack,
  Text,
  Textarea,
  VisuallyHidden,
} from '@mantine/core';
import { send } from './bridge';
import { DiagramHtml } from './DiagramHtml';
import { SectionLabel } from './ProblemView';
import { discussionQuestion, type ReviewGap } from './reviewGap';
import type { CoachState } from './types';

const EMPTY_COACH: CoachState = {
  running: false,
  messages: [],
  error: '',
};

type QuickPrompt = {
  label: string;
  prompt: string;
};

function quickPrompts(hasAttempt: boolean, targetLevel: string): QuickPrompt[] {
  return [
    {
      label: 'Delivery plan',
      prompt:
        'Walk me through a concise 45-minute delivery plan for this problem: functional & non-functional requirements, core entities, key APIs, high-level architecture, and the top 2–3 deep dives.',
    },
    {
      label: 'Key patterns & techniques',
      prompt:
        'What are the 2–3 core system design patterns and technologies that unlock this problem? Explain when to reach for each and what problem it solves.',
    },
    {
      label: 'Deep-dive tradeoffs',
      prompt:
        'Pick the most important design tradeoff here. Trace one request through two alternatives, including a failure. Which would you choose, what does it cost, and what would change your choice?',
    },
    hasAttempt
      ? {
          label: 'Critique & level up',
          prompt: `Critique my design and help me level it up, using my latest interviewer review at the ${targetLevel} bar. Explain it like I'm five. Start with the main reason for my verdict and which scores are holding me back. Then teach me the interviewer's top fixes one at a time, with diagrams of what goes wrong today and after the fix, what to draw on my whiteboard and what to say. Cover every other open point briefly and tell me what I have already fixed. Then answer the interviewer's follow-up question and finish with an ordered list of edits. If there is no review yet, critique the design independently.`,
        }
      : {
          label: `What ${targetLevel} looks like`,
          prompt: `What separates an average answer from a strong ${targetLevel} answer on this problem? Highlight the specific techniques and tradeoffs interviewers look for.`,
        },
  ];
}

export function CoachView({
  gap,
  draftRequested,
  onDraftHandled,
  problemId,
  targetLevel,
  hasAttempt,
  reviewed,
  feedbackRunning,
  coach = EMPTY_COACH,
}: {
  gap?: ReviewGap;
  draftRequested: boolean;
  onDraftHandled: () => void;
  problemId: string;
  targetLevel: string;
  hasAttempt: boolean;
  reviewed?: boolean;
  feedbackRunning: boolean;
  coach?: CoachState;
}) {
  const [draft, setDraft] = useState('');
  const composer = useRef<HTMLTextAreaElement>(null);
  const [focusDraft, setFocusDraft] = useState(false);
  const pendingDraft = useRef<{ text: string; history: CoachState['messages'] } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [liveStatus, setLiveStatus] = useState(() => (coach.running ? 'Coach is thinking…' : ''));
  const coachMessages = coach.messages.filter((turn) => turn.mode !== 'clarify' && !turn.archived);
  const archived = coach.messages.filter((turn) => turn.archived && turn.mode !== 'clarify');
  const prevRunningRef = useRef(coach.running);
  const prevAssistantCountRef = useRef(coachMessages.filter((m) => m.role === 'assistant').length);
  const clearButtonRef = useRef<HTMLButtonElement | null>(null);
  const keepButtonRef = useRef<HTMLButtonElement | null>(null);
  const replyRef = useRef<HTMLDivElement>(null);
  const latestTurn = coachMessages.at(-1);

  const busy = coach.running || feedbackRunning;
  const canClear = coachMessages.length + archived.length > 0 && !coach.running;
  const assistantCount = coachMessages.filter((m) => m.role === 'assistant').length;

  const suggestedQuestion = gap && !busy ? discussionQuestion(gap) : '';
  const draftQuestion = () => {
    setDraft((current) => current || suggestedQuestion);
    setFocusDraft(true);
  };

  useLayoutEffect(() => {
    if (draftRequested) {
      if (suggestedQuestion) draftQuestion();
      onDraftHandled();
    } else if (focusDraft) {
      composer.current?.focus({ preventScroll: true });
      composer.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
      setFocusDraft(false);
    }
  }, [draftRequested, suggestedQuestion, onDraftHandled, focusDraft]);

  useEffect(() => {
    // History includes a question and reply only after a successful exchange.
    if (!coach.running && pendingDraft.current) {
      const { text, history } = pendingDraft.current;
      const question = coachMessages.at(-2);
      const changed = history.length !== coachMessages.length ||
        history.some((turn, index) => turn.text !== coachMessages[index].text);
      if (prevRunningRef.current || coach.error || changed) pendingDraft.current = null;
      if (!coach.error && changed && question?.role === 'user' && question.text === text.trim()
        && coachMessages.at(-1)?.role === 'assistant') {
        setDraft((current) => current === text ? '' : current);
      }
    }
    if (coach.running) {
      setLiveStatus('Coach is thinking…');
    } else if (prevRunningRef.current && assistantCount > prevAssistantCountRef.current) {
      setLiveStatus('Coach replied');
    } else if (prevRunningRef.current) {
      setLiveStatus('');
    }
    prevRunningRef.current = coach.running;
    prevAssistantCountRef.current = assistantCount;
  }, [coach.running, coach.error, coach.messages, assistantCount]);

  useEffect(() => {
    if (!canClear && confirmClear) {
      setConfirmClear(false);
    }
  }, [canClear, confirmClear]);

  useEffect(() => {
    if (confirmClear) {
      keepButtonRef.current?.focus();
    }
  }, [confirmClear]);

  useEffect(() => {
    if (latestTurn?.role !== 'assistant') {
      return;
    }
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    replyRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    // At the history limit a new exchange replaces an older one without changing the count.
  }, [coachMessages.length, latestTurn?.role, latestTurn?.text]);

  const submit = (shortcut?: string) => {
    const message = shortcut ?? draft;
    const trimmed = message.trim();
    if (trimmed === '' || busy) {
      return;
    }
    pendingDraft.current = shortcut ? null : { text: draft, history: coachMessages };
    send({ type: shortcut ? 'askFreshCoach' : 'askCoach', id: problemId, message: trimmed });
  };

  const prompts = quickPrompts(hasAttempt, targetLevel);
  if (hasAttempt && reviewed) {
    prompts.push({
      label: 'Compare two reference designs',
      prompt: `Give two contrasting ${targetLevel} reference designs for this problem that satisfy the same requirements. For each, trace the critical path, data model, scaling limit and failure recovery. Compare costs and tradeoffs, explain when to choose each, and contrast them with my attempt.`,
    });
  }

  return (
    <Stack gap="sm">
      <Paper withBorder p="sm">
        <Stack gap="xs">
          <Group justify="space-between" align="center" gap="xs" wrap="wrap">
            <Group gap={6} align="center">
              <SectionLabel>System Design Coach</SectionLabel>
              <Badge size="xs" variant="light">
                {targetLevel}
              </Badge>
            </Group>
            {coachMessages.length > 0 && !confirmClear && (
              <Button size="compact-xs" variant="light" disabled={busy}
                onClick={() => send({ type: 'newCoach', id: problemId })}>
                New chat
              </Button>
            )}
            {canClear && !confirmClear && (
              <Button
                ref={clearButtonRef}
                className="practice-danger"
                size="compact-xs"
                variant="subtle"
                color="red"
                onClick={() => setConfirmClear(true)}
              >
                Clear chat
              </Button>
            )}
          </Group>

          <Text size="xs" c="dimmed">
            {hasAttempt
              ? 'Ask about patterns, tradeoffs, or better techniques—your current diagram, notes, and latest feedback are included automatically.'
              : 'Study this problem’s delivery plan, core patterns, and tradeoffs before or during an attempt.'}
          </Text>

          {confirmClear && canClear && (
            <Alert color="red" title="Clear coaching conversation?">
              Delete current and archived Coach messages for this {hasAttempt ? 'attempt' : 'problem'}? Clarifications and reviews will stay.
              <Group gap="xs">
                <Button
                  size="compact-xs"
                  className="practice-danger"
                  color="red"
                  onClick={() => {
                    setConfirmClear(false);
                    send({ type: 'clearCoach', id: problemId });
                  }}
                >
                  Clear
                </Button>
                <Button
                  ref={keepButtonRef}
                  size="compact-xs"
                  variant="subtle"
                  onClick={() => {
                    setConfirmClear(false);
                    clearButtonRef.current?.focus();
                  }}
                >
                  Keep
                </Button>
              </Group>
            </Alert>
          )}

          <Group gap={6} wrap="wrap">
            {prompts.map((item) => (
              <Button
                key={item.label}
                size="compact-xs"
                variant="light"
                disabled={busy}
                onClick={() => submit(item.prompt)}
              >
                {item.label}
              </Button>
            ))}
          </Group>
        </Stack>
      </Paper>

      {coach.error !== '' && (
        <Alert color="red" title="Coach error" style={{ whiteSpace: 'pre-wrap' }}>
          {coach.error}
        </Alert>
      )}

      {archived.length > 0 && (
        <details>
          <summary>Earlier coaching messages (not sent to Coach)</summary>
          {archived.map((turn, index) => (
            <Text key={index} size="sm" style={{ whiteSpace: 'pre-wrap' }}>
              <strong>{turn.role === 'assistant' ? 'Coach' : 'You'}: </strong>{turn.text}
            </Text>
          ))}
        </details>
      )}
      {coachMessages.length > 0 && (
        <Stack gap="xs" aria-label="Coach conversation">
          {coachMessages.map((turn, index) => (
            <Paper
              key={`${index}:${turn.role}`}
              ref={index === coachMessages.length - 1 && turn.role === 'assistant' ? replyRef : undefined}
              withBorder
              p="sm"
            >
              <Stack gap={4}>
                <Text size="xs" fw={700} c={turn.role === 'assistant' ? 'var(--practice-action)' : 'dimmed'}>
                  {turn.role === 'assistant' ? 'Coach' : 'You'}
                </Text>
                {turn.role === 'assistant' && turn.html !== '' ? (
                  <DiagramHtml className="statement" html={turn.html} />
                ) : (
                  <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                    {turn.text}
                  </Text>
                )}
              </Stack>
            </Paper>
          ))}
        </Stack>
      )}

      <Stack gap="xs">
        {gap && (
          <Stack gap={4} className="review-focus">
            <Text fw={600}>Latest review: {gap.dimension}</Text>
            {draft.startsWith(suggestedQuestion) ? (
              <Text size="xs" c="dimmed">Edit the question below or send it as written. Coach won’t grade it.</Text>
            ) : (
              <Text className="review-copy" dir="auto">{gap.text}</Text>
            )}
            {!draft && (
              <Button size="xs" variant="light" w="fit-content" onClick={draftQuestion}>
                Draft a question
              </Button>
            )}
          </Stack>
        )}
        <Textarea
          ref={composer}
          className="coach-question"
          aria-label="Ask the system design coach"
          size="xs"
          rows={draft.length > 120 ? 7 : 3}
          maxLength={4000}
          placeholder="Ask about a technique, pattern, scaling bottleneck, or tradeoff (e.g. 'Why use CDC/outbox here instead of dual writes?')…"
          description="⌘/Ctrl+Enter to send"
          value={draft}
          disabled={busy}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
              event.preventDefault();
              submit();
            }
          }}
        />
        <Group gap="xs">
          {coach.running ? (
            <>
              <Loader size="xs" />
              <Text size="sm">Coach is thinking…</Text>
              <Button size="xs" variant="default" onClick={() => send({ type: 'cancelCoach' })}>
                Cancel
              </Button>
            </>
          ) : (
            <Button size="xs" disabled={busy || draft.trim() === ''} onClick={() => submit()}>
              Ask Coach
            </Button>
          )}
        </Group>
        <VisuallyHidden
          component="div"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          aria-label="Coach status"
        >
          {liveStatus}
        </VisuallyHidden>
      </Stack>
    </Stack>
  );
}
