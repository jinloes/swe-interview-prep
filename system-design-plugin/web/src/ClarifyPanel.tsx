import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Alert, Button, Group, Loader, Stack, Text, Textarea } from '@mantine/core';
import { send } from './bridge';
import { Html, SectionLabel } from './ProblemView';
import type { CoachState, CoachTurn } from './types';

const EMPTY_COACH: CoachState = {
  running: false,
  messages: [],
  error: '',
};

const CLARIFY_PROMPTS = [
  {
    label: 'Functional scope',
    prompt:
      'What are the top 3–4 in-scope user features vs. what can I treat as out of scope for a 45-minute interview?',
  },
  {
    label: 'Scale & traffic',
    prompt: 'What DAU, read/write QPS, payload sizes, and data retention targets should I design for?',
  },
  {
    label: 'Consistency & latency',
    prompt: 'What latency SLOs, availability targets, and consistency guarantees (strong vs. eventual) matter most here?',
  },
  {
    label: 'Suggest questions to ask',
    prompt:
      'What clarifying questions would a strong candidate ask in the first 5 minutes of this interview, and how would you answer them?',
  },
] as const;

// The shared conversation is capped, so its first remaining turn may be an answer.
export function newestFirst(turns: CoachTurn[]) {
  const exchanges: CoachTurn[][] = [];
  for (const turn of turns) {
    const previous = exchanges.at(-1);
    if (turn.role === 'assistant' && previous?.at(-1)?.role === 'user') previous.push(turn);
    else exchanges.push([turn]);
  }
  return exchanges.reverse();
}

function Answers({ exchanges }: { exchanges: CoachTurn[][] }) {
  return (
    <Stack gap="xs" aria-label="Clarifying conversation">
      {exchanges.map((exchange, index) => (
        <Stack gap={6} key={index} className="clarify-exchange">
          {exchange.map((turn) => (
            <Stack key={turn.role} gap={2}>
              <Text size="xs" fw={600} c={turn.role === 'assistant' ? 'var(--practice-action)' : 'dimmed'}>
                {turn.role === 'assistant' ? 'Interviewer' : 'You'}
              </Text>
              {turn.role === 'assistant' && turn.html !== '' ? (
                <Html className="statement" html={turn.html} />
              ) : (
                <Text size="sm" dir="auto" style={{ whiteSpace: 'pre-wrap' }}>{turn.text}</Text>
              )}
            </Stack>
          ))}
        </Stack>
      ))}
    </Stack>
  );
}

export function ClarifyPanel({
  problemId,
  feedbackRunning,
  ambiguous,
  opening,
  coach = EMPTY_COACH,
}: {
  problemId: string;
  feedbackRunning: boolean;
  ambiguous: boolean;
  opening: number;
  coach?: CoachState;
}) {
  const [open, setOpen] = useState(ambiguous);
  const [draft, setDraft] = useState('');
  const [ideas, setIdeas] = useState(false);
  const [earlier, setEarlier] = useState(false);
  const [recent, setRecent] = useState(0);
  const pending = useRef<{ question: string; draft?: string; history: CoachTurn[]; started: boolean } | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const busy = coach.running || feedbackRunning || coach.questions?.running;
  const turns = coach.messages.filter((turn) => turn.mode === 'clarify');
  const exchanges = newestFirst(turns);
  const visible = ambiguous ? exchanges.slice(0, recent) : exchanges;
  const saved = ambiguous ? exchanges.slice(recent) : [];

  useLayoutEffect(() => {
    if (ambiguous) setOpen(true);
    setEarlier(false);
    setIdeas(false);
    setRecent(0);
  }, [ambiguous, opening]);

  useEffect(() => {
    if (!turns.length) setRecent(0);
    const request = pending.current;
    if (!request) return;
    if (coach.running) {
      request.started = true;
      return;
    }
    // Compare the shared history: a new reply can evict a pair at the 20-turn cap.
    const { messages } = coach;
    const changed = request.history.length !== messages.length || request.history.some((turn, i) =>
      turn.text !== messages[i].text || turn.role !== messages[i].role || turn.mode !== messages[i].mode);
    // An unrelated IDE refresh may arrive before the request's running state.
    if (!request.started && !changed && !coach.error) return;
    const question = messages.at(-2);
    const answer = messages.at(-1);
    if (!coach.error && changed && question?.mode === 'clarify' && question.role === 'user'
      && question.text === request.question && answer?.mode === 'clarify' && answer.role === 'assistant') {
      if (request.draft !== undefined) setDraft((text) => text === request.draft ? '' : text);
      setRecent((count) => count + 1);
      setIdeas(false);
    }
    pending.current = null;
    if (document.activeElement === document.body) input.current?.focus({ preventScroll: true });
  }, [coach.messages, coach.running, coach.error]);

  const submit = (shortcut?: string) => {
    const trimmed = (shortcut ?? draft).trim();
    if (trimmed === '' || busy) {
      return;
    }
    pending.current = {
      question: trimmed, draft: shortcut === undefined ? draft : undefined, history: coach.messages, started: false,
    };
    send({ type: 'askClarify', id: problemId, message: trimmed });
  };

  return (
    <Stack gap={8} className="clarify">
      <Group justify="space-between" align="center" gap={6}>
        <SectionLabel>{exchanges.length ? `Clarifying questions (${exchanges.length})` : 'Clarifying questions'}</SectionLabel>
        <Button size="compact-xs" variant="subtle" aria-expanded={open} onClick={() => setOpen((shown) => !shown)}>
          {open ? 'Hide clarifying questions' : 'Ask clarifying questions'}
        </Button>
      </Group>

      <div hidden={!open}>
        <Stack gap={8}>
          <Textarea
            ref={input}
            aria-label="Ask a clarifying question"
            size="xs"
            rows={2}
            maxLength={4000}
            placeholder="What would you ask before you start designing?"
            description="⌘/Ctrl+Enter to send"
            descriptionProps={{ fz: 'xs' }}
            inputWrapperOrder={['input', 'description']}
            value={draft}
            disabled={busy}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit();
              }
            }}
          />
          <Group gap={6}>
            {coach.running ? (
              <>
                <Loader size="xs" />
                <Text size="xs" role="status">Waiting for a reply…</Text>
                <Button size="compact-xs" variant="default" onClick={() => send({ type: 'cancelCoach' })}>
                  Cancel
                </Button>
              </>
            ) : (
              <Button size="xs" disabled={busy || draft.trim() === ''} onClick={() => submit()}>
                Ask interviewer
              </Button>
            )}
            <Button size="compact-xs" variant="subtle" aria-expanded={ideas} onClick={() => setIdeas(!ideas)}>
              Question ideas
            </Button>
          </Group>
          {ideas && (
            <Stack gap={4}>
              <Text size="xs" c="dimmed">Choose a topic to send a question immediately.</Text>
              <Group gap={6}>
                {CLARIFY_PROMPTS.map((item) => (
                  <Button key={item.label} size="compact-xs" variant="light" disabled={busy}
                    onClick={() => submit(item.prompt)}>
                    {item.label}
                  </Button>
                ))}
              </Group>
            </Stack>
          )}
          {coach.error !== '' && (
            <Alert color="red" role="alert" title="Request failed" style={{ whiteSpace: 'pre-wrap' }}>
              {coach.error}
            </Alert>
          )}
          <div aria-live="polite" aria-relevant="additions">
            {visible.length > 0 && <Answers exchanges={visible} />}
          </div>
          {saved.length > 0 && (
            <>
              <Button size="compact-xs" variant="subtle" w="fit-content" aria-expanded={earlier}
                onClick={() => setEarlier(!earlier)}>
                {earlier ? 'Hide earlier answers' : `Earlier answers (${saved.length})`}
              </Button>
              {earlier && <Answers exchanges={saved} />}
            </>
          )}
        </Stack>
      </div>
    </Stack>
  );
}
