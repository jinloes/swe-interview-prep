import { useEffect, useRef, useState } from 'react';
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
import { Html, SectionLabel } from './ProblemView';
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
        'Walk through the most important scaling, storage, caching, and reliability tradeoffs for this problem with concrete alternatives and why you would pick one.',
    },
    hasAttempt
      ? {
          label: 'Critique & level up',
          prompt: `Look at my current diagram and notes against the ${targetLevel} bar. What is working, what is the #1 bottleneck or missing technique, and how would you improve it?`,
        }
      : {
          label: `What ${targetLevel} looks like`,
          prompt: `What separates an average answer from a strong ${targetLevel} answer on this problem? Highlight the specific techniques and tradeoffs interviewers look for.`,
        },
  ];
}

export function CoachView({
  problemId,
  targetLevel,
  hasAttempt,
  reviewed,
  feedbackRunning,
  coach = EMPTY_COACH,
}: {
  problemId: string;
  targetLevel: string;
  hasAttempt: boolean;
  reviewed?: boolean;
  feedbackRunning: boolean;
  coach?: CoachState;
}) {
  const [draft, setDraft] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [liveStatus, setLiveStatus] = useState(() => (coach.running ? 'Coach is thinking…' : ''));
  const coachMessages = coach.messages.filter((turn) => turn.mode !== 'clarify');
  const prevRunningRef = useRef(coach.running);
  const prevAssistantCountRef = useRef(coachMessages.filter((m) => m.role === 'assistant').length);
  const clearButtonRef = useRef<HTMLButtonElement | null>(null);
  const keepButtonRef = useRef<HTMLButtonElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const busy = coach.running || feedbackRunning;
  const canClear = coach.messages.length > 0 && !coach.running;
  const assistantCount = coachMessages.filter((m) => m.role === 'assistant').length;

  useEffect(() => {
    if (coach.running) {
      setLiveStatus('Coach is thinking…');
    } else if (prevRunningRef.current && assistantCount > prevAssistantCountRef.current) {
      setLiveStatus('Coach replied');
    } else if (prevRunningRef.current) {
      setLiveStatus('');
    }
    prevRunningRef.current = coach.running;
    prevAssistantCountRef.current = assistantCount;
  }, [coach.running, assistantCount]);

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
    if (coachMessages.length === 0) {
      return;
    }
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    endRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'end' });
  }, [coachMessages.length]);

  const submit = (message: string) => {
    const trimmed = message.trim();
    if (trimmed === '' || busy) {
      return;
    }
    setDraft('');
    send({ type: 'askCoach', id: problemId, message: trimmed });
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
            {canClear && !confirmClear && (
              <Button
                ref={clearButtonRef}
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
              <Group gap="xs">
                <Button
                  size="compact-xs"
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

      {coachMessages.length > 0 && (
        <Stack gap="xs" aria-label="Coach conversation">
          {coachMessages.map((turn, index) => (
            <Paper key={`${index}:${turn.role}`} withBorder p="sm">
              <Stack gap={4}>
                <Text size="xs" fw={700} c={turn.role === 'assistant' ? 'blue' : 'dimmed'}>
                  {turn.role === 'assistant' ? 'Coach' : 'You'}
                </Text>
                {turn.role === 'assistant' && turn.html !== '' ? (
                  <Html className="statement" html={turn.html} />
                ) : (
                  <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                    {turn.text}
                  </Text>
                )}
              </Stack>
            </Paper>
          ))}
          <div ref={endRef} />
        </Stack>
      )}

      <Stack gap="xs">
        <Textarea
          aria-label="Ask the system design coach"
          size="xs"
          rows={3}
          placeholder="Ask about a technique, pattern, scaling bottleneck, or tradeoff (e.g. 'Why use CDC/outbox here instead of dual writes?')…"
          description="⌘/Ctrl+Enter to send"
          value={draft}
          disabled={busy}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
              event.preventDefault();
              submit(draft);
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
            <Button size="xs" disabled={busy || draft.trim() === ''} onClick={() => submit(draft)}>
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
