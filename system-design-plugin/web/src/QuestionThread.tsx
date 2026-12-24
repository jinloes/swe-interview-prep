import { Button, Group, Loader, Stack, Text } from '@mantine/core';
import { compose, EXPLAIN, SIMPLER, type Thread } from './coachQuestions';
import { send } from './bridge';
import { DiagramHtml } from './DiagramHtml';

function Quote({ thread, onShowLine }: { thread: Thread; onShowLine?: () => void }) {
  const text = thread.passage.startsWith('Diagram:') ? 'Diagram' : thread.passage;
  if (!text) return null;
  return onShowLine ? (
    <button type="button" className="question-quote" title="Show this line in the reply" onClick={onShowLine}>{text}</button>
  ) : (
    <Text className="question-quote" dir="auto">{text}</Text>
  );
}

/** One passage and everything asked about it. */
export function QuestionThread({ thread, running, error, busy, quoted, onShowLine, onAsk, onFollowUp, onHide }: {
  thread: Thread;
  running: boolean;
  error: string;
  busy: boolean;
  /** Whether to repeat the passage, which is unnecessary directly under its line. */
  quoted: boolean;
  onShowLine?: () => void;
  onAsk: (message: string) => void;
  onFollowUp: () => void;
  onHide?: () => void;
}) {
  const asked = (question: string) => question !== EXPLAIN && <Text className="question-text" dir="auto">{question}</Text>;
  return (
    <Stack gap={8} className="question-thread" data-question={thread.key}>
      {quoted && <Quote thread={thread} onShowLine={onShowLine} />}
      {thread.turns.map((turn, index) => (
        <div key={index}>
          {asked(turn.question)}
          <DiagramHtml className="statement" html={turn.html} />
        </div>
      ))}
      {thread.pending ? (
        <div>
          {asked(thread.pending)}
          {running ? (
            <Group gap="xs">
              <Loader size="xs" />
              <Text size="sm">Explaining…</Text>
              <Button size="compact-xs" variant="default" onClick={() => send({ type: 'cancelCoach' })}>Cancel</Button>
            </Group>
          ) : (
            <Stack gap={4}>
              <Text size="sm" role={error ? 'alert' : undefined} c={error ? 'var(--practice-alert)' : 'dimmed'}>
                {error ? `No answer: ${error}` : 'Stopped before an answer.'}
              </Text>
              <Group gap={6}>
                <Button size="compact-xs" variant="light" disabled={busy}
                  onClick={() => onAsk(compose(thread.passage, thread.pending))}>
                  Try again
                </Button>
                <Button size="compact-xs" variant="subtle" onClick={() => send({ type: 'dismissQuestion' })}>Remove</Button>
              </Group>
            </Stack>
          )}
        </div>
      ) : (
        <Group gap={6}>
          <Button size="compact-xs" variant="light" disabled={busy} onClick={() => onAsk(compose(thread.key, SIMPLER))}>
            Explain more simply
          </Button>
          <Button size="compact-xs" variant="subtle" onClick={onFollowUp}>Ask a follow-up</Button>
          {onHide && <Button size="compact-xs" variant="subtle" onClick={onHide}>Hide</Button>}
        </Group>
      )}
    </Stack>
  );
}
