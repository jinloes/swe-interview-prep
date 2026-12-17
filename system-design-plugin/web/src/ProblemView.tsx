import { useEffect, useId, useRef, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Group,
  Loader,
  Paper,
  SegmentedControl,
  Select,
  Stack,
  Tabs,
  Text,
  TextInput,
  Title,
  Typography,
  VisuallyHidden,
} from '@mantine/core';
import { send } from './bridge';
import { ClarifyPanel } from './ClarifyPanel';
import { CoachView } from './CoachView';
import { FeedbackView } from './FeedbackView';
import { InterviewTimer } from './InterviewTimer';
import type { PageState, SelectedProblem } from './types';

const DIFFICULTY_COLORS: Record<string, string> = { Easy: 'teal', Medium: 'yellow', Hard: 'red' };

const SHARED_SELF_CHECK_ITEMS = [
  'Scoped top 3–4 functional & non-functional targets',
  'Defined core entities and primary/partition keys',
  'Wrote concrete API endpoints, auth & pagination',
] as const;

const MID_LEVEL_SELF_CHECK_ITEMS = [
  ...SHARED_SELF_CHECK_ITEMS,
  'Diagram shows end-to-end request & data flow',
  'Addressed primary bottleneck & basic failure handling',
] as const;

const SENIOR_SELF_CHECK_ITEMS = [
  ...SHARED_SELF_CHECK_ITEMS,
  'Diagram shows end-to-end flow, partitioning & async boundaries',
  'Tied capacity estimates to scaling, consistency & failure tradeoffs',
] as const;

const STAFF_SELF_CHECK_ITEMS = [
  ...SHARED_SELF_CHECK_ITEMS,
  'Justified architecture simplicity vs. scale & blast-radius isolation',
  'Quantified capacity, multi-region/degradation tradeoffs & migration cost',
] as const;

export function selfCheckItemsForLevel(targetLevel: string): readonly string[] {
  if (targetLevel === 'Mid-Level') {
    return MID_LEVEL_SELF_CHECK_ITEMS;
  }
  if (targetLevel === 'Staff+') {
    return STAFF_SELF_CHECK_ITEMS;
  }
  return SENIOR_SELF_CHECK_ITEMS;
}

export function difficultyColor(difficulty: string): string {
  return DIFFICULTY_COLORS[difficulty] ?? 'gray';
}

/** Renders HTML the plugin already escaped with MarkdownHtml. */
export function Html({ html, className }: { html: string; className?: string }) {
  return (
    <Typography className={className}>
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </Typography>
  );
}

export function SectionLabel({ children }: { children: string }) {
  return (
    <Text size="xs" fw={700} tt="uppercase" c="dimmed">
      {children}
    </Text>
  );
}

export function ProblemView({
  state,
  problem,
  track,
  onOpenGuide,
}: {
  state: PageState;
  problem: SelectedProblem;
  track?: PageState['tracks'][number];
  onOpenGuide?: (guideId: string) => void;
}) {
  const attempt = problem.selectedAttempt;
  const currentAttempt = problem.attempts.find((item) => item.id === attempt);
  const [activeTab, setActiveTab] = useState<'problem' | 'hints' | 'feedback' | 'coach'>('problem');
  const [trackedAttempt, setTrackedAttempt] = useState(attempt);
  const [timerResetCount, setTimerResetCount] = useState(0);
  const [promptMode, setPromptMode] = useState<'full' | 'ambiguous'>('full');
  const [scopeRevealed, setScopeRevealed] = useState(false);
  const [showChecklist, setShowChecklist] = useState(false);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [renaming, setRenaming] = useState(false);
  const [draftLabel, setDraftLabel] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reviewStatus, setReviewStatus] = useState(() =>
    state.running ? 'Interviewer is reviewing your design…' : '',
  );
  const prevRunningRef = useRef(state.running);
  const runningStartReviewRef = useRef<{
    attempt: string;
    count: number;
    latestCreatedAt: string;
  } | null>(
    state.running
      ? {
          attempt,
          count: state.reviews.length,
          latestCreatedAt: state.reviews[0]?.createdAt ?? '',
        }
      : null,
  );
  const feedbackReasonId = useId();
  const latestReviewCreatedAt = state.reviews[0]?.createdAt ?? '';

  useEffect(() => {
    if (state.running) {
      if (!prevRunningRef.current) {
        runningStartReviewRef.current = {
          attempt,
          count: state.reviews.length,
          latestCreatedAt: latestReviewCreatedAt,
        };
      }
      setReviewStatus('Interviewer is reviewing your design…');
    } else if (prevRunningRef.current) {
      const start = runningStartReviewRef.current;
      runningStartReviewRef.current = null;
      const hasNewReview = Boolean(
        start &&
          attempt === start.attempt &&
          state.reviews.length > 0 &&
          (state.reviews.length !== start.count || latestReviewCreatedAt !== start.latestCreatedAt),
      );
      setReviewStatus(hasNewReview ? 'Feedback ready' : '');
      if (hasNewReview) {
        setActiveTab('feedback');
      }
    }
    prevRunningRef.current = state.running;
  }, [state.running, attempt, state.reviews.length, latestReviewCreatedAt]);

  if (trackedAttempt !== attempt) {
    setTrackedAttempt(attempt);
    if (trackedAttempt !== '') {
      setTimerResetCount((count) => count + 1);
      setScopeRevealed(false);
      setCheckedItems({});
      setRenaming(false);
      setDraftLabel('');
      setConfirmDelete(false);
      setReviewStatus('');
    }
  }

  const selfCheckItems = selfCheckItemsForLevel(state.targetLevel);
  const relatedGuides = state.guides.filter((guide) => guide.relatedProblemIds.includes(problem.id));
  const hasHintsLeft = problem.hintsHtml.length < problem.hintCount;
  const checkedCount = selfCheckItems.filter((item) => Boolean(checkedItems[item])).length;
  const hideDetailedScope = promptMode === 'ambiguous' && !scopeRevealed;

  const startRename = () => {
    setConfirmDelete(false);
    setDraftLabel(currentAttempt?.customLabel ?? '');
    setRenaming(true);
  };

  const commitRename = () => {
    if (attempt !== '') {
      send({ type: 'renameAttempt', id: attempt, label: draftLabel });
    }
    setRenaming(false);
  };

  const latestVerdict = state.reviews[0]?.verdict ?? '';
  const coachMessageCount = (state.coach?.messages ?? []).filter((turn) => turn.mode !== 'clarify').length;

  return (
    <Stack gap="sm">
      <Stack gap={6}>
        <Group justify="space-between" align="center" gap="xs" wrap="wrap">
          <Group gap="xs" align="center" wrap="wrap">
            <Title order={3}>{problem.title}</Title>
            <Badge color={difficultyColor(problem.difficulty)} variant="light">
              {problem.difficulty}
            </Badge>
          </Group>
          {currentAttempt && (
            <Text size="xs" c="dimmed">
              {currentAttempt.label}
            </Text>
          )}
        </Group>
        <InterviewTimer key={`${problem.id}:${timerResetCount}`} />
      </Stack>

      <Paper withBorder p="xs">
        <Stack gap="xs">
          <Group gap="xs" align="end" wrap="wrap">
            {problem.attempts.length > 0 && (
              <Select
                aria-label="Attempt"
                size="xs"
                allowDeselect={false}
                data={problem.attempts.map((item) => ({ value: item.id, label: item.label }))}
                value={attempt === '' ? null : attempt}
                onChange={(value) => {
                  setRenaming(false);
                  setConfirmDelete(false);
                  if (value) {
                    send({ type: 'selectAttempt', id: value });
                  }
                }}
              />
            )}
            <Button
              size="xs"
              variant={problem.attempts.length === 0 ? 'filled' : 'default'}
              onClick={() => {
                setRenaming(false);
                setConfirmDelete(false);
                send({ type: 'newAttempt', id: problem.id });
              }}
            >
              New attempt
            </Button>
            {attempt !== '' && (
              <>
                <Button size="xs" variant="default" onClick={() => send({ type: 'openAttempt', id: attempt })}>
                  Open diagram and notes
                </Button>
                <Button size="xs" variant="subtle" onClick={startRename}>
                  Rename
                </Button>
                <Button
                  size="xs"
                  variant="subtle"
                  color="red"
                  disabled={state.running}
                  onClick={() => {
                    setRenaming(false);
                    setConfirmDelete(true);
                  }}
                >
                  Delete
                </Button>
              </>
            )}
          </Group>

          {renaming && attempt !== '' && (
            <Group gap="xs" align="end">
              <TextInput
                aria-label="Attempt name"
                size="xs"
                placeholder="Custom name (leave empty to reset)"
                maxLength={80}
                value={draftLabel}
                onChange={(event) => setDraftLabel(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    commitRename();
                  } else if (event.key === 'Escape') {
                    setRenaming(false);
                  }
                }}
              />
              <Button size="xs" onClick={commitRename}>
                Save name
              </Button>
              <Button size="xs" variant="subtle" onClick={() => setRenaming(false)}>
                Cancel
              </Button>
            </Group>
          )}

          {confirmDelete && attempt !== '' && (
            <Alert color="red" title="Delete this attempt?">
              <Stack gap="xs">
                <Text size="xs">
                  Permanently deletes this attempt&apos;s diagram, notes, and saved reviews.
                </Text>
                <Group gap="xs">
                  <Button
                    size="compact-xs"
                    color="red"
                    onClick={() => {
                      setConfirmDelete(false);
                      send({ type: 'deleteAttempt', id: attempt });
                    }}
                  >
                    Confirm delete
                  </Button>
                  <Button size="compact-xs" variant="subtle" onClick={() => setConfirmDelete(false)}>
                    Keep attempt
                  </Button>
                </Group>
              </Stack>
            </Alert>
          )}

          <Stack gap={4}>
            <Group gap="xs" wrap="wrap">
              {state.running ? (
                <>
                  <Loader size="xs" />
                  <Text size="sm">The interviewer is reviewing your design…</Text>
                  <Button size="xs" variant="default" onClick={() => send({ type: 'cancelFeedback' })}>
                    Cancel
                  </Button>
                </>
              ) : (
                <Button
                  size="xs"
                  disabled={attempt === ''}
                  aria-describedby={attempt === '' ? feedbackReasonId : undefined}
                  onClick={() => {
                    setActiveTab('feedback');
                    send({ type: 'requestFeedback', id: attempt, trackId: track?.id });
                  }}
                >
                  {`Get feedback (${state.targetLevel}${track ? ` · ${track.title}` : ''})`}
                </Button>
              )}
              <Button size="xs" variant="subtle" onClick={() => send({ type: 'openSettings' })}>
                Interviewer settings
              </Button>
            </Group>
            {!state.running && attempt === '' && (
              <Text size="xs" c="dimmed" id={feedbackReasonId}>
                Create an attempt to get feedback
              </Text>
            )}
            <VisuallyHidden
              component="div"
              role="status"
              aria-live="polite"
              aria-atomic="true"
              aria-label="Review status"
            >
              {reviewStatus}
            </VisuallyHidden>
          </Stack>
        </Stack>
      </Paper>

      {state.error !== '' && (
        <Alert color="red" title="Something went wrong" style={{ whiteSpace: 'pre-wrap' }}>
          {state.error}
        </Alert>
      )}

      <Tabs
        value={activeTab}
        onChange={(value) => {
          if (value === 'problem' || value === 'hints' || value === 'feedback' || value === 'coach') {
            setActiveTab(value);
          }
        }}
        keepMounted
      >
        <Tabs.List>
          <Tabs.Tab value="problem">Problem</Tabs.Tab>
          <Tabs.Tab value="hints">{`Hints (${problem.hintsHtml.length}/${problem.hintCount})`}</Tabs.Tab>
          <Tabs.Tab value="feedback">
            {state.reviews.length > 0
              ? `Feedback (${state.reviews.length}${latestVerdict ? ` · ${latestVerdict}` : ''})`
              : 'Feedback'}
          </Tabs.Tab>
          <Tabs.Tab value="coach">
            {coachMessageCount > 0 ? `Coach (${coachMessageCount})` : 'Coach'}
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="problem" pt="sm">
          <Stack gap="md">
            <Group justify="space-between" align="center" gap="xs" wrap="wrap">
              <SegmentedControl
                size="xs"
                aria-label="Prompt mode"
                value={promptMode}
                onChange={(mode) => {
                  setPromptMode(mode as 'full' | 'ambiguous');
                  setScopeRevealed(false);
                }}
                data={[
                  { value: 'full', label: 'Full prompt' },
                  { value: 'ambiguous', label: 'Ambiguous prompt' },
                ]}
              />
              {relatedGuides.length > 0 && onOpenGuide && (
                <Group gap={6} align="center" wrap="wrap">
                  <Text size="xs" c="dimmed">
                    Related guides:
                  </Text>
                  {relatedGuides.map((guide) => (
                    <Button key={guide.id} size="compact-xs" variant="light" onClick={() => onOpenGuide(guide.id)}>
                      {guide.title}
                    </Button>
                  ))}
                </Group>
              )}
            </Group>

            <Html className="statement" html={hideDetailedScope ? problem.promptHtml : problem.statementHtml} />
            {hideDetailedScope && (
              <Paper withBorder p="xs">
                <Group justify="space-between" align="center" gap="xs" wrap="wrap">
                  <Text size="xs" c="dimmed">
                    Real interviews start ambiguous—ask clarifying questions below and capture assumptions in notes.
                  </Text>
                  <Button size="compact-xs" variant="light" onClick={() => setScopeRevealed(true)}>
                    Reveal requirements &amp; scale
                  </Button>
                </Group>
              </Paper>
            )}

            <ClarifyPanel
              problemId={problem.id}
              feedbackRunning={state.running}
              defaultOpen={hideDetailedScope}
              coach={state.coach}
            />

            <Stack gap="xs">
              <Group justify="space-between" align="center">
                <SectionLabel>{`Pre-review self-check (${checkedCount}/${selfCheckItems.length})`}</SectionLabel>
                <Button size="compact-xs" variant="subtle" onClick={() => setShowChecklist((open) => !open)}>
                  {showChecklist ? 'Hide checklist' : 'Show checklist'}
                </Button>
              </Group>
              {showChecklist && (
                <Paper withBorder p="xs">
                  <Stack gap={6}>
                    {selfCheckItems.map((item) => (
                      <Checkbox
                        key={item}
                        size="xs"
                        label={item}
                        checked={Boolean(checkedItems[item])}
                        onChange={(event) => {
                          const checked = event.currentTarget.checked;
                          setCheckedItems((prev) => ({ ...prev, [item]: checked }));
                        }}
                      />
                    ))}
                  </Stack>
                </Paper>
              )}
            </Stack>
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="hints" pt="sm">
          <Stack gap="xs">
            {problem.hintsHtml.length === 0 && (
              <Text size="sm" c="dimmed">
                No hints revealed yet.
              </Text>
            )}
            {problem.hintsHtml.map((hint, index) => (
              <Paper key={index} withBorder p="xs">
                <Text size="sm" component="div">
                  <b>Hint {index + 1}:</b> <span dangerouslySetInnerHTML={{ __html: hint }} />
                </Text>
              </Paper>
            ))}
            {hasHintsLeft && attempt !== '' && (
              <Button
                variant="light"
                size="compact-sm"
                w="fit-content"
                onClick={() => send({ type: 'revealHint', id: attempt })}
              >
                Reveal hint ({problem.hintsHtml.length + 1} of {problem.hintCount})
              </Button>
            )}
            {hasHintsLeft && attempt === '' && (
              <Text size="sm" c="dimmed">
                Start an attempt to reveal hints.
              </Text>
            )}
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="feedback" pt="sm">
          {state.reviews.length > 0 ? (
            <FeedbackView
              key={`${attempt}:${state.reviews.length}:${state.reviews[0]?.createdAt ?? ''}`}
              attemptId={attempt}
              attempts={problem.attempts}
              targetLevel={state.targetLevel}
              trackId={track?.id}
              running={state.running}
              reviews={state.reviews}
              dimensionSummary={state.dimensionSummary}
              onOpenGuide={onOpenGuide}
            />
          ) : (
            <Paper withBorder p="sm">
              <Text size="sm" c="dimmed">
                {state.running
                  ? 'The interviewer is reviewing your design…'
                  : attempt === ''
                    ? 'Create an attempt and sketch your design to get interviewer feedback.'
                    : `No feedback yet for this attempt. Click "Get feedback (${state.targetLevel})" above when you're ready for a review.`}
              </Text>
            </Paper>
          )}
        </Tabs.Panel>

        <Tabs.Panel value="coach" pt="sm">
          <CoachView
            problemId={problem.id}
            targetLevel={state.targetLevel}
            hasAttempt={attempt !== ''}
            reviewed={state.reviews.some((review) => review.parsed)}
            feedbackRunning={state.running}
            coach={state.coach}
          />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}