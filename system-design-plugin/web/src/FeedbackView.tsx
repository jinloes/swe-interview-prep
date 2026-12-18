import { useState } from 'react';
import { Alert, Badge, Button, Code, Group, List, Paper, Select, Stack, Table, Text, Textarea } from '@mantine/core';
import { send } from './bridge';
import { SectionLabel } from './ProblemView';
import { levelLabel } from './practiceLevels';
import { GAP_PREFIX, priorityGap } from './reviewGap';
import type { Attempt, DimensionSummary, Feedback } from './types';

const VERDICT_COLORS: Record<string, string> = {
  'Strong hire': 'teal',
  Hire: 'green',
  'Lean hire': 'lime',
  'Lean no hire': 'orange',
  'No hire': 'red',
};

const DEFAULT_DIMENSION_GUIDES: Record<string, string> = {
  'Requirements and scope': 'delivery-framework',
  'API and data model': 'api-and-security-patterns',
  'High-level architecture': 'storage-tradeoff-matrix',
  'Deep dives and scalability': 'scaling-data',
  'Capacity estimates': 'numbers-that-matter',
  'Reliability and tradeoffs': 'reliability-patterns',
  Communication: 'delivery-framework',
};

function formatTimestamp(createdAt: string): string {
  if (createdAt === '') {
    return '';
  }
  const parsed = Date.parse(createdAt);
  if (!Number.isFinite(parsed)) {
    return createdAt;
  }
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(parsed));
}

/** Interviewer feedback. All text is model output or plain learner text and is never inserted as HTML. */
export function FeedbackView({
  attemptId,
  attempts = [],
  targetLevel = 'Senior',
  trackId,
  running,
  reviews,
  dimensionSummary = [],
  onOpenGuide,
  onDiscuss,
}: {
  attemptId: string;
  attempts?: Attempt[];
  targetLevel?: string;
  trackId?: string;
  running: boolean;
  reviews: Feedback[];
  dimensionSummary?: DimensionSummary[];
  onOpenGuide?: (guideId: string) => void;
  onDiscuss?: () => void;
}) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [followUpDraft, setFollowUpDraft] = useState('');
  if (reviews.length === 0) {
    return null;
  }
  const index = selectedIndex < reviews.length ? selectedIndex : 0;
  const feedback = reviews[index];
  const level = feedback.level || 'Senior';
  const previous = reviews.slice(index + 1).find((item) => item.parsed && (item.level || 'Senior') === level);
  const earlier = attempts.slice(0, Math.max(0, attempts.findIndex((a) => a.id === attemptId)))
    .reverse().find((a) => a.latest?.level === level);
  const formattedDate = formatTimestamp(feedback.createdAt);
  const canProbe = index === 0 && attemptId !== '' && feedback.parsed && feedback.followUpQuestions.length > 0;
  const gap = priorityGap(feedback);
  const steps = feedback.nextSteps?.filter((step) => step.trim()) ?? [];
  const passing = ['Hire', 'Strong hire'].includes(feedback.verdict);
  const hasFocus = Boolean(gap || steps.length);

  return (
    <Paper withBorder p="sm">
      <Stack gap="sm">
        <Group gap="xs" justify="space-between" wrap="wrap">
          <Group gap={6}>
            <SectionLabel>Interviewer feedback</SectionLabel>
            {feedback.level !== '' && (
              <Badge size="xs" variant="outline">
                {levelLabel(feedback.level)}
              </Badge>
            )}
            {feedback.round === 'follow-up' && (
              <Badge size="xs" variant="light" color="violet">
                Follow-up probe
              </Badge>
            )}
          </Group>
          <Text size="xs" c="dimmed">
            {[feedback.model, formattedDate].filter((part) => part !== '').join(' · ')}
          </Text>
        </Group>
        {reviews.length > 1 && (
          <Select
            aria-label="Review history"
            size="xs"
            allowDeselect={false}
            data={reviews.map((item, i) => ({
              value: String(i),
              label: `Review ${reviews.length - i}${i === 0 ? ' (latest)' : ''}${
                item.round === 'follow-up' ? ' · Follow-up' : ''
              }${item.verdict ? ` — ${item.verdict}` : ''}`,
            }))}
            value={String(index)}
            onChange={(value) => value !== null && setSelectedIndex(Number(value))}
          />
        )}
        {index === 0 && feedback.stale && (
          <Alert color="yellow" title="Out of date">
            Your diagram or notes changed after this review. Ask for feedback again to grade the latest version.
          </Alert>
        )}
        {index > 0 && (
          <Text size="xs" c="dimmed">
            Viewing an earlier review of this attempt.
          </Text>
        )}
        {feedback.parsed && <Verdict feedback={feedback} previous={previous} />}
        {canProbe && level !== targetLevel && (
          <Text size="xs">
            Switch to {levelLabel(level)} to continue this interview, or request a new review at {levelLabel(targetLevel)}.
          </Text>
        )}
        <div className="review-actions">
          {hasFocus && feedback.parsed && (
            <Stack gap="xs" className="review-focus" data-severity={gap?.severity}>
              {gap && (
                <Stack gap={4}>
                  <Text fw={600} className="review-heading">{gap.severity}: {gap.dimension}</Text>
                  <Text className="review-copy" dir="auto">{gap.text}</Text>
                </Stack>
              )}
              {steps.length > 0 && (
                <Stack gap={4}>
                  <SectionLabel>{passing ? 'Stretch goal' : 'Next step'}</SectionLabel>
                  <Text className="review-copy" dir="auto">{steps[0]}</Text>
                </Stack>
              )}
              {index === 0 && gap && onDiscuss && (
                <Button size="xs" variant="default" w="fit-content" onClick={onDiscuss}>
                  Discuss in Coach
                </Button>
              )}
            </Stack>
          )}
          {canProbe && level === targetLevel && (
            <Stack gap="xs" className="review-probe">
              <Text fw={600} className="review-heading">Interactive follow-up round</Text>
              <Text className="review-copy" dir="auto">{feedback.followUpQuestions[0]}</Text>
              <Textarea
                aria-label="Follow-up answers"
                size="xs"
                rows={3}
                placeholder="Defend your choice. The next question will build on your answer."
                maxLength={40000}
                value={followUpDraft}
                disabled={running}
                onChange={(event) => setFollowUpDraft(event.currentTarget.value)}
              />
              <Group gap="xs">
                <Button
                  size="xs"
                  variant="light"
                  disabled={running || followUpDraft.trim() === ''}
                  onClick={() => send({ type: 'submitFollowUp', id: attemptId, answers: followUpDraft, trackId })}
                >
                  Submit follow-up answers
                </Button>
              </Group>
            </Stack>
          )}
        </div>
        {feedback.parsed && steps.length > 1 && (
          <Bullets label={passing ? 'More stretch goals' : 'More next steps'} items={steps.slice(1)} />
        )}
        {feedback.followUpAnswers !== '' && (
          <Stack gap={4}>
            <SectionLabel>Candidate follow-up answers</SectionLabel>
            <Paper withBorder p="xs">
              <Text size="xs" style={{ whiteSpace: 'pre-wrap' }}>
                {feedback.followUpAnswers}
              </Text>
            </Paper>
          </Stack>
        )}
        {feedback.parsed ? (
          <>
            {earlier?.latest && index === 0 && (
              <AttemptComparison feedback={feedback} label={earlier.label} baseline={earlier.latest} />
            )}
            <Structured
              feedback={feedback}
              previous={previous}
              dimensionSummary={dimensionSummary}
              onOpenGuide={onOpenGuide}
            />
            {index > 0 && <Bullets label="Follow-up questions" items={feedback.followUpQuestions} />}
          </>
        ) : (
          <Raw raw={feedback.raw} />
        )}
      </Stack>
    </Paper>
  );
}

function AttemptComparison({ feedback, label, baseline }: {
  feedback: Feedback;
  label: string;
  baseline: NonNullable<Attempt['latest']>;
}) {
  const changes = feedback.dimensions.flatMap(({ name, score }) => {
    const before = baseline.scores[name];
    if (before === undefined || (before >= 3 && score >= 3)) return [];
    const status = score >= 3 ? 'Now meets bar' : before < 3 ? 'Still below bar' : 'New focus';
    return [`${status}: ${name} (${before} → ${score})`];
  });
  return (
    <Paper withBorder p="xs">
      <Text size="xs" fw={600}>Compared with {label}: {baseline.verdict} → {feedback.verdict}</Text>
      {changes.map((change) => <Text size="xs" key={change}>{change}</Text>)}
    </Paper>
  );
}

function Verdict({ feedback, previous }: { feedback: Feedback; previous?: Feedback }) {
  return (
    <Stack gap={4}>
      <Group gap="xs" align="center">
        <Badge size="lg" variant="light" color={VERDICT_COLORS[feedback.verdict] ?? 'gray'}>
          {feedback.verdict}
        </Badge>
        {previous?.verdict && feedback.verdict && previous.verdict !== feedback.verdict && (
          <Text size="xs" c="dimmed" aria-label="Verdict progression">
            {`${previous.verdict} → ${feedback.verdict}`}
          </Text>
        )}
      </Group>
      <Text className="review-copy" dir="auto">{feedback.summary}</Text>
    </Stack>
  );
}

function Structured({
  feedback,
  previous,
  dimensionSummary,
  onOpenGuide,
}: {
  feedback: Feedback;
  previous?: Feedback;
  dimensionSummary: DimensionSummary[];
  onOpenGuide?: (guideId: string) => void;
}) {
  const guideByDimension = new Map(dimensionSummary.map((item) => [item.name, item.guideId]));
  const previousScores = new Map(previous?.dimensions.map((item) => [item.name, item.score]) ?? []);
  return (
    <Stack gap="sm">
      <Table withTableBorder verticalSpacing={6} fz="sm">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Dimension</Table.Th>
            <Table.Th>Score</Table.Th>
            <Table.Th>Strengths and gaps</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {feedback.dimensions.map((dimension) => {
            const priorScore = previousScores.get(dimension.name);
            const delta = priorScore !== undefined ? dimension.score - priorScore : 0;
            const guideId = guideByDimension.get(dimension.name) ?? DEFAULT_DIMENSION_GUIDES[dimension.name] ?? '';
            return (
              <Table.Tr key={dimension.name}>
                <Table.Td>{dimension.name}</Table.Td>
                <Table.Td>
                  <Group gap={4} wrap="wrap">
                    <Badge
                      variant="light"
                      color={dimension.score >= 3 ? 'teal' : dimension.score === 2 ? 'yellow' : 'red'}
                    >
                      {dimension.score} / 4
                    </Badge>
                    {delta !== 0 && (
                      <Badge size="xs" variant="light" color={delta > 0 ? 'teal' : 'red'}>
                        {delta > 0 ? `+${delta}` : String(delta)}
                      </Badge>
                    )}
                    {dimension.score <= 2 && onOpenGuide && guideId !== '' && (
                      <Button size="compact-xs" variant="subtle" aria-label={`Study guide: ${dimension.name}`}
                        onClick={() => onOpenGuide(guideId)}>
                        Study guide
                      </Button>
                    )}
                  </Group>
                </Table.Td>
                <Table.Td>
                  <Items items={dimension.strengths} prefix="+" />
                  <Items items={dimension.gaps} prefix="−" />
                </Table.Td>
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
      <Bullets label="Missed expectations" items={feedback.missedExpectations} />
    </Stack>
  );
}

function Items({ items, prefix }: { items: string[]; prefix: string }) {
  return (
    <>
      {items.map((item, index) => {
        const tag = prefix === '−' && GAP_PREFIX.exec(item.trim());
        return (
          <Text key={index} size="sm">
            {tag ? (
              <Badge size="xs" variant="light" color={tag[1].toLowerCase() === 'blocker' ? 'red' :
                tag[1].toLowerCase() === 'important' ? 'orange' : 'gray'}>{tag[1]}</Badge>
            ) : (
              <span className="review-mark" data-strength={prefix === '+'}>{prefix}</span>
            )} {tag ? item.trim().slice(tag[0].length) : item}
          </Text>
        );
      })}
    </>
  );
}

function Bullets({ label, items }: { label: string; items: string[] }) {
  if (items.length === 0) {
    return null;
  }
  return (
    <Stack gap={4}>
      <SectionLabel>{label}</SectionLabel>
      <List size="sm" spacing={2}>
        {items.map((item, index) => (
          <List.Item key={index}>{item}</List.Item>
        ))}
      </List>
    </Stack>
  );
}

function Raw({ raw }: { raw: string }) {
  return (
    <Stack gap="xs">
      <Text size="sm" c="dimmed">
        The interviewer's reply was not in the expected format, so it is shown as returned.
      </Text>
      <Code block style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
        {raw}
      </Code>
    </Stack>
  );
}