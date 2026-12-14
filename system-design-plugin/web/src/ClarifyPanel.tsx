import { useEffect, useState } from 'react';
import { Alert, Button, Group, Loader, Paper, Stack, Text, Textarea } from '@mantine/core';
import { send } from './bridge';
import { Html, SectionLabel } from './ProblemView';
import type { CoachState } from './types';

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

export function ClarifyPanel({
  problemId,
  feedbackRunning,
  defaultOpen,
  coach = EMPTY_COACH,
}: {
  problemId: string;
  feedbackRunning: boolean;
  defaultOpen: boolean;
  coach?: CoachState;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (defaultOpen) {
      setOpen(true);
    }
  }, [defaultOpen]);

  const busy = coach.running || feedbackRunning;
  const clarifyMessages = coach.messages.filter((turn) => turn.mode === 'clarify');

  const submit = (message: string) => {
    const trimmed = message.trim();
    if (trimmed === '' || busy) {
      return;
    }
    setDraft('');
    send({ type: 'askClarify', id: problemId, message: trimmed });
  };

  return (
    <Stack gap="xs">
      <Group justify="space-between" align="center">
        <SectionLabel>
          {clarifyMessages.length > 0
            ? `Clarifying questions (${Math.ceil(clarifyMessages.length / 2)})`
            : 'Clarifying questions'}
        </SectionLabel>
        <Button size="compact-xs" variant="subtle" aria-expanded={open} onClick={() => setOpen((shown) => !shown)}>
          {open ? 'Hide clarifying questions' : 'Ask clarifying questions'}
        </Button>
      </Group>

      {open && (
        <Paper withBorder p="xs">
          <Stack gap="xs">
            <Text size="xs" c="dimmed">
              Ask about scope, scale, latency, or consistency—answered like an interviewer without spoiling the design.
            </Text>

            <Group gap={6} wrap="wrap">
              {CLARIFY_PROMPTS.map((item) => (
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

            {coach.error !== '' && (
              <Alert color="red" title="Could not get answer" style={{ whiteSpace: 'pre-wrap' }}>
                {coach.error}
              </Alert>
            )}

            {clarifyMessages.length > 0 && (
              <Stack gap={6} aria-label="Clarifying conversation">
                {clarifyMessages.map((turn, index) => (
                  <Paper key={`${index}:${turn.role}`} withBorder p="xs">
                    <Stack gap={2}>
                      <Text size="xs" fw={700} c={turn.role === 'assistant' ? 'blue' : 'dimmed'}>
                        {turn.role === 'assistant' ? 'Interviewer' : 'You'}
                      </Text>
                      {turn.role === 'assistant' && turn.html !== '' ? (
                        <Html className="statement" html={turn.html} />
                      ) : (
                        <Text size="xs" style={{ whiteSpace: 'pre-wrap' }}>
                          {turn.text}
                        </Text>
                      )}
                    </Stack>
                  </Paper>
                ))}
              </Stack>
            )}

            <Textarea
              aria-label="Ask a clarifying question"
              size="xs"
              rows={2}
              placeholder="Ask about scope, DAU/QPS, retention, latency, or consistency…"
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
                  <Text size="xs">Interviewer is answering…</Text>
                  <Button size="compact-xs" variant="default" onClick={() => send({ type: 'cancelCoach' })}>
                    Cancel
                  </Button>
                </>
              ) : (
                <Button size="xs" disabled={busy || draft.trim() === ''} onClick={() => submit(draft)}>
                  Ask interviewer
                </Button>
              )}
            </Group>
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}
