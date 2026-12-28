import { Fragment, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Menu,
  Paper,
  Stack,
  Text,
  Textarea,
  Title,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconChevronDown } from '@tabler/icons-react';
import { send } from './bridge';
import { Markdown } from './common';
import { StatusRegion } from './StatusRegion';
import type { Coach, PageEvent } from './types';

const MAX_FOLLOW_UP_CHARS = 2000;

/** Below this size a pinned header leaves no room to read replies. */
const ROOMY = '(min-width: 40rem) and (min-height: 50rem)';

const ACTIONS: { label: string; type: PageEvent['type']; needsCheck: boolean }[] = [
  { label: 'Guide me', type: 'coachGuide', needsCheck: false },
  { label: 'Trace an example', type: 'coachTrace', needsCheck: false },
  { label: 'Diagnose my attempt', type: 'coachDiagnose', needsCheck: true },
  { label: 'Translate my approach', type: 'coachTranslate', needsCheck: true },
  { label: 'Compare with optimal', type: 'coachCompare', needsCheck: true },
];

export function CoachView({ coach }: { coach: Coach }) {
  const [draft, setDraft] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [statusMessage, setStatusMessage] = useState(() => (coach.running ? 'Coach is responding…' : ''));
  const roomy = useMediaQuery(ROOMY, undefined, { getInitialValueInEffect: false }) ?? false;
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const latestTurnRef = useRef<HTMLDivElement | null>(null);
  const actionsButtonRef = useRef<HTMLButtonElement | null>(null);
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
  const compactChat = !roomy && (coach.turns.length > 0 || coach.running);
  const primaryAction = hasChecked ? 'coachDiagnose' : 'coachGuide';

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
    if (coach.turns.length === 0 && !coach.running && !coach.error) {
      return;
    }
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const showReply = !coach.running && !coach.error && coach.turns.at(-1)?.role === 'assistant';
    const target = showReply ? latestTurnRef.current : messagesEndRef.current;
    target?.scrollIntoView?.({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: showReply ? 'start' : 'end',
    });
  }, [coach.turns.length, coach.running, coach.error, roomy]);

  const wasRunningRef = useRef(coach.running);
  useEffect(() => {
    // Starting or ending a request swaps the button that had keyboard focus.
    if (wasRunningRef.current !== coach.running && document.activeElement === document.body && document.hasFocus()) {
      actionsButtonRef.current?.focus({ preventScroll: true });
    }
    wasRunningRef.current = coach.running;
  }, [coach.running]);

  function submitFollowUp() {
    if (!canAsk || trimmedDraft.length === 0) {
      return;
    }
    send({ type: 'coachFollowUp', text: trimmedDraft });
    setDraft('');
  }

  const cancelButton = (
    <Button size="xs" variant="outline" color="red" onClick={() => send({ type: 'coachCancel' })}>
      Cancel
    </Button>
  );

  return (
    <div className={roomy ? 'coach-layout' : 'coach-layout coach-layout--compact'}>
      <div className="coach-body">
        <div className="coach-header">
          <Stack gap="sm">
            <Group justify="space-between" align="flex-start" wrap="wrap" gap="xs">
              <Stack gap={4}>
                <Title order={2} size={roomy ? undefined : 'h4'}>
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

            {!compactChat && !coach.unlocked && (
              <Alert color="blue" title="AI Coach is locked" py="xs">
                {coach.lockReason || 'Start or resume an attempt to use the AI Coach.'}
              </Alert>
            )}

            {!compactChat && coach.unlocked && !hasChecked && (
              <Alert color="blue" title="Pre-submission coaching" py="xs">
                Ask for a nudge, trace a small example, or ask a question without spoilers. Run Check once
                to unlock Diagnose, Translate, and Compare.
              </Alert>
            )}

            {!compactChat && coach.unlocked && hasChecked && coach.stale && (
              <Alert color="yellow" title="Edited since last check" py="xs">
                Your solution changed after the last check. AI Coach will use your current editor code
                alongside the last check result.
              </Alert>
            )}

            <Stack gap={4}>
              {!compactChat && (
                <Group gap="xs" wrap="wrap">
                  {ACTIONS.map((action) => (
                    <Button
                      key={action.type}
                      size="xs"
                      variant={action.type === primaryAction ? 'filled' : 'light'}
                      disabled={action.needsCheck ? !canAskPostCheck : !canAsk}
                      onClick={() => send({ type: action.type })}
                    >
                      {action.label}
                    </Button>
                  ))}
                  {coach.running && cancelButton}
                </Group>
              )}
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
                  <Paper
                    key={`${turn.createdAt}-${index}`}
                    ref={index === coach.turns.length - 1 ? latestTurnRef : undefined}
                    className="coach-turn"
                    withBorder
                    p={roomy ? 'sm' : 'xs'}
                    radius="sm"
                  >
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
      </div>

      <div className="coach-composer">
        <Stack gap={roomy ? 'xs' : 6}>
          {compactChat && !coach.unlocked && (
            <Text size="xs">
              <strong>AI Coach is locked</strong>.{' '}
              {coach.lockReason || 'Start or resume an attempt to use the AI Coach.'}
            </Text>
          )}
          {compactChat && coach.unlocked && hasChecked && coach.stale && (
            <Text size="xs">
              <strong>Edited since last check</strong>. Coach will use your current code.
            </Text>
          )}
          <Textarea
            aria-label="Follow-up question"
            description="⌘/Ctrl+Enter to send"
            placeholder={
              coach.unlocked
                ? hasChecked
                  ? roomy
                    ? 'Ask a follow-up question (e.g., how do I turn my memoized recursion into a bottom-up loop?)'
                    : 'Ask a follow-up question'
                  : roomy
                    ? 'Ask where you are stuck (e.g., what state should I track, or why does greedy fail here?)'
                    : 'Ask where you are stuck'
                : roomy
                  ? 'Start an attempt first to ask the AI Coach'
                  : 'Coach is locked'
            }
            rows={roomy ? 2 : draft.length > 30 ? 3 : 1}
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
          <Group justify="space-between" align="center" gap="xs" wrap="nowrap">
            {compactChat && (
              <Menu position="top-start" withinPortal transitionProps={{ duration: 0 }}>
                <Menu.Target>
                  <Button
                    ref={actionsButtonRef}
                    size="xs"
                    variant="default"
                    rightSection={<IconChevronDown size={14} aria-hidden />}
                  >
                    Actions
                  </Button>
                </Menu.Target>
                <Menu.Dropdown className="coach-actions">
                  {ACTIONS.map((action) => (
                    <Fragment key={action.type}>
                      {action.type === 'coachDiagnose' && coach.unlocked && !hasChecked && (
                        <Menu.Label>Run Check first to unlock these</Menu.Label>
                      )}
                      <Menu.Item
                        disabled={action.needsCheck ? !canAskPostCheck : !canAsk}
                        fw={action.type === primaryAction ? 600 : undefined}
                        onClick={() => send({ type: action.type })}
                      >
                        {action.label}
                      </Menu.Item>
                    </Fragment>
                  ))}
                </Menu.Dropdown>
              </Menu>
            )}
            {(roomy || draft.length > 0) && (
              <Text size="xs" c="dimmed">
                {draft.length}/{MAX_FOLLOW_UP_CHARS}
              </Text>
            )}
            <Group gap="xs" ml="auto">
              {compactChat && coach.running ? (
                <Fragment key="cancel">{cancelButton}</Fragment>
              ) : (
                <Button
                  key="ask"
                  size="xs"
                  disabled={!canAsk || trimmedDraft.length === 0}
                  onClick={submitFollowUp}
                >
                  Ask
                </Button>
              )}
            </Group>
          </Group>
        </Stack>
      </div>
      <StatusRegion message={statusMessage} />
    </div>
  );
}
