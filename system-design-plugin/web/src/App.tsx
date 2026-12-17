import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  Badge,
  Box,
  Button,
  createTheme,
  Group,
  luminance,
  MantineProvider,
  NavLink,
  Paper,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
  type CSSVariablesResolver,
} from '@mantine/core';
import { send, snapshot, subscribe } from './bridge';
import { GuideView } from './GuideView';
import { difficultyColor, ProblemView, SectionLabel } from './ProblemView';
import { levelLabel } from './practiceLevels';
import { ReadinessPanel } from './ReadinessPanel';
import type { ProblemItem, RecencyLevel, Theme, TrackItem, TrackRecency } from './types';

type Tab = 'practice' | 'guides';
type SortOrder = 'default' | 'recent';

const DEFAULT_QUERY = '';
const DEFAULT_TRACK = 'all';
const DEFAULT_DIFFICULTY = 'all';
const DEFAULT_STATUS = 'all';
const DEFAULT_SORT: SortOrder = 'default';

/**
 * Floors the root font size at 16px so Mantine's rem scale stays readable against compact IDE label fonts
 * (typically 12-13px) while still growing when the user configures a larger IDE font.
 */
export function rootFontSizePx(fontSize: number): number {
  return Math.max(16, Math.round(fontSize + 2));
}

const PASSING_VERDICTS = new Set(['Strong hire', 'Hire']);
const RETRY_VERDICTS = new Set(['Lean no hire', 'No hire', '']);

const VERDICT_BADGE_COLORS: Record<string, string> = {
  'Strong hire': 'teal',
  Hire: 'green',
  'Lean hire': 'lime',
  'Lean no hire': 'orange',
  'No hire': 'red',
};

const RECENCY_META: Record<RecencyLevel, { label: string; color: string; rank: number }> = {
  high: { label: 'Recent', color: 'green', rank: 0 },
  medium: { label: 'Moderate', color: 'yellow', rank: 1 },
  low: { label: 'Older', color: 'red', rank: 2 },
};

function recencyRank(recency: TrackRecency, problemId: string): number {
  const level = recency.levels[problemId];
  return level ? RECENCY_META[level].rank : 3;
}

function needsRetry(problem: ProblemItem): boolean {
  return problem.reviewed && RETRY_VERDICTS.has(problem.verdict);
}

export function App() {
  const state = useSyncExternalStore(subscribe, snapshot);
  const [tab, setTab] = useState<Tab>('practice');
  const [selectedGuideId, setSelectedGuideId] = useState<string>('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [promptMode, setPromptMode] = useState<'full' | 'ambiguous'>('full');
  const [query, setQuery] = useState(DEFAULT_QUERY);
  const [trackFilter, setTrackFilter] = useState(DEFAULT_TRACK);
  const [difficultyFilter, setDifficultyFilter] = useState(DEFAULT_DIFFICULTY);
  const [statusFilter, setStatusFilter] = useState(DEFAULT_STATUS);
  const [sortOrder, setSortOrder] = useState<SortOrder>(DEFAULT_SORT);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const theme = state?.theme;
  const mantine = useMemo(() => (theme ? mantineTheme(theme) : undefined), [theme]);
  const resolver = useMemo(() => (theme ? variables(theme) : undefined), [theme]);

  useEffect(() => {
    if (theme) {
      document.documentElement.style.fontSize = `${rootFontSizePx(theme.fontSize)}px`;
    }
  }, [theme]);

  const selectedId = state?.selected?.id ?? '';
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [selectedId, tab]);

  const problems = state?.problems ?? [];
  const activeTrack: TrackItem | undefined = (state?.tracks ?? []).find((track) => track.id === trackFilter);
  const activeRecency: TrackRecency | null = activeTrack?.recency ?? null;
  const effectiveSort: SortOrder = activeRecency ? sortOrder : 'default';

  const filteredProblems = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const matched = problems.filter((problem) => {
      if (trackFilter !== 'all' && !problem.tracks.includes(trackFilter)) {
        return false;
      }
      if (difficultyFilter !== 'all' && problem.difficulty !== difficultyFilter) {
        return false;
      }
      if (statusFilter === 'reviewed' && !problem.reviewed) {
        return false;
      }
      if (statusFilter === 'unreviewed' && problem.reviewed) {
        return false;
      }
      if (statusFilter === 'retry' && !needsRetry(problem)) {
        return false;
      }
      if (normalizedQuery !== '') {
        const haystack = `${problem.title} ${problem.summary} ${problem.id}`.toLowerCase();
        if (!haystack.includes(normalizedQuery)) {
          return false;
        }
      }
      return true;
    });
    if (effectiveSort === 'recent' && activeRecency) {
      return [...matched].sort((a, b) => recencyRank(activeRecency, a.id) - recencyRank(activeRecency, b.id));
    }
    return matched;
  }, [problems, query, trackFilter, difficultyFilter, statusFilter, effectiveSort, activeRecency]);

  const hasActiveFilters =
    query.trim() !== DEFAULT_QUERY ||
    trackFilter !== DEFAULT_TRACK ||
    difficultyFilter !== DEFAULT_DIFFICULTY ||
    statusFilter !== DEFAULT_STATUS ||
    sortOrder !== DEFAULT_SORT;

  const resetFilters = () => {
    setQuery(DEFAULT_QUERY);
    setTrackFilter(DEFAULT_TRACK);
    setDifficultyFilter(DEFAULT_DIFFICULTY);
    setStatusFilter(DEFAULT_STATUS);
    setSortOrder(DEFAULT_SORT);
    searchInputRef.current?.focus();
  };

  if (!state || !theme) {
    return null;
  }
  const showProblemList = !state.selected || pickerOpen;
  const ambiguous = promptMode === 'ambiguous';
  const promptSelector = (
    <SegmentedControl
      size="xs"
      w="fit-content"
      aria-label="Prompt mode"
      value={promptMode}
      onChange={(mode) => setPromptMode(mode === 'ambiguous' ? 'ambiguous' : 'full')}
      data={[
        { value: 'full', label: 'Full prompt' },
        { value: 'ambiguous', label: 'Ambiguous prompt' },
      ]}
    />
  );
  const reviewedCount = state.problems.filter((problem) => problem.reviewed).length;
  const passingCount = state.problems.filter((problem) => PASSING_VERDICTS.has(problem.verdict)).length;
  const focusAreas = state.dimensionSummary
    .filter((item) => item.reviewedCount > 0 && item.averageScore < 3)
    .sort((a, b) => a.averageScore - b.averageScore);
  const practicePool = filteredProblems.filter((problem) => !problem.selected && !PASSING_VERDICTS.has(problem.verdict));
  const suggestions = focusAreas.flatMap((focus) => {
    const related = state.guides.find((guide) => guide.id === focus.guideId)?.relatedProblemIds ?? [];
    return practicePool.filter((problem) => related.includes(problem.id)).map((problem) => ({ focus, problem }));
  });
  const suggestion = suggestions.find(({ problem }) => !problem.reviewed) ?? suggestions[0];

  const selectProblem = (id: string) => {
    setPickerOpen(false);
    send({ type: 'selectProblem', id });
  };

  const pickSurpriseProblem = () => {
    const candidates = filteredProblems.filter((problem) => !problem.reviewed || needsRetry(problem));
    const pool = candidates.length > 0 ? candidates : filteredProblems.length > 0 ? filteredProblems : state.problems;
    if (pool.length === 0) {
      return;
    }
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    selectProblem(chosen.id);
  };

  const openGuide = (guideId: string) => {
    setSelectedGuideId(guideId);
    setTab('guides');
  };

  return (
    <MantineProvider theme={mantine} cssVariablesResolver={resolver} forceColorScheme={theme.dark ? 'dark' : 'light'}>
      <Box className="practice">
        <Stack gap="md">
          <Group className="practice-nav" gap="xs" align="center">
            <SegmentedControl
              size="xs"
              aria-label="Section"
              value={tab}
              onChange={(value) => setTab(value as Tab)}
              data={[
                { value: 'practice', label: `Problems (${state.problems.length})` },
                { value: 'guides', label: `Guides (${state.guides.length})` },
              ]}
            />
            <Group gap={6} align="center" wrap="nowrap">
              <Text size="xs" c="dimmed" visibleFrom="sm">
                Target level
              </Text>
              <Select
                aria-label="Target level"
                size="xs"
                w="8.5rem"
                allowDeselect={false}
                data={state.levels.map((value) => ({ value, label: levelLabel(value) }))}
                value={state.targetLevel}
                onChange={(level) => level && send({ type: 'selectLevel', level })}
              />
            </Group>
            {tab === 'practice' && (
              <Group gap="xs" align="center" className="practice-picker-actions">
                {state.selected && (
                  <Button
                    variant={showProblemList ? 'subtle' : 'default'}
                    size="compact-xs"
                    aria-expanded={showProblemList}
                    onClick={() => setPickerOpen((open) => !open)}
                  >
                    {showProblemList ? 'Hide problems' : 'Change problem'}
                  </Button>
                )}
                {state.problems.length > 0 && (
                  <Button size="compact-xs" variant="subtle" onClick={pickSurpriseProblem}>
                    Surprise me
                  </Button>
                )}
              </Group>
            )}
          </Group>

          {tab === 'guides' && (
            <GuideView
              guides={state.guides}
              problems={state.problems}
              selectedGuideId={selectedGuideId}
              onSelectGuide={setSelectedGuideId}
              onSelectProblem={(id) => {
                setTab('practice');
                selectProblem(id);
              }}
            />
          )}

          <div hidden={tab !== 'practice'} style={{ display: tab === 'practice' ? undefined : 'none' }}>
            <Stack gap="md">
              {showProblemList && (
                <Paper withBorder p="sm">
                  <Stack gap="xs">
                    <SectionLabel>{`Problems (${filteredProblems.length} of ${state.problems.length})`}</SectionLabel>
                    {promptSelector}
                    <TextInput
                      ref={searchInputRef}
                      aria-label="Search problems"
                      size="xs"
                      placeholder="Search problems by topic or keyword…"
                      value={query}
                      onChange={(event) => setQuery(event.currentTarget.value)}
                    />
                    <div className="practice-filters">
                      <Select
                        aria-label="Track filter"
                        size="xs"
                        allowDeselect={false}
                        value={trackFilter}
                        onChange={(value) => value && setTrackFilter(value)}
                        data={[
                          { value: 'all', label: 'All tracks' },
                          ...state.tracks.map((track) => ({ value: track.id, label: track.title })),
                        ]}
                      />
                      <Select
                        aria-label="Difficulty filter"
                        size="xs"
                        allowDeselect={false}
                        value={difficultyFilter}
                        onChange={(value) => value && setDifficultyFilter(value)}
                        data={[
                          { value: 'all', label: 'All difficulties' },
                          { value: 'Easy', label: 'Easy' },
                          { value: 'Medium', label: 'Medium' },
                          { value: 'Hard', label: 'Hard' },
                        ]}
                      />
                      <Select
                        aria-label="Status filter"
                        size="xs"
                        allowDeselect={false}
                        value={statusFilter}
                        onChange={(value) => value && setStatusFilter(value)}
                        data={[
                          { value: 'all', label: 'All statuses' },
                          { value: 'unreviewed', label: 'Unreviewed' },
                          { value: 'retry', label: 'Needs retry' },
                          { value: 'reviewed', label: 'Reviewed' },
                        ]}
                      />
                      <Select
                        aria-label="Sort order"
                        size="xs"
                        allowDeselect={false}
                        disabled={!activeRecency}
                        description={!activeRecency ? 'Select a company track to sort by recency' : undefined}
                        inputWrapperOrder={['label', 'input', 'description', 'error']}
                        descriptionProps={{ fz: 'xs' }}
                        value={effectiveSort}
                        onChange={(value) => value && setSortOrder(value as SortOrder)}
                        data={[
                          { value: 'default', label: 'Default order' },
                          { value: 'recent', label: 'Most recent' },
                        ]}
                      />
                    </div>
                    {activeTrack && (
                      <Stack gap={2}>
                        <Text size="xs" c="dimmed">
                          {activeTrack.summary}
                        </Text>
                        {activeRecency && (
                          <Text size="xs" c="dimmed" aria-label="Track recency note">
                            {`${activeRecency.note} (Updated ${activeRecency.updatedAt})`}
                          </Text>
                        )}
                      </Stack>
                    )}
                    <ProblemList
                      hideSummaries={ambiguous}
                      problems={filteredProblems}
                      recency={activeRecency}
                      canResetFilters={hasActiveFilters}
                      onResetFilters={resetFilters}
                      onSelectProblem={selectProblem}
                    />
                  </Stack>
                </Paper>
              )}

              {state.selected ? (
                <ProblemView key={state.selected.id} state={state} problem={state.selected} onOpenGuide={openGuide}
                  ambiguous={ambiguous} promptSelector={showProblemList ? null : promptSelector}
                  track={activeTrack?.problemIds.includes(state.selected.id) ? activeTrack : undefined} />
              ) : (
                <Text c="dimmed" size="sm">
                  Choose a problem to start a design attempt.
                </Text>
              )}
            </Stack>
          </div>
          <Stack component="footer" gap="xs" className="practice-progress">
            <Text size="xs" c="dimmed" aria-label="Readiness summary">
              {`${levelLabel(state.targetLevel)} · Reviewed ${reviewedCount} / ${state.problems.length} · Passing (Hire+): ${passingCount}`}
            </Text>
            <ReadinessPanel dimensionSummary={state.dimensionSummary} onOpenGuide={openGuide} />
            {tab === 'practice' && suggestion && (
              <Group gap="xs">
                <Text size="xs">
                  {`Practice ${suggestion.focus.name} (${suggestion.focus.averageScore.toFixed(1)}/4 across ${suggestion.focus.reviewedCount} problems)`}
                </Text>
                <Button size="compact-xs" variant="light" onClick={() => selectProblem(suggestion.problem.id)}>
                  Next: {suggestion.problem.title}
                </Button>
              </Group>
            )}
          </Stack>
        </Stack>
      </Box>
    </MantineProvider>
  );
}

function ProblemList({
  hideSummaries,
  problems,
  recency,
  canResetFilters,
  onResetFilters,
  onSelectProblem,
}: {
  hideSummaries: boolean;
  problems: ProblemItem[];
  recency: TrackRecency | null;
  canResetFilters: boolean;
  onResetFilters: () => void;
  onSelectProblem: (id: string) => void;
}) {
  if (problems.length === 0) {
    return (
      <Paper withBorder p="sm">
        <Group justify="space-between" align="center" gap="xs" wrap="wrap">
          <Text size="sm" c="dimmed">
            No problems match the current filters.
          </Text>
          {canResetFilters && (
            <Button size="xs" variant="light" onClick={onResetFilters}>
              Reset filters
            </Button>
          )}
        </Group>
      </Paper>
    );
  }
  return (
    <Paper withBorder className="problem-list" role="list" aria-label="Problems">
      {problems.map((problem) => {
        const recencyLevel = recency?.levels[problem.id];
        const recencyBadge = recencyLevel ? RECENCY_META[recencyLevel] : undefined;
        return (
          <div key={problem.id} role="listitem">
            <NavLink
              component="button"
              active={problem.selected}
              aria-current={problem.selected ? 'true' : undefined}
              variant="light"
              label={problem.title}
              description={hideSummaries ? undefined : problem.summary}
              onClick={() => onSelectProblem(problem.id)}
              rightSection={
                <Group gap={4} wrap="nowrap">
                  {recencyBadge && (
                    <Badge
                      color={recencyBadge.color}
                      variant="light"
                      size="xs"
                      aria-label={`Recency: ${recencyBadge.label}`}
                    >
                      {recencyBadge.label}
                    </Badge>
                  )}
                  {problem.reviewed && (
                    <Badge
                      color={VERDICT_BADGE_COLORS[problem.verdict] ?? 'gray'}
                      variant="light"
                      size="xs"
                      aria-label={problem.verdict ? `Verdict: ${problem.verdict}` : 'Reviewed (unparsed)'}
                    >
                      {problem.verdict || 'Reviewed'}
                    </Badge>
                  )}
                  <Badge color={difficultyColor(problem.difficulty)} variant="light" size="xs">
                    {problem.difficulty}
                  </Badge>
                </Group>
              }
            />
          </div>
        );
      })}
    </Paper>
  );
}

function mantineTheme(theme: Theme) {
  return createTheme({
    fontFamily: theme.fontFamily,
    headings: { fontFamily: theme.fontFamily },
    primaryColor: 'blue',
    defaultRadius: 'sm',
  });
}

function variables(theme: Theme): CSSVariablesResolver {
  const panel = luminance(theme.background);
  const readable = (...options: string[]) => options.find((color) => {
    const ink = luminance(color);
    return (Math.max(panel, ink) + 0.05) / (Math.min(panel, ink) + 0.05) >= 4.5;
  }) ?? theme.foreground;
  const secondary = readable(theme.secondary, theme.dark ? '#a6abb5' : '#525866');
  const action = readable(theme.accent, theme.dark ? '#83b5ff' : '#1759ae');
  const colors = {
    '--practice-secondary': secondary,
    '--practice-action': action,
    '--practice-alert': readable(theme.dark ? '#ff998c' : '#b3261e'),
    '--mantine-color-body': theme.background,
    '--mantine-color-text': theme.foreground,
    '--mantine-color-dimmed': secondary,
    '--mantine-color-default-border': theme.border,
    '--mantine-color-anchor': action,
  };
  return () => ({ variables: {}, light: colors, dark: colors });
}