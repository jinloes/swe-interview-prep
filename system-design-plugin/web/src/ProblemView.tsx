import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Checkbox,
  Group,
  Loader,
  Paper,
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
import { practiceFirst } from './practiceFirst';
import { levelLabel, selfCheckItemsForLevel } from './practiceLevels';
import { priorityGap } from './reviewGap';
import type { PageState, SelectedProblem } from './types';

const DIFFICULTY_COLORS: Record<string, string> = { Easy: 'teal', Medium: 'yellow', Hard: 'red' };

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
    <Text fw={600}>
      {children}
    </Text>
  );
}

export function ProblemView({
  ambiguous,
  promptSelector,
  state,
  problem,
  track,
  onOpenGuide,
  onPracticeFirst,
}: {
  ambiguous: boolean;
  promptSelector: ReactNode;
  state: PageState;
  problem: SelectedProblem;
  track?: PageState['tracks'][number];
  onOpenGuide?: (guideId: string) => void;
  onPracticeFirst?: (id: string, from: string) => void;
}) {
  const attempt = problem.selectedAttempt;
  const currentAttempt = problem.attempts.find((item) => item.id === attempt);
  const [activeTab, setActiveTab] = useState<'problem' | 'hints' | 'feedback' | 'coach'>('problem');
  const [draftRequested, setDraftRequested] = useState(false);
  const [trackedAttempt, setTrackedAttempt] = useState(attempt);
  const [timerResetCount, setTimerResetCount] = useState(0);
  const brief = useRef<HTMLDivElement>(null);
  const [scopeRevealed, setScopeRevealed] = useState(false);
  const [showChecklist, setShowChecklist] = useState(false);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [renaming, setRenaming] = useState(false);
  const [draftLabel, setDraftLabel] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const renameButton = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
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
  const targetLabel = levelLabel(state.targetLevel);
  const relatedGuides = state.guides.filter((guide) => guide.relatedProblemIds.includes(problem.id));
  const foundations = problem.difficulty === 'Hard' ? practiceFirst(problem.id, state.problems) : [];
  const hasHintsLeft = problem.hintsHtml.length < problem.hintCount;
  const checkedCount = selfCheckItems.filter((item) => Boolean(checkedItems[item])).length;
  const hideDetailedScope = ambiguous && !scopeRevealed;
  useEffect(() => {
    if (!ambiguous) setScopeRevealed(false);
    else if (scopeRevealed) {
      brief.current?.focus({ preventScroll: true });
      brief.current?.scrollIntoView({ block: 'start' });
    }
  }, [ambiguous, scopeRevealed]);

  const startRename = () => {
    setConfirmDelete(false);
    setDraftLabel(currentAttempt?.customLabel ?? '');
    setRenaming(true);
  };

  const closeRename = () => {
    setRenaming(false);
    renameButton.current?.focus();
  };

  const commitRename = () => {
    if (attempt !== '') {
      send({ type: 'renameAttempt', id: attempt, label: draftLabel });
    }
    closeRename();
  };

  const latest = state.reviews[0];
  const latestVerdict = latest?.verdict ?? '';
  const gap = attempt && latest && !latest.stale && (latest.level || 'Senior') === state.targetLevel
    && !state.running && !state.coach?.running && !state.coach?.questions?.running ? priorityGap(latest) : undefined;
  const discuss = () => {
    setActiveTab('coach');
    setDraftRequested(true);
  };
  const coachMessageCount = (state.coach?.messages ?? []).filter((turn) => turn.mode !== 'clarify').length;

  const attemptActions = (
    <Group gap="xs" className="attempt-actions">
      {problem.attempts.length > 0 && (
        <Select
          aria-label="Attempt"
          className="attempt-picker"
          title={currentAttempt?.label}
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
        <Button size="xs" onClick={() => send({ type: 'openAttempt', id: attempt })}>
          Open diagram and notes
        </Button>
      )}
    </Group>
  );

  const management = (
    <>
      <Group gap="xs" className="attempt-management">
        {currentAttempt && (
          <>
            <Text size="sm" c="dimmed">{currentAttempt.label}</Text>
            <Button ref={renameButton} size="xs" variant="subtle" onClick={startRename}>
              Rename
            </Button>
            <Button size="xs" variant="subtle" disabled={state.running}
              onClick={() => send({ type: 'recoverDiagram', id: attempt })}>
              Restore diagram
            </Button>
            <Button
              ref={deleteButton}
              className="practice-danger"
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
        <Button size="xs" variant="subtle" onClick={() => send({ type: 'openSettings' })}>
          Interviewer settings
        </Button>
        <Button size="xs" variant="subtle" onClick={() => send({ type: 'manageStorage' })}>
          Storage
        </Button>
      </Group>

      {renaming && attempt !== '' && (
        <Group gap="xs" align="end">
          <TextInput
            autoFocus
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
                closeRename();
              }
            }}
          />
          <Button size="xs" onClick={commitRename}>
            Save name
          </Button>
          <Button size="xs" variant="subtle" onClick={() => {
            setRenaming(false);
            renameButton.current?.focus();
          }}>
            Cancel
          </Button>
        </Group>
      )}

      {confirmDelete && attempt !== '' && (
        <Alert color="red" title="Delete this attempt?">
          <Stack gap="xs">
            <Text size="xs">
              Permanently deletes this attempt&apos;s diagram, recovery snapshots, notes, and saved reviews.
            </Text>
            <Group gap="xs">
              <Button
                size="compact-xs"
                className="practice-danger"
                color="red"
                disabled={state.running}
                onClick={() => {
                  setConfirmDelete(false);
                  send({ type: 'deleteAttempt', id: attempt });
                }}
              >
                Confirm delete
              </Button>
              <Button autoFocus size="compact-xs" variant="subtle" onClick={() => {
                setConfirmDelete(false);
                deleteButton.current?.focus();
              }}>
                Keep attempt
              </Button>
            </Group>
          </Stack>
        </Alert>
      )}

    </>
  );

  const guideLinks = relatedGuides.length > 0 && onOpenGuide && (
    <Group gap={6} align="center" wrap="wrap">
      <Text size="xs" c="dimmed">Related guides:</Text>
      {relatedGuides.map((guide) => (
        <Button key={guide.id} size="compact-xs" variant="light" onClick={() => onOpenGuide(guide.id)}>
          {guide.title}
        </Button>
      ))}
    </Group>
  );

  return (
    <Stack gap="sm">
      <div className="interview-heading">
        <Group gap="xs">
          <Title order={3}>{problem.title}</Title>
          <Badge color={difficultyColor(problem.difficulty)} variant="light">
            {problem.difficulty}
          </Badge>
        </Group>
        <InterviewTimer key={`${problem.id}:${timerResetCount}`} />
      </div>
      <Group gap="xs" justify="space-between">
        {attemptActions}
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
                variant="default"
                disabled={attempt === ''}
                aria-describedby={attempt === '' ? feedbackReasonId : undefined}
                onClick={() => {
                  setActiveTab('feedback');
                  send({ type: 'requestFeedback', id: attempt, trackId: track?.id });
                }}
              >
                {`Get feedback (${targetLabel}${track ? ` · ${track.title}` : ''})`}
              </Button>
            )}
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
      </Group>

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
            {promptSelector}
            <div ref={brief} tabIndex={-1} className="interview-brief">
              {ambiguous && scopeRevealed && <SectionLabel>Requirements &amp; scale revealed</SectionLabel>}
              <Html className="statement" html={hideDetailedScope ? problem.promptHtml : problem.statementHtml} />
            </div>
            {!ambiguous && guideLinks}
            {!hideDetailedScope && onPracticeFirst && foundations.length > 0 && (
              <details>
                <summary style={{ cursor: 'pointer' }}>Practice first ({foundations.length})</summary>
                <Stack gap="xs" mt="xs">
                  {foundations.map(({ problem: target, concept }) => (
                    <Stack key={target.id} gap={2} align="flex-start">
                      <Anchor component="button" type="button" size="sm" ta="left"
                        onClick={() => onPracticeFirst(target.id, problem.id)}>
                        {target.title}
                      </Anchor>
                      <Text size="xs">{target.difficulty} · {concept}</Text>
                    </Stack>
                  ))}
                </Stack>
              </details>
            )}
            <ClarifyPanel
              problemId={problem.id}
              feedbackRunning={state.running}
              ambiguous={ambiguous}
              opening={timerResetCount}
              coach={state.coach}
            />
            {hideDetailedScope && (
              <Button size="compact-xs" w="fit-content" variant="default" onClick={() => setScopeRevealed(true)}>
                Reveal requirements &amp; scale
              </Button>
            )}
            {ambiguous && guideLinks}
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
                        size="xl"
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
              onDiscuss={gap ? discuss : undefined}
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
                    : `No feedback yet for this attempt. Click "Get feedback (${targetLabel})" above when you're ready for a review.`}
              </Text>
            </Paper>
          )}
        </Tabs.Panel>

        <Tabs.Panel value="coach" pt="sm">
          <CoachView
            key={`${problem.id}:${attempt}`}
            gap={gap}
            draftRequested={draftRequested}
            onDraftHandled={() => setDraftRequested(false)}
            problemId={problem.id}
            targetLevel={targetLabel}
            hasAttempt={attempt !== ''}
            reviewed={state.reviews.some((review) => review.parsed)}
            feedbackRunning={state.running}
            coach={state.coach}
          />
        </Tabs.Panel>
      </Tabs>
      {management}
    </Stack>
  );
}