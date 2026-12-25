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
import { useMediaQuery } from '@mantine/hooks';
import { AnnotatedReply, smooth, type ReplyHandle } from './AnnotatedReply';
import { send } from './bridge';
import { compose, EXPLAIN, threadsOf, type Thread } from './coachQuestions';
import { comparePrompt, isCritique, quickPrompts, shortcutName } from './coachTopics';
import { DiagramHtml } from './DiagramHtml';
import { SectionLabel } from './ProblemView';
import { QuestionThread } from './QuestionThread';
import { discussionQuestion, type ReviewGap } from './reviewGap';
import type { CoachState, QuestionsState } from './types';

const EMPTY_COACH: CoachState = {
  running: false,
  messages: [],
  error: '',
};
const NO_QUESTIONS: QuestionsState = { running: false, messages: [], pending: '', error: '' };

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
  const [critiquing, setCritiquing] = useState(false);
  const [liveStatus, setLiveStatus] = useState(() => (coach.running ? 'Coach is thinking…' : ''));
  const coachMessages = coach.messages.filter((turn) => turn.mode !== 'clarify' && !turn.archived);
  const archived = coach.messages.filter((turn) => turn.archived && turn.mode !== 'clarify');
  const prevRunningRef = useRef(coach.running);
  const prevAssistantCountRef = useRef(coachMessages.filter((m) => m.role === 'assistant').length);
  const clearButtonRef = useRef<HTMLButtonElement | null>(null);
  const keepButtonRef = useRef<HTMLButtonElement | null>(null);
  const replyRef = useRef<HTMLDivElement>(null);
  const latestTurn = coachMessages.at(-1);

  const questions = coach.questions ?? NO_QUESTIONS;
  const busy = coach.running || feedbackRunning || questions.running;
  const canClear = coachMessages.length + archived.length > 0 && !coach.running && !questions.running;
  const assistantCount = coachMessages.filter((m) => m.role === 'assistant').length;

  const hasReply = assistantCount > 0;
  const wide = useMediaQuery('(min-width: 60rem)', undefined, { getInitialValueInEffect: false }) ?? false;
  const [about, setAbout] = useState('');
  const [topicsOpen, setTopicsOpen] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [anchored, setAnchored] = useState<string[]>([]);
  const [reveal, setReveal] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  const reply = useRef<ReplyHandle>(null);
  const threads = threadsOf(questions);
  const loose = wide ? threads : threads.filter((thread) => !anchored.includes(thread.key));
  const wasAsking = useRef(questions.running);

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

  useEffect(() => {
    if (questions.running) setLiveStatus('Coach is explaining…');
    else if (wasAsking.current) setLiveStatus(questions.pending ? '' : 'Answer ready');
    wasAsking.current = questions.running;
  }, [questions.running, questions.pending]);

  useEffect(() => {
    if (!reveal) return;
    const answer = Array.from(panel.current?.querySelectorAll<HTMLElement>('[data-question]') ?? [])
      .find((element) => element.dataset.question === reveal);
    // The answer appears once the IDE confirms the request.
    if (!answer) return;
    answer.scrollIntoView({ behavior: smooth(), block: 'nearest' });
    setReveal('');
  });

  const ask = (message: string, key: string) => {
    if (busy) return;
    send({ type: 'askQuestion', id: problemId, message });
    setHidden((keys) => keys.filter((item) => item !== key));
    setReveal(key);
  };
  const showAnswer = (key: string) => {
    setHidden((keys) => keys.filter((item) => item !== key));
    setReveal(key);
  };

  const submit = (shortcut?: string) => {
    const message = shortcut ?? draft;
    const trimmed = message.trim();
    if (trimmed === '' || busy) {
      return;
    }
    if (!shortcut && hasReply) {
      // A failed question stays in its thread, so the box can be reused at once.
      ask(compose(about, trimmed), about || trimmed);
      setDraft('');
      setAbout('');
      return;
    }
    setTopicsOpen(false);
    pendingDraft.current = shortcut ? null : { text: draft, history: coachMessages };
    setCritiquing(isCritique(trimmed));
    send({ type: shortcut ? 'askFreshCoach' : 'askCoach', id: problemId, message: trimmed });
  };

  const prompts = quickPrompts(hasAttempt, targetLevel);
  if (hasAttempt && reviewed) prompts.push(comparePrompt(targetLevel));

  const title = coachMessages[0]?.role === 'user' ? shortcutName(coachMessages[0].text) : '';
  const earlier = [...archived, ...questions.messages.filter((turn) => turn.archived)];
  const topics = (
    <Group gap={6} wrap="wrap">
      {prompts.map((item) => (
        <Button key={item.label} size="compact-xs" variant="light" disabled={busy} onClick={() => submit(item.prompt)}>
          {item.label}
        </Button>
      ))}
      {coachMessages.length > 0 && (
        <Button size="compact-xs" variant="subtle" disabled={busy}
          onClick={() => {
            setTopicsOpen(false);
            send({ type: 'newCoach', id: problemId });
          }}>
          New chat
        </Button>
      )}
    </Group>
  );
  const thread = (item: Thread, quoted: boolean) => (
    <QuestionThread
      key={item.key}
      thread={item}
      running={questions.running}
      error={questions.error}
      busy={busy}
      quoted={quoted}
      onShowLine={anchored.includes(item.key) ? () => reply.current?.showLine(item.key) : undefined}
      onAsk={(message) => ask(message, item.key)}
      onFollowUp={() => {
        setAbout(item.key);
        setFocusDraft(true);
      }}
      onHide={quoted ? undefined : () => setHidden((keys) => [...keys, item.key])}
    />
  );
  const showGap = gap && (!hasReply || (suggestedQuestion !== '' && draft.startsWith(suggestedQuestion)));

  return (
    <Stack gap="sm" ref={panel}>
      <Stack gap="xs" className={coachMessages.length > 0 ? undefined : 'coach-start'}>
        <Group justify="space-between" align="center" gap="xs" wrap="wrap">
          <Group gap={6} align="center">
            <SectionLabel>{title || 'System Design Coach'}</SectionLabel>
            <Badge size="xs" variant="light">
              {targetLevel}
            </Badge>
          </Group>
          {!confirmClear && (
            <Group gap={6}>
              {coachMessages.length > 0 && (
                <Button size="compact-xs" variant="light" aria-expanded={topicsOpen}
                  onClick={() => setTopicsOpen((open) => !open)}>
                  New topic
                </Button>
              )}
              {canClear && (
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
          )}
        </Group>

        {coachMessages.length === 0 && (
          <Text size="xs" c="dimmed">
            {hasAttempt
              ? 'Coach reads your current diagram, notes and latest feedback. Choose a topic or ask your own question.'
              : 'Study this problem’s delivery plan, core patterns, and tradeoffs before or during an attempt.'}
          </Text>
        )}
        {coachMessages.length > 0 && topicsOpen && (
          <Text size="xs" c="dimmed">Starts a new chat. This one moves to earlier messages.</Text>
        )}
        {(coachMessages.length === 0 || topicsOpen) && topics}

        {confirmClear && canClear && (
          <Alert color="red" title="Clear coaching conversation?">
            Delete current and archived Coach messages for this {hasAttempt ? 'attempt' : 'problem'}, and the questions you asked about them? Clarifications and reviews will stay.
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
      </Stack>

      {coach.error !== '' && (
        <Alert color="red" title="Coach error" style={{ whiteSpace: 'pre-wrap' }}>
          {coach.error}
        </Alert>
      )}

      <div className={hasReply ? 'coach-split' : undefined}>
        <Stack gap="sm">
          {coachMessages.length > 0 && (
            <AnnotatedReply
              ref={reply}
              threads={threads}
              content={coachMessages.map((turn) => turn.html).join('')}
              inline={!wide}
              disabled={busy}
              note={(item) => !hidden.includes(item.key) && thread(item, false)}
              onExplain={(passage) => ask(compose(passage, EXPLAIN), passage)}
              onShowAnswer={showAnswer}
              onAnchored={setAnchored}
            >
              <Stack gap="xs" aria-label="Coach conversation">
                {coachMessages.map((turn, index) => (index > 0 || !title) && (
                  <Paper
                    key={`${index}:${turn.role}`}
                    ref={index === coachMessages.length - 1 && turn.role === 'assistant' ? replyRef : undefined}
                    withBorder
                    p="sm"
                  >
                    <Stack gap={4}>
                      {(index > 1 || !title) && (
                        <Text size="xs" fw={700} c={turn.role === 'assistant' ? 'var(--practice-action)' : 'dimmed'}>
                          {turn.role === 'assistant' ? 'Coach' : 'You'}
                        </Text>
                      )}
                      {turn.role === 'assistant' && turn.html !== '' ? (
                        <DiagramHtml className="statement" html={turn.html} />
                      ) : (
                        <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                          {shortcutName(turn.text) || turn.text}
                        </Text>
                      )}
                    </Stack>
                  </Paper>
                ))}
              </Stack>
            </AnnotatedReply>
          )}
          {earlier.length > 0 && (
            <details>
              <summary>Earlier coaching messages (not sent to Coach)</summary>
              {earlier.map((turn, index) => (
                <Text key={index} size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                  <strong>{turn.role === 'assistant' ? 'Coach' : 'You'}: </strong>{turn.text}
                </Text>
              ))}
            </details>
          )}
        </Stack>

        <div className={hasReply ? 'coach-side' : undefined}>
          <Stack gap="xs" className={hasReply ? 'coach-ask' : undefined}>
            {hasReply && wide && <SectionLabel>Ask about this reply</SectionLabel>}
            {showGap && (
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
            {about && (
              <Group gap="xs" wrap="nowrap" justify="space-between">
                <Text className="question-quote" dir="auto">{about.startsWith('Diagram:') ? 'Diagram' : about}</Text>
                <Button size="compact-xs" variant="subtle" onClick={() => setAbout('')}>Remove</Button>
              </Group>
            )}
            <div className="coach-composer">
              <Textarea
                ref={composer}
                className="coach-question"
                aria-label="Ask the system design coach"
                size="xs"
                rows={draft.length > 120 ? 7 : hasReply ? (wide ? 2 : 1) : 3}
                maxLength={hasReply ? 2000 : 4000}
                placeholder={hasReply
                  ? about ? 'What else do you want to know?' : wide ? 'Type a question, or choose Explain beside any line' : 'Ask, or point at a line and choose ?'
                  : "Ask about a technique, pattern, scaling bottleneck, or tradeoff (e.g. 'Why use CDC/outbox here instead of dual writes?')…"}
                description={hasReply ? undefined : '⌘/Ctrl+Enter to send'}
                title="⌘/Ctrl+Enter to send"
                value={draft}
                disabled={busy && !hasReply}
                onChange={(event) => setDraft(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    submit();
                  }
                }}
              />
              <Group gap="xs">
                {coach.running ? (
                  <>
                    <Loader size="xs" />
                    <Text size="sm">
                      {critiquing
                        ? 'Coach is writing your critique, then double-checking it. This takes a few minutes.'
                        : 'Coach is thinking…'}
                    </Text>
                    <Button size="xs" variant="default" onClick={() => send({ type: 'cancelCoach' })}>
                      Cancel
                    </Button>
                  </>
                ) : (
                  <Button size="xs" disabled={busy || draft.trim() === ''} onClick={() => submit()}>
                    {hasReply ? 'Ask' : 'Ask Coach'}
                  </Button>
                )}
              </Group>
            </div>
          </Stack>
          {hasReply && loose.length > 0 && (
            <div className="coach-threads" aria-label="Questions about this reply">
              {loose.map((item) => thread(item, true))}
            </div>
          )}
        </div>
        <VisuallyHidden
          component="div"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          aria-label="Coach status"
        >
          {liveStatus}
        </VisuallyHidden>
      </div>
    </Stack>
  );
}
