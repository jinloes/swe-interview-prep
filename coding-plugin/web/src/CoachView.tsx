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
  Title,
} from '@mantine/core';
import { send } from './bridge';
import { Markdown } from './common';
import { StatusRegion } from './StatusRegion';
import type { Coach } from './types';

const MAX_FOLLOW_UP_CHARS = 2000;

export function CoachView({ coach }: { coach: Coach }) {
  const [draft, setDraft] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [statusMessage, setStatusMessage] = useState(() => (coach.running ? 'Coach is responding…' : ''));
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const keepButtonRef = useRef<HTMLButtonElement | null>(null);
  const clearButtonRef = useRef<HTMLButtonElement | null>(null);
  const assistantTurns = coach.turns.filter((turn) => turn.role === 'assistant');
  const assistantTurnCount = assistantTurns.length;
  const lastAssistantTurn = assistantTurns.length > 0 ? assistantTurns[assistantTurns.length - 1] : null;
  const lastAssistantKey = lastAssistantTurn
    ? `${lastAssistantTurn.createdAt}\0${lastAssistantTurn.markdown}`
    : null;
  const prevRunningRef = useRef(coach.running);
  const runningStartAssistantRef = useRef<{ count: number; lastKey: string | null } | null>(
    coach.running ? { count: assistantTurnCount, lastKey: lastAssistantKey } : null,
  );
  const restoreClearFocusRef = useRef(false);
  const hasChecked = coach.hasChecked ?? coach.unlocked;
  const canAsk = coach.unlocked && !coach.running;
  const canAskPostCheck = canAsk && hasChecked;
  const canClear = coach.unlocked && (coach.turns.length > 0 || coach.running);
  const trimmedDraft = draft.trim();

  useEffect(() => {
    setConfirmClear(false);
    setStatusMessage(coach.running ? 'Coach is responding…' : '');
    prevRunningRef.current = coach.running;
    runningStartAssistantRef.current = coach.running
      ? { count: assistantTurnCount, lastKey: lastAssistantKey }
      : null;
  }, [coach.exerciseId, coach.attemptId]);

  useEffect(() => {
    if (!canClear) {
      setConfirmClear(false);
    }
  }, [canClear]);

  useEffect(() => {
    if (coach.running) {
      if (!prevRunningRef.current) {
        runningStartAssistantRef.current = { count: assistantTurnCount, lastKey: lastAssistantKey };
        setConfirmClear(false);
      }
      setStatusMessage('Coach is responding…');
    } else if (prevRunningRef.current) {
      const start = runningStartAssistantRef.current;
      runningStartAssistantRef.current = null;
      const hasNewReply =
        !coach.error &&
        start !== null &&
        (assistantTurnCount > start.count ||
          (lastAssistantKey !== null && lastAssistantKey !== start.lastKey));
      setStatusMessage(hasNewReply ? 'Coach replied' : '');
    }
    prevRunningRef.current = coach.running;
  }, [coach.running, coach.error, assistantTurnCount, lastAssistantKey]);

  useEffect(() => {
    if (confirmClear) {
      keepButtonRef.current?.focus();
    } else if (restoreClearFocusRef.current) {
      restoreClearFocusRef.current = false;
      clearButtonRef.current?.focus();
    }
  }, [confirmClear]);

  useEffect(() => {
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    messagesEndRef.current?.scrollIntoView?.({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [coach.turns.length, coach.running, coach.error]);

  function submitFollowUp() {
    if (!canAsk || trimmedDraft.length === 0) {
      return;
    }
    send({ type: 'coachFollowUp', text: trimmedDraft });
    setDraft('');
  }

  return (
    <div className="coach-layout">
      <div className="coach-header">
        <Stack gap="sm">
          <Group justify="space-between" align="flex-start" wrap="wrap" gap="xs">
            <Stack gap={4}>
              <Title order={2}>
                {coach.exerciseTitle ? `AI Coach — ${coach.exerciseTitle}` : 'AI Coach'}
              </Title>
              <Group gap="xs" wrap="wrap">
                {coach.checkSummary && (
                  <Badge variant="light" color="blue">
                    {coach.checkSummary}
                  </Badge>
                )}
                <Badge variant="outline" color="gray">
                  Model: {coach.modelLabel || 'CLI default'}
                </Badge>
              </Group>
            </Stack>
            <Group gap="xs">
              <Button
                size="xs"
                variant="default"
                onClick={() => send({ type: 'coachSettings' })}
              >
                Settings
              </Button>
              {confirmClear && canClear ? (
                <Group gap="xs" wrap="wrap" align="center">
                  <Text size="xs" c="dimmed">
                    Clear this conversation?
                  </Text>
                  <Button
                    size="xs"
                    variant="light"
                    color="red"
                    disabled={!canClear}
                    onClick={() => {
                      setConfirmClear(false);
                      send({ type: 'coachClear' });
                    }}
                  >
                    Clear Chat
                  </Button>
                  <Button
                    ref={keepButtonRef}
                    size="xs"
                    variant="default"
                    onClick={() => {
                      restoreClearFocusRef.current = true;
                      setConfirmClear(false);
                    }}
                  >
                    Keep
                  </Button>
                </Group>
              ) : (
                <Button
                  ref={clearButtonRef}
                  size="xs"
                  variant="default"
                  disabled={!canClear}
                  onClick={() => setConfirmClear(true)}
                >
                  Clear chat
                </Button>
              )}
            </Group>
          </Group>

          {!coach.unlocked && (
            <Alert color="blue" title="AI Coach is locked" py="xs">
              {coach.lockReason || 'Start or resume an attempt to use the AI Coach.'}
            </Alert>
          )}

          {coach.unlocked && !hasChecked && (
            <Alert color="blue" title="Pre-submission coaching" py="xs">
              Ask for a nudge, trace a small example, or ask a question without spoilers. Run Check once
              to unlock Diagnose, Translate, and Compare.
            </Alert>
          )}

          {coach.unlocked && hasChecked && coach.stale && (
            <Alert color="yellow" title="Edited since last check" py="xs">
              Your solution changed after the last check. AI Coach will use your current editor code
              alongside the last check result.
            </Alert>
          )}

          <Stack gap={4}>
            <Group gap="xs" wrap="wrap">
              <Button
                size="xs"
                variant={hasChecked ? 'light' : 'filled'}
                disabled={!canAsk}
                onClick={() => send({ type: 'coachGuide' })}
              >
                Guide me
              </Button>
              <Button
                size="xs"
                variant="light"
                disabled={!canAsk}
                onClick={() => send({ type: 'coachTrace' })}
              >
                Trace an example
              </Button>
              <Button
                size="xs"
                variant={hasChecked ? 'filled' : 'light'}
                disabled={!canAskPostCheck}
                onClick={() => send({ type: 'coachDiagnose' })}
              >
                Diagnose my attempt
              </Button>
              <Button
                size="xs"
                variant="light"
                disabled={!canAskPostCheck}
                onClick={() => send({ type: 'coachTranslate' })}
              >
                Translate my approach
              </Button>
              <Button
                size="xs"
                variant="light"
                disabled={!canAskPostCheck}
                onClick={() => send({ type: 'coachCompare' })}
              >
                Compare with optimal
              </Button>
              {coach.running && (
                <Button
                  size="xs"
                  variant="outline"
                  color="red"
                  onClick={() => send({ type: 'coachCancel' })}
                >
                  Cancel
                </Button>
              )}
            </Group>
            <Text size="xs" c="dimmed">
              Coaching prioritizes clean interview-accepted approaches first. Compare with optimal
              contrasts interview-accepted and bonus optimal approaches inferred from the problem
              statement, not a bundled reference solution.
            </Text>
          </Stack>
        </Stack>
      </div>

      <div className="coach-messages" role="region" aria-label="Coaching conversation">
        <Stack gap="sm">
          {coach.turns.length === 0 && !coach.running && !coach.error ? (
            <Text size="sm" c="dimmed">
              {coach.unlocked
                ? hasChecked
                  ? 'Choose a coaching action above or ask a follow-up question about your checked attempt.'
                  : 'Click Guide me, Trace an example, or ask a question below to get unstuck.'
                : 'Start or resume an attempt to get pre-submission guidance, or run Check to diagnose failures and compare approaches.'}
            </Text>
          ) : (
            coach.turns.map((turn, index) => {
              const isAssistant = turn.role === 'assistant';
              return (
                <Paper key={`${turn.createdAt}-${index}`} withBorder p="sm" radius="sm">
                  <Text size="xs" fw={600} c={isAssistant ? 'blue' : 'dimmed'} mb={6}>
                    {isAssistant ? 'AI Coach' : 'You'}
                  </Text>
                  <Markdown content={turn.markdown} />
                </Paper>
              );
            })
          )}

          {coach.running && (
            <Group gap="xs" wrap="nowrap" align="center" style={{ contain: 'layout paint' }}>
              <Loader size="xs" style={{ flexShrink: 0 }} />
              <Text size="sm" c="dimmed">
                AI Coach is analyzing your attempt...
              </Text>
            </Group>
          )}

          {coach.error && (
            <Alert color="red" title="Coach error">
              {coach.error}
            </Alert>
          )}
          <div ref={messagesEndRef} />
        </Stack>
      </div>

      <div className="coach-composer">
        <Stack gap="xs">
          <Textarea
            aria-label="Follow-up question"
            description="⌘/Ctrl+Enter to send"
            placeholder={
              coach.unlocked
                ? hasChecked
                  ? 'Ask a follow-up question (e.g., how do I turn my memoized recursion into a bottom-up loop?)'
                  : 'Ask where you are stuck (e.g., what state should I track, or why does greedy fail here?)'
                : 'Start an attempt first to ask the AI Coach'
            }
            rows={2}
            maxLength={MAX_FOLLOW_UP_CHARS}
            disabled={!canAsk}
            value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                event.preventDefault();
                submitFollowUp();
              }
            }}
          />
          <Group justify="space-between" align="center">
            <Text size="xs" c="dimmed">
              {draft.length}/{MAX_FOLLOW_UP_CHARS}
            </Text>
            <Button
              size="xs"
              disabled={!canAsk || trimmedDraft.length === 0}
              onClick={submitFollowUp}
            >
              Ask
            </Button>
          </Group>
        </Stack>
      </div>
      <StatusRegion message={statusMessage} />
    </div>
  );
}
